package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.nebulaesthetic.repick.analysis.OrganizeOutput.nonNull;

/**
 * 분석 결과를 적용한다. 작업 행을 잠근 트랜잭션에서 상태가 아직 running이고 임대 소유자가 자신일 때만 커밋한다.
 * 항목은 단서·이름이 겹치는 기존 항목에 이어 붙여 ID를 유지한다.
 * 사용자 결정이 있는 칸(사용자 값·거절·제거가 있는 칸)은 덮지 않고 다른 값을 변경 제안(proposed)으로만 남긴다.
 * 그 칸에 같은 입력 지문·근거 종류의 값이 이미 있었으면 값이 달라도 제안을 만들지 않는다(같은 근거로 다시 묻지 않음).
 * 나머지 칸은 이전 AI 값을 superseded로 남기고 새 값을 적용한다.
 */
@Component
class ResultApplier {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ClassValues classValues;

    ResultApplier(JdbcClient db, TransactionTemplate tx, Clock clock, ClassValues classValues) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.classValues = classValues;
    }

    private record Lock(String status, String leaseOwner) {
    }

    enum Outcome { APPLIED, LOST_LEASE, MATERIAL_GONE }

    private record ItemRow(UUID id, String clues, String name) {
    }

    private record ValueRow(UUID id, UUID itemId, String field, String key, String valueNorm, String basis,
                            String state, String inputFingerprint) {
        String slot() {
            return ResultApplier.slot(itemId, field, key);
        }

        boolean decided() {
            return basis.equals("user") || state.equals("dismissed") || state.equals("removed");
        }
    }

    /**
     * `searched`는 분석 B를 거친 항목(mention 번호)별 검색 결과 구분과 인용 근거다.
     * `fingerprint`는 이번 분석의 입력 지문이다.
     */
    Outcome apply(JobQueue.Job job, String owner, OrganizeOutput out, Map<Integer, SearchSupplement.Searched> searched,
                  String fingerprint) {
        return tx.execute(status -> {
            var lock = db.sql("select status, lease_owner from jobs where id = :id for update")
                    .param("id", job.id()).query(Lock.class).single();
            if (!"running".equals(lock.status()) || !owner.equals(lock.leaseOwner())) return Outcome.LOST_LEASE;
            var now = Timestamp.from(clock.instant());
            // 자료 행을 잠가 같은 자료의 정리 수정과 겹치지 않게 한다.
            var alive = db.sql("""
                            select m.id from materials m join accounts a on a.id = m.account_id
                            where m.id = :material and a.status = 'active'
                            for update of m
                            """)
                    .param("material", job.materialId()).query(UUID.class).optional().isPresent();
            if (!alive) {
                finish(job, "cancelled", now);
                return Outcome.MATERIAL_GONE;
            }
            var itemIds = matchItems(job.materialId(), out.mentions());
            var rows = db.sql("""
                            select id, item_id, field, key, value_norm, basis, state, input_fingerprint
                            from info_values where material_id = :material
                            """)
                    .param("material", job.materialId()).query(ValueRow.class).list();
            var decidedSlots = new HashSet<String>();
            rows.stream().filter(ValueRow::decided).forEach(r -> decidedSlots.add(r.slot()));
            var supersede = rows.stream()
                    .filter(r -> r.state().equals("current") && !r.basis().equals("user")
                            && !decidedSlots.contains(r.slot()))
                    .map(ValueRow::id).toList();
            if (!supersede.isEmpty()) {
                db.sql("update info_values set state = 'superseded' where id in (:ids)").param("ids", supersede)
                        .update();
            }
            var values = new Values(job, now, fingerprint, rows, decidedSlots);
            var m = out.material();
            values.add(null, "descriptive_title", "", m.descriptiveTitle(), "inferred");
            values.add(null, "summary", "", m.summary(), "inferred");
            values.add(null, "page_kind", "", m.pageKind(), "inferred");
            if (m.source() != null) {
                values.add(null, "source_title", "", m.source().title(), "original");
                values.add(null, "source_author", "", m.source().authorOrChannel(), "original");
                values.add(null, "source_url", "", m.source().url(), "original");
            }
            for (var keyword : new LinkedHashSet<>(nonNull(m.keywords()))) {
                values.add(null, "keyword", "", keyword, "inferred");
            }
            for (var mention : out.mentions()) {
                var clues = nonNull(mention.legibleClues());
                var search = searched.get(mention.mentionNo());
                var cited = search == null ? List.<ClaudeGateway.EvidenceItem>of() : search.cited();
                var before = search == null ? null : search.before();
                var existing = itemIds.get(mention.mentionNo());
                var itemId = existing == null ? UUID.randomUUID() : existing;
                db.sql(existing == null ? """
                                insert into items (id, account_id, material_id, mention_no, clues, identification,
                                                   supplement_needed, reason, search_outcome, input_fingerprint,
                                                   created_at)
                                values (:id, :account, :material, :no, cast(:clues as jsonb), :identification,
                                        :supplement, :reason, :search, :fingerprint, :now)
                                """ : """
                                update items set mention_no = :no, clues = cast(:clues as jsonb),
                                                 identification = :identification, supplement_needed = :supplement,
                                                 reason = :reason, search_outcome = :search,
                                                 input_fingerprint = :fingerprint
                                where id = :id
                                """)
                        .param("id", itemId).param("account", job.accountId()).param("material", job.materialId())
                        .param("no", mention.mentionNo()).param("clues", json(clues.stream()
                                .map(c -> Map.of("text", c.text(), "location", c.location(), "basis", "original"))
                                .toList()))
                        .param("identification", OrganizeOutput.STATUS.get(mention.status()))
                        .param("supplement", OrganizeOutput.SUPPLEMENT.get(mention.supplementNeeded()))
                        .param("reason", mention.reason() == null ? "" : mention.reason())
                        .param("search", search == null ? null : search.outcome()).param("fingerprint", fingerprint)
                        .param("now", now)
                        .update();
                values.add(itemId, "target_name", "", mention.targetName(),
                        basisOfName(mention.targetName(), clues, cited, before == null ? null : before.targetName()), cited);
                values.add(itemId, "identity_unit", "", mention.identityUnit(),
                        basisOfName(mention.identityUnit(), clues, cited, before == null ? null : before.identityUnit()),
                        cited);
                values.add(itemId, "target_type", "", OrganizeOutput.TARGET_TYPE.get(mention.targetType()), "inferred",
                        cited);
                for (var a : nonNull(mention.attributes())) {
                    values.add(itemId, "attribute", a.name(), a.value(), OrganizeOutput.BASIS.get(a.basis()), cited);
                }
                for (var c : nonNull(mention.classifications())) {
                    values.add(itemId, "classification", OrganizeOutput.AXIS.get(c.axis()), c.value(),
                            OrganizeOutput.BASIS.get(c.basis()), cited);
                }
            }
            finish(job, "succeeded", now);
            return Outcome.APPLIED;
        });
    }

    /**
     * 새 항목(mention 번호)을 기존 항목 ID에 잇는다. 읽은 단서 글이 겹치거나 이름이 같은 항목 중 가장 많이 겹치는 것을 고른다.
     * 이어지지 않은 기존 항목은 지운다. 단, 사용자 결정(사용자 값·거절·제거)이 있는 항목은 남긴다.
     */
    private Map<Integer, UUID> matchItems(UUID materialId, List<OrganizeOutput.Mention> mentions) {
        var existing = db.sql("""
                        select i.id, i.clues::text as clues, n.value_norm as name from items i
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        where i.material_id = :material order by i.mention_no
                        """)
                .param("material", materialId).query(ItemRow.class).list();
        var free = new ArrayList<>(existing);
        var matched = new HashMap<Integer, UUID>();
        for (var mention : mentions) {
            var clues = nonNull(mention.legibleClues()).stream().map(c -> norm(c.text())).collect(Collectors.toSet());
            var name = mention.targetName() == null ? null : norm(mention.targetName());
            ItemRow best = null;
            var bestScore = 0;
            for (var item : free) {
                var score = 2 * (int) clueTexts(item.clues()).stream().filter(clues::contains).count()
                        + (name != null && !name.isEmpty() && name.equals(item.name()) ? 1 : 0);
                if (score > bestScore) {
                    best = item;
                    bestScore = score;
                }
            }
            if (best != null) {
                free.remove(best);
                matched.put(mention.mentionNo(), best.id());
            }
        }
        var gone = free.stream().map(ItemRow::id).toList();
        if (!gone.isEmpty()) {
            db.sql("""
                            delete from items i where i.id in (:ids)
                              and not exists (select 1 from info_values v where v.item_id = i.id
                                              and (v.basis = 'user' or v.state in ('dismissed', 'removed')))
                            """)
                    .param("ids", gone).update();
        }
        return matched;
    }

    private static List<String> clueTexts(String json) {
        try {
            List<Map<String, String>> raw = JSON.readValue(json, new TypeReference<>() {
            });
            return raw.stream().map(c -> c.get("text")).filter(t -> t != null && !t.isBlank())
                    .map(ResultApplier::norm).toList();
        } catch (Exception e) {
            return List.of();
        }
    }

    private static String norm(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }

    private static String slot(UUID itemId, String field, String key) {
        return itemId + "|" + field + "|" + key;
    }

    /**
     * 이름·구분 단위는 실제로 읽은 단서에 그대로 있으면 ‘원본에서 읽음’, 검색 단계가 근거를 인용해 바꾼 값이면
     * ‘검색 근거’, 아니면 ‘AI 추정’이다.
     */
    private static String basisOfName(String value, List<OrganizeOutput.Clue> clues,
                                      List<ClaudeGateway.EvidenceItem> cited, String beforeSearch) {
        if (value == null || value.isBlank()) return "inferred";
        if (clues.stream().anyMatch(c -> c.text() != null && c.text().contains(value))) return "original";
        var changedBySearch = !cited.isEmpty() && !value.equals(beforeSearch);
        return changedBySearch ? "searched" : "inferred";
    }

    private void finish(JobQueue.Job job, String status, Timestamp now) {
        db.sql("""
                        update jobs set status = :status, finished_at = :now, lease_owner = null, lease_expires_at = null,
                                        error_stage = null, error_class = null, error_message = null
                        where id = :id
                        """)
                .param("status", status).param("now", now).param("id", job.id()).update();
    }

    /**
     * 같은 칸의 같은 값은 한 번만 넣는다. 검색 근거 값에는 그 항목이 인용한 근거를 붙인다.
     * 사용자 결정이 있는 칸이면 변경 제안으로만 넣는다(현재값과 같거나 같은 근거로 이미 나온 칸이면 넣지 않는다).
     */
    private final class Values {
        private final JobQueue.Job job;
        private final Timestamp now;
        private final String fingerprint;
        private final Set<String> decidedSlots;
        private final Set<String> currentInDecided = new HashSet<>();
        private final Set<String> sameBasis = new HashSet<>();
        private final Set<String> proposalsReplaced = new HashSet<>();
        private final Set<String> seen = new HashSet<>();

        Values(JobQueue.Job job, Timestamp now, String fingerprint, List<ValueRow> rows, Set<String> decidedSlots) {
            this.job = job;
            this.now = now;
            this.fingerprint = fingerprint;
            this.decidedSlots = decidedSlots;
            for (var r : rows) {
                if (!decidedSlots.contains(r.slot())) continue;
                if (r.state().equals("current")) currentInDecided.add(r.slot() + "|" + r.valueNorm());
                if (r.inputFingerprint() != null) sameBasis.add(r.slot() + "|" + r.inputFingerprint() + "|" + r.basis());
            }
        }

        void add(UUID itemId, String field, String key, String value, String basis) {
            add(itemId, field, key, value, basis, List.of());
        }

        void add(UUID itemId, String field, String key, String value, String basis,
                 List<ClaudeGateway.EvidenceItem> cited) {
            if (value == null || value.isBlank()) return;
            var norm = norm(value);
            var slot = slot(itemId, field, key);
            if (!seen.add(slot + "|" + norm)) return;
            var state = "current";
            if (decidedSlots.contains(slot)) {
                if (currentInDecided.contains(slot + "|" + norm)) return;
                if (sameBasis.contains(slot + "|" + fingerprint + "|" + basis)) return;
                // 새 근거의 제안이 오면 이 칸의 이전 제안은 대신한다.
                if (proposalsReplaced.add(slot)) {
                    db.sql("""
                                    update info_values set state = 'superseded'
                                    where material_id = :material and item_id is not distinct from :item
                                      and field = :field and key = :key and state = 'proposed'
                                    """)
                            .param("material", job.materialId()).param("item", itemId).param("field", field)
                            .param("key", key).update();
                }
                state = "proposed";
            }
            var classValue = field.equals("classification") ? classValues.resolve(job.accountId(), key, value) : null;
            db.sql("""
                            insert into info_values (id, account_id, material_id, item_id, field, key, value_text,
                                                     value_norm, class_value_id, basis, state, job_id, created_at,
                                                     evidence, input_fingerprint)
                            values (:id, :account, :material, :item, :field, :key, :value, :norm, :class, :basis,
                                    :state, :job, :now, cast(:evidence as jsonb), :fingerprint)
                            on conflict do nothing
                            """)
                    .param("id", UUID.randomUUID()).param("account", job.accountId())
                    .param("material", job.materialId()).param("item", itemId).param("field", field)
                    .param("key", key).param("value", value.trim()).param("norm", norm).param("class", classValue)
                    .param("basis", basis).param("state", state).param("job", job.id()).param("now", now)
                    .param("evidence", json(basis.equals("searched") ? cited : List.of()))
                    .param("fingerprint", fingerprint).update();
        }
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
