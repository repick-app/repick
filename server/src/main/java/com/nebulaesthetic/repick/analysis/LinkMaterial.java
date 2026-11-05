package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import com.nebulaesthetic.repick.evaluation.ActivityLog;
import com.nebulaesthetic.repick.linking.LinkCandidates;
import com.nebulaesthetic.repick.linking.LinkEvents;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 동일 대상 연결(LINK): 정리 결과를 적용한 뒤 항목마다 후보를 찾고 Claude가 같음·다름·보류를 판단해 연결을 정한다.
 * 모델 호출은 트랜잭션 밖에서 모두 마치고, 결과는 작업 임대를 확인한 트랜잭션 하나로 쓰며 작업을 끝낸다.
 *
 * <p>정책: 한 후보만 같음(구분 단서 있음)·나머지 다름 → 자동 연결 / 같음 둘 이상·보류 → 후보 확인 할 일 /
 * 같음인데 구분 단서 없음 → 보류 / 모두 다름·후보 없음 → identified면 새 대상, 아니면 미확인 / not_needed → 판단 안 함.
 * 대상에 구분 단위가 있으면 새 항목의 구분 단위가 그중 하나와 같아야 같음으로 본다. 새 항목에 없으면 구분 단서 누락(보류),
 * 다르면 충돌(후보 확인)이다(이름만 같은 다른 지점·모델을 자동으로 잇지 않는다 — 판단 결과와 구분 단서 일치가 모두 필요하다).
 *
 * <p>항목마다 적용한 판단은 activity_events(link_decision)에, 연결된 항목을 새 근거로 다시 본 결과는 link_recheck에
 * 근거(후보별 판단·구분 단서·이유, 항목의 구분 단위·입력 지문)와 함께 남는다. item_links는 사용자 결정으로 바뀌므로
 * 자동 판단 당시의 모습은 이 기록으로 본다.
 *
 * <p>이미 연결된 항목은 입력 지문이 바뀌었을 때(새 근거)만 지금 대상과 다시 견준다. 다름이나 구분 단위 충돌이 나오면
 * 연결을 유지한 채 확인 필요(needs_confirmation)로 둔다.
 */
@Component
class LinkMaterial {

    static final String STAGE = "LINK";
    static final String PROMPT_VERSION = "link-2026-11-05";
    static final String SCHEMA_VERSION = "link-v1-2026-11-05";

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final ObjectMapper OUTPUT = new ObjectMapper()
            .setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
            .configure(DeserializationFeature.FAIL_ON_UNKNOWN_PROPERTIES, true);
    /** 후보별 판단. db는 item_links.judgment 값이다. */
    enum Judgment {
        SAME("같음", "same"), DIFFERENT("다름", "different"), HOLD("보류", "hold");

        final String label;
        final String db;

        Judgment(String label, String db) {
            this.label = label;
            this.db = db;
        }

        static Judgment of(String label) {
            for (var j : values()) if (j.label.equals(label)) return j;
            return null;
        }
    }

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ClaudeGateway gateway;
    private final AnalysisRuns runs;
    private final AnalysisProperties props;
    private final LinkCandidates candidates;
    private final JobQueue queue;
    private final ApplicationEventPublisher events;
    private final ActivityLog activity;
    private final String system = resource("analysis/prompt-link-v1.txt");
    private final String schema = resource("analysis/schema-link-v1.json");

    LinkMaterial(JdbcClient db, TransactionTemplate tx, Clock clock, ClaudeGateway gateway, AnalysisRuns runs,
                 AnalysisProperties props, LinkCandidates candidates, JobQueue queue,
                 ApplicationEventPublisher events, ActivityLog activity) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.gateway = gateway;
        this.runs = runs;
        this.props = props;
        this.candidates = candidates;
        this.queue = queue;
        this.events = events;
        this.activity = activity;
    }

    static class Invalid extends Exception {
        Invalid(String message, Throwable cause) {
            super(message, cause);
        }
    }

    enum Kind { NEW_TARGET, AUTO, CANDIDATES, HELD, NO_MATCH }

    /** 후보 하나의 판단 */
    record Judged(UUID targetId, Judgment judgment, List<String> clues, String reason) {
    }

    record Decision(UUID itemId, String fingerprint, String targetType, String identityUnit, Kind kind,
                    List<Judged> judged) {
    }

    /** 새 근거로 다시 본 기존 연결. contrary면 연결을 유지한 채 확인 필요가 된다. */
    record Recheck(UUID linkId, UUID itemId, String fingerprint, String identityUnit, boolean contrary,
                   List<Judged> judged) {
    }

    private record LinkedRow(UUID id, String identification, String fingerprint, String name, String unit,
                             String targetType, UUID targetId, UUID linkId) {
        ItemRow item() {
            return new ItemRow(id, identification, fingerprint, name, unit, targetType);
        }
    }

    private record ItemRow(UUID id, String identification, String fingerprint, String name, String unit,
                           String targetType) {
    }

    private record Output(List<Answer> judgments) {
    }

    private record Answer(String candidateKey, String judgment, List<String> decidingClues, String reason) {
    }

    /**
     * 그 자료의 아직 연결·후보가 없는 항목(not_needed 제외)을 판단해 적용하고 작업을 끝낸다. 단서 보완 작업이면 그 항목만 본다.
     * 같은 근거로 해당 없음·해제한 대상은 후보에서 빠진다({@link LinkCandidates}).
     * 모델 호출 오류는 {@link ClaudeGateway.GatewayException}, 스키마 밖 응답은 {@link Invalid}로 알린다(아무것도 쓰지 않음).
     */
    ResultApplier.Outcome run(JobQueue.Job job, String owner) throws Invalid {
        var items = db.sql("""
                        select i.id, i.identification, i.input_fingerprint as fingerprint,
                               coalesce(n.value_text, '') as name, coalesce(u.value_text, '') as unit,
                               coalesce(t.value_text, 'other') as target_type
                        from items i
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        left join info_values u on u.item_id = i.id and u.field = 'identity_unit' and u.state = 'current'
                        left join info_values t on t.item_id = i.id and t.field = 'target_type' and t.state = 'current'
                        where i.material_id = :material and i.identification <> 'not_needed'
                          and (cast(:item as uuid) is null or i.id = :item)
                          and not exists (select 1 from item_links l
                                          where l.item_id = i.id and l.status in ('linked', 'candidate'))
                        order by i.mention_no
                        """)
                .param("material", job.materialId()).param("item", job.itemId()).query(ItemRow.class).list();
        var decisions = new ArrayList<Decision>();
        for (var item : items) {
            // 항목마다 모델을 부르므로 임대를 늘려 둔다. 이미 잃었으면 다른 작업자가 이어받았다.
            if (!queue.renewLease(job, owner)) return ResultApplier.Outcome.LOST_LEASE;
            var found = candidates.find(new LinkCandidates.Query(job.accountId(), job.materialId(), item.id(),
                    item.name(), item.unit(), item.fingerprint()));
            var judged = found.isEmpty() ? List.<Judged>of()
                    : judge(job, item, found.stream().map(LinkCandidates.Candidate::targetId).toList());
            decisions.add(new Decision(item.id(), item.fingerprint(), item.targetType(), item.unit(),
                    decide(item, judged), judged));
        }
        var rechecks = new ArrayList<Recheck>();
        for (var linked : linkedWithNewEvidence(job.materialId(), job.itemId())) {
            if (!queue.renewLease(job, owner)) return ResultApplier.Outcome.LOST_LEASE;
            var item = linked.item();
            // 견줄 다른 항목이 없는 대상(이 항목만 연결됨)은 다시 볼 것이 없다.
            var judged = linkedItems(linked.targetId(), item.id()).isEmpty() ? List.<Judged>of()
                    : judge(job, item, List.of(linked.targetId()));
            var contrary = judged.stream().anyMatch(j -> j.judgment() == Judgment.DIFFERENT)
                    || (!judged.isEmpty() && unitCheck(InfoValues.norm(item.unit()), linked.targetId(), item.id())
                    == UnitCheck.DIFFERENT);
            rechecks.add(new Recheck(linked.linkId(), item.id(), item.fingerprint(), item.unit(), contrary, judged));
        }
        return apply(job, owner, decisions, rechecks);
    }

    /**
     * 연결된 항목 중 연결을 정하거나 확인한 뒤 입력 지문이 바뀐(새 근거) 것. 이미 확인 필요인 항목은 다시 보지 않는다.
     */
    private List<LinkedRow> linkedWithNewEvidence(UUID materialId, UUID itemId) {
        return db.sql("""
                        select i.id, i.identification, i.input_fingerprint as fingerprint,
                               coalesce(n.value_text, '') as name, coalesce(u.value_text, '') as unit,
                               coalesce(t.value_text, 'other') as target_type, l.target_id,
                               l.id as link_id
                        from items i
                        join item_links l on l.item_id = i.id and l.status = 'linked' and not l.needs_confirmation
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        left join info_values u on u.item_id = i.id and u.field = 'identity_unit' and u.state = 'current'
                        left join info_values t on t.item_id = i.id and t.field = 'target_type' and t.state = 'current'
                        where i.material_id = :material and i.identification <> 'not_needed'
                          and l.input_fingerprint <> i.input_fingerprint
                          and (cast(:item as uuid) is null or i.id = :item)
                        order by i.mention_no
                        """)
                .param("material", materialId).param("item", itemId).query(LinkedRow.class).list();
    }

    /** 정책 매핑 */
    private Kind decide(ItemRow item, List<Judged> judged) {
        var strong = 0;
        var weak = 0;
        var hold = 0;
        for (var j : judged) {
            switch (j.judgment()) {
                case SAME -> {
                    if (j.clues().isEmpty()) weak++;
                    else strong++;
                }
                case HOLD -> hold++;
                case DIFFERENT -> {
                }
            }
        }
        if (strong == 1 && weak == 0 && hold == 0) return Kind.AUTO;
        if (strong > 0 || hold > 0) return Kind.CANDIDATES;
        if (weak > 0) return Kind.HELD;
        return item.identification().equals("identified") ? Kind.NEW_TARGET : Kind.NO_MATCH;
    }

    /** 게이트웨이 ‘연결 판단’. 실행 기록에 LINK로 남기고, 구분 단위가 서로 다른 ‘같음’은 보류로 바꾼다. */
    private List<Judged> judge(JobQueue.Job job, ItemRow item, List<UUID> targetIds) throws Invalid {
        var body = new LinkedHashMap<String, Object>();
        body.put("new", describe(List.of(item.id())).get(0));
        var described = new ArrayList<Map<String, Object>>();
        for (var targetId : targetIds) {
            var candidate = new LinkedHashMap<String, Object>();
            candidate.put("candidate_key", targetId.toString());
            candidate.put("linked_items", describe(linkedItems(targetId, item.id())));
            described.add(candidate);
        }
        body.put("candidates", described);
        var request = new ClaudeGateway.ExtractRequest(props.model(), props.maxTokens(), system, schema, List.of(),
                json(body));
        var startedAt = clock.instant();
        ClaudeGateway.Extraction extraction;
        try {
            extraction = gateway.judgeLinks(request);
        } catch (ClaudeGateway.GatewayException e) {
            runs.record(job, STAGE, call(e.partial), startedAt, e.errorClass.outcome, null);
            throw e;
        }
        Output output;
        try {
            output = OUTPUT.readValue(extraction.json(), Output.class);
            if (output.judgments() == null) throw new IllegalArgumentException("judgments missing");
            for (var j : output.judgments()) {
                if (Judgment.of(j.judgment()) == null || j.candidateKey() == null) {
                    throw new IllegalArgumentException("invalid judgment " + j.judgment());
                }
            }
        } catch (Exception e) {
            runs.record(job, STAGE, call(extraction), startedAt, ClaudeGateway.ErrorClass.SCHEMA_VIOLATION.outcome,
                    null);
            throw new Invalid("link output does not match schema " + SCHEMA_VERSION, e);
        }
        runs.record(job, STAGE, call(extraction), startedAt, "ok", null);
        var byKey = new LinkedHashMap<String, Answer>();
        for (var j : output.judgments()) byKey.putIfAbsent(j.candidateKey(), j);
        var unit = InfoValues.norm(item.unit());
        var judged = new ArrayList<Judged>();
        for (var targetId : targetIds) {
            var j = byKey.get(targetId.toString());
            // 판단이 빠진 후보는 보류로 본다(목록에 없는 키는 버린다).
            if (j == null) {
                judged.add(new Judged(targetId, Judgment.HOLD, List.of(), "판단 없음"));
                continue;
            }
            var judgment = Judgment.of(j.judgment());
            var clues = j.decidingClues() == null ? List.<String>of()
                    : j.decidingClues().stream().filter(c -> c != null && !c.isBlank()).toList();
            if (judgment == Judgment.SAME) {
                switch (unitCheck(unit, targetId, item.id())) {
                    // 새 항목에 구분 단위가 없다: 구분 단서 누락 → 보류(판단 불가)
                    case MISSING -> clues = List.of();
                    // 구분 단위가 다르다: 충돌 → 후보 확인
                    case DIFFERENT -> judgment = Judgment.HOLD;
                    case MATCH -> {
                    }
                }
            }
            judged.add(new Judged(targetId, judgment, clues, j.reason() == null ? "" : j.reason()));
        }
        return judged;
    }

    enum UnitCheck { MATCH, MISSING, DIFFERENT }

    /**
     * 대상에 구분 단위가 없거나 새 항목의 구분 단위가 그중 하나와 같으면 MATCH, 대상에는 있는데 새 항목에 없으면 MISSING,
     * 서로 다르면 DIFFERENT다.
     */
    private UnitCheck unitCheck(String unit, UUID targetId, UUID self) {
        var units = Set.copyOf(db.sql("""
                        select v.value_norm from item_links l
                        join info_values v on v.item_id = l.item_id and v.field = 'identity_unit' and v.state = 'current'
                        where l.target_id = :target and l.status = 'linked' and l.item_id <> :self
                        """)
                .param("target", targetId).param("self", self).query(String.class).list());
        if (units.isEmpty() || units.contains(unit)) return UnitCheck.MATCH;
        return unit.isEmpty() ? UnitCheck.MISSING : UnitCheck.DIFFERENT;
    }

    /** 판단에 보여 줄 대상의 연결 항목(최근 3개, 판단하는 항목 자신은 빼고) */
    private List<UUID> linkedItems(UUID targetId, UUID self) {
        return db.sql("""
                        select item_id from item_links where target_id = :target and status = 'linked'
                          and item_id <> :self
                        order by created_at desc limit 3
                        """)
                .param("target", targetId).param("self", self).query(UUID.class).list();
    }

    private record ValueRow(UUID itemId, String field, String key, String valueText) {
    }

    private record CluesRow(UUID id, String clues) {
    }

    /** 항목들의 이름·구분 단위·대상 종류·읽은 단서·속성·분류 */
    private List<Map<String, Object>> describe(List<UUID> itemIds) {
        if (itemIds.isEmpty()) return List.of();
        var values = db.sql("""
                        select item_id, field, key, value_text from info_values
                        where item_id in (:ids) and state = 'current'
                          and field in ('target_name', 'identity_unit', 'target_type', 'attribute', 'classification')
                        order by created_at, value_text
                        """)
                .param("ids", itemIds).query(ValueRow.class).list();
        var clues = db.sql("select id, clues::text as clues from items where id in (:ids)")
                .param("ids", itemIds).query(CluesRow.class).list();
        var out = new ArrayList<Map<String, Object>>();
        for (var id : itemIds) {
            var item = new LinkedHashMap<String, Object>();
            var own = values.stream().filter(v -> v.itemId().equals(id)).toList();
            item.put("name", first(own, "target_name"));
            item.put("identity_unit", first(own, "identity_unit"));
            item.put("target_type", first(own, "target_type"));
            item.put("attributes", own.stream().filter(v -> v.field().equals("attribute"))
                    .map(v -> v.key() + ": " + v.valueText()).toList());
            item.put("classifications", own.stream().filter(v -> v.field().equals("classification"))
                    .map(v -> v.key() + ": " + v.valueText()).toList());
            item.put("legible_clues", clues.stream().filter(c -> c.id().equals(id)).findFirst()
                    .map(c -> clueTexts(c.clues())).orElse(List.of()));
            out.add(item);
        }
        return out;
    }

    private static String first(List<ValueRow> rows, String field) {
        return rows.stream().filter(v -> v.field().equals(field)).map(ValueRow::valueText).findFirst().orElse("");
    }

    private static List<String> clueTexts(String json) {
        try {
            List<Map<String, String>> raw = JSON.readValue(json, new TypeReference<>() {
            });
            return raw.stream().map(c -> c.get("text")).filter(t -> t != null && !t.isBlank()).toList();
        } catch (Exception e) {
            return List.of();
        }
    }

    private record Lock(String status, String leaseOwner) {
    }

    private ResultApplier.Outcome apply(JobQueue.Job job, String owner, List<Decision> decisions,
                                        List<Recheck> rechecks) {
        return tx.execute(status -> {
            var lock = db.sql("select status, lease_owner from jobs where id = :id for update")
                    .param("id", job.id()).query(Lock.class).single();
            if (!"running".equals(lock.status()) || !owner.equals(lock.leaseOwner())) {
                return ResultApplier.Outcome.LOST_LEASE;
            }
            var now = Timestamp.from(clock.instant());
            var alive = db.sql("select id from materials where id = :material for update")
                    .param("material", job.materialId()).query(UUID.class).optional().isPresent();
            if (!alive) {
                queue.finishLocked(job, "cancelled", now);
                return ResultApplier.Outcome.MATERIAL_GONE;
            }
            for (var d : decisions) write(job, d, now);
            for (var r : rechecks) recheck(r);
            queue.finishLocked(job, "succeeded", now);
            return ResultApplier.Outcome.APPLIED;
        });
    }

    private void write(JobQueue.Job job, Decision d, Timestamp now) {
        // 판단하는 사이 연결·후보가 생겼으면(사용자 연결 등) 이 판단은 버린다. 항목 행을 잠가 확인과 쓰기 사이를 막는다.
        db.sql("select id from items where id = :item for update").param("item", d.itemId()).query(UUID.class)
                .optional();
        var decided = db.sql("""
                        select count(*) from item_links where item_id = :item and status in ('linked', 'candidate')
                        """)
                .param("item", d.itemId()).query(Long.class).single() > 0;
        if (decided) return;
        // 같은 근거로 사용자가 해제·해당 없음을 골랐거나 대상을 지운 항목에는 새 대상을 만들지 않는다(자동 재연결과 같다).
        var userEnded = db.sql("""
                        select count(*) from item_links where item_id = :item and input_fingerprint = :fingerprint
                          and status in ('rejected', 'unlinked', 'target_deleted')
                        """)
                .param("item", d.itemId()).param("fingerprint", d.fingerprint()).query(Long.class).single() > 0;
        var kind = userEnded && d.kind() == Kind.NEW_TARGET ? Kind.NO_MATCH : d.kind();
        var outcome = switch (kind) {
            case HELD -> "held";
            case NO_MATCH -> "no_match";
            default -> null;
        };
        db.sql("update items set link_outcome = :outcome where id = :id")
                .param("outcome", outcome).param("id", d.itemId()).update();
        recordDecision(job, d, kind);
        switch (kind) {
            case NEW_TARGET -> {
                var targetId = UUID.randomUUID();
                db.sql("""
                                insert into targets (id, account_id, target_type, created_at)
                                values (:id, :account, :type, :now)
                                """)
                        .param("id", targetId).param("account", job.accountId()).param("type", d.targetType())
                        .param("now", now).update();
                link(job, d, targetId, "linked", null, Map.of("reason", "new_target"), now);
            }
            case AUTO -> {
                var same = d.judged().stream().filter(j -> j.judgment() == Judgment.SAME).findFirst().orElseThrow();
                link(job, d, same.targetId(), "linked", Judgment.SAME.db,
                        Map.of("deciding_clues", same.clues(), "reason", same.reason()), now);
            }
            case CANDIDATES, HELD -> {
                for (var j : d.judged()) {
                    if (j.judgment() == Judgment.DIFFERENT) continue;
                    link(job, d, j.targetId(), "candidate", j.judgment().db,
                            Map.of("deciding_clues", j.clues(), "reason", j.reason()), now);
                }
            }
            case NO_MATCH -> {
            }
        }
    }

    /**
     * 평가 기록: 적용한 판단과 근거. outcome은 new_target(새 대상 — judgments가 비었으면 후보 없음, 모두 different면 별개) /
     * auto_linked / candidates / held / no_match(미확인 항목의 후보 없음·모두 다름).
     */
    private void recordDecision(JobQueue.Job job, Decision d, Kind kind) {
        recordJudgment(job.accountId(), "link_decision", d.itemId(), job.materialId(),
                kind == Kind.AUTO ? "auto_linked" : kind.name().toLowerCase(Locale.ROOT), d.identityUnit(),
                d.fingerprint(), d.judged());
    }

    private void recordJudgment(UUID accountId, String type, UUID itemId, UUID materialId, String outcome,
                                String identityUnit, String fingerprint, List<Judged> judged) {
        var payload = new LinkedHashMap<String, Object>();
        payload.put("outcome", outcome);
        payload.put("materialId", materialId);
        payload.put("identityUnit", identityUnit);
        payload.put("inputFingerprint", fingerprint);
        payload.put("judgments", judged.stream().map(j -> Map.of("targetId", j.targetId(),
                "judgment", j.judgment().db, "decidingClues", j.clues(), "reason", j.reason())).toList());
        activity.record(accountId, type, itemId, payload);
    }

    /**
     * 다시 본 연결을 지금 근거로 확인한 것으로 남긴다(같은 근거로 다시 보지 않음). 반대 근거면 연결은 그대로 두고 확인 필요로 한다.
     * 판단하는 사이 사용자가 연결을 바꿨으면(같은 대상에 다시 연결해 행이 바뀐 경우도) 버린다.
     */
    private void recheck(Recheck r) {
        db.sql("select id from items where id = :item for update").param("item", r.itemId()).query(UUID.class)
                .optional();
        var held = db.sql("""
                        update item_links l set needs_confirmation = :contrary, input_fingerprint = :fingerprint
                        from items i
                        where l.id = :link and l.status = 'linked' and not l.needs_confirmation and i.id = l.item_id
                        returning l.account_id, i.material_id, l.target_id
                        """)
                .param("contrary", r.contrary()).param("fingerprint", r.fingerprint()).param("link", r.linkId())
                .query(LinkEvents.NeedsConfirmation.class).optional();
        // 확인 필요를 켜는 곳은 여기 하나다. 공유는 같은 트랜잭션에서 그 자료를 공개 보류한다.
        if (r.contrary()) held.ifPresent(events::publishEvent);
        held.ifPresent(h -> recordJudgment(h.accountId(), "link_recheck", r.itemId(), h.materialId(),
                r.contrary() ? "needs_confirmation" : "confirmed", r.identityUnit(), r.fingerprint(), r.judged()));
    }

    private void link(JobQueue.Job job, Decision d, UUID targetId, String status, String judgment,
                      Map<String, Object> detail, Timestamp now) {
        db.sql("""
                        insert into item_links (id, account_id, item_id, target_id, status, origin, judgment, detail,
                                                input_fingerprint, created_at)
                        values (:id, :account, :item, :target, :status, :origin, :judgment, cast(:detail as jsonb),
                                :fingerprint, :now)
                        on conflict do nothing
                        """)
                .param("id", UUID.randomUUID()).param("account", job.accountId()).param("item", d.itemId())
                .param("target", targetId).param("status", status)
                .param("origin", status.equals("linked") ? "auto" : null).param("judgment", judgment)
                .param("detail", json(detail)).param("fingerprint", d.fingerprint()).param("now", now).update();
    }

    private AnalysisRuns.ModelCall call(ClaudeGateway.Extraction usage) {
        return new AnalysisRuns.ModelCall(props.model(), PROMPT_VERSION, SCHEMA_VERSION, Map.of(), usage);
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String resource(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
