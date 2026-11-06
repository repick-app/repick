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
import java.util.Map;
import java.util.Optional;
import java.util.UUID;
import java.util.stream.Collectors;

import static com.nebulaesthetic.repick.analysis.OrganizeOutput.nonNull;

/**
 * 분석 결과를 적용한다. 작업 행을 잠근 트랜잭션에서 상태가 아직 running이고 임대 소유자가 자신일 때만 커밋한다.
 * 적용해도 작업은 running으로 남고, 이어지는 연결 단계가 끝낸다.
 * 항목은 단서·이름이 겹치는 기존 항목에 이어 붙여 ID를 유지한다.
 * 사용자 결정이 있는 칸(사용자 값·거절·제거가 있는 칸)은 덮지 않고, 새 결과가 다르면 칸 전체를 변경 제안(proposed)으로 남긴다.
 * 그 칸에 같은 입력 지문·근거 종류의 값이 이미 있었으면 값이 달라도 제안을 만들지 않는다(같은 근거로 다시 묻지 않음).
 * 나머지 칸은 이전 AI 값을 superseded로 남기고 새 값을 적용한다.
 * 단서 보완(enrich_item)은 그 항목만 바꾼다: 자료 전체 값과 다른 항목은 결과에 있어도 쓰지 않는다.
 * 촬영 위치를 넣어 분석했는데 결과가 올 때 위치가 꺼져 있으면 적용하지 않고 같은 작업을 위치 없이 다시 등록한다.
 */
@Component
class ResultApplier {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ClassValues classValues;
    private final JobQueue queue;

    ResultApplier(JdbcClient db, TransactionTemplate tx, Clock clock, ClassValues classValues, JobQueue queue) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.classValues = classValues;
        this.queue = queue;
    }

    private record Lock(String status, String leaseOwner) {
    }

    /** MATERIAL_GONE: 자료(단서 보완이면 그 항목)가 없어 취소했다. LOCATION_OFF: 위치가 꺼져 적용하지 않고 다시 등록했다. */
    enum Outcome { APPLIED, LOST_LEASE, MATERIAL_GONE, LOCATION_OFF }

    private record Alive(boolean locationEnabled) {
    }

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
     * `prepared`는 이번 분석의 입력이다(입력 지문, 위치 사용).
     */
    Outcome apply(JobQueue.Job job, String owner, OrganizeOutput out, Map<Integer, SearchSupplement.Searched> searched,
                  AnalysisInput.Prepared prepared) {
        return tx.execute(status -> {
            // 계정 삭제 시작(계정 행 → 작업)과 같은 순서로 계정 행을 먼저 잠근다. 위치가 꺼진 결과의 재등록이
            // 계정 행을 잠가도 삭제 시작과 교착하지 않고, 삭제가 먼저면 여기서 기다렸다가 임대를 잃은 것을 본다.
            db.sql("select id from accounts where id = :account for share").param("account", job.accountId())
                    .query(UUID.class).single();
            var lock = db.sql("select status, lease_owner from jobs where id = :id for update")
                    .param("id", job.id()).query(Lock.class).single();
            if (!"running".equals(lock.status()) || !owner.equals(lock.leaseOwner())) return Outcome.LOST_LEASE;
            var now = Timestamp.from(clock.instant());
            // 자료 행을 잠가 같은 자료의 정리 수정과 겹치지 않게 한다.
            var alive = db.sql("""
                            select m.location_enabled from materials m join accounts a on a.id = m.account_id
                            where m.id = :material and a.status = 'active'
                            for update of m
                            """)
                    .param("material", job.materialId()).query(Alive.class).optional();
            var enrich = job.itemId() != null;
            // 보완할 항목이 그 사이 지워졌으면(재분석이 지운 경우 등) 지워진 자료와 같이 취소한다.
            if (alive.isPresent() && enrich && db.sql("select id from items where id = :item and material_id = :material")
                    .param("item", job.itemId()).param("material", job.materialId()).query(UUID.class).optional()
                    .isEmpty()) {
                alive = Optional.empty();
            }
            if (alive.isEmpty()) {
                queue.finishLocked(job, "cancelled", now);
                return Outcome.MATERIAL_GONE;
            }
            if (prepared.usedLocation() && !alive.get().locationEnabled()) {
                queue.finishLocked(job, "cancelled", now);
                queue.requeue(job);
                return Outcome.LOCATION_OFF;
            }
            var itemIds = enrich ? enrichMatch(job.itemId(), out.mentions()) : matchItems(job.materialId(), out.mentions());
            var mentions = out.mentions().stream().filter(m -> !enrich || itemIds.containsKey(m.mentionNo())).toList();
            var rows = db.sql("""
                            select id, item_id, field, key, value_norm, basis, state, input_fingerprint
                            from info_values where material_id = :material
                            """)
                    .param("material", job.materialId()).query(ValueRow.class).list();
            var decidedSlots = new HashSet<String>();
            rows.stream().filter(ValueRow::decided).forEach(r -> decidedSlots.add(r.slot()));
            // 새 결과에 없는데 남긴 항목(사용자 결정이 있는 항목)은 그대로 둔다.
            var matched = new HashSet<>(itemIds.values());
            var supersede = rows.stream()
                    // 보완은 새 결과에 이어진 그 항목만 바꾼다(이어진 것이 없으면 아무것도 바꾸지 않는다).
                    .filter(r -> matched.contains(r.itemId()) || (!enrich && r.itemId() == null))
                    .filter(r -> r.state().equals("current") && !r.basis().equals("user")
                            && !decidedSlots.contains(r.slot()))
                    .map(ValueRow::id).toList();
            if (!supersede.isEmpty()) {
                db.sql("update info_values set state = 'superseded' where id in (:ids)").param("ids", supersede)
                        .update();
            }
            var values = new Values(job, now, prepared, rows, decidedSlots);
            var m = out.material();
            if (!enrich) {
                values.scope(null);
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
            }
            for (var mention : mentions) {
                var clues = nonNull(mention.legibleClues());
                var search = searched.get(mention.mentionNo());
                var cited = search == null ? List.<ClaudeGateway.EvidenceItem>of() : search.cited();
                var before = search == null ? null : search.before();
                var existing = itemIds.get(mention.mentionNo());
                var itemId = existing == null ? UUID.randomUUID() : existing;
                values.scope(itemId);
                // 사용자가 더한 단서는 새 결과에 없어도 남긴다. 보완은 표시 순서를 바꾸지 않는다.
                db.sql(existing == null ? """
                                insert into items (id, account_id, material_id, mention_no, clues, identification,
                                                   supplement_needed, reason, search_outcome, input_fingerprint,
                                                   created_at)
                                values (:id, :account, :material, :no, cast(:clues as jsonb), :identification,
                                        :supplement, :reason, :search, :fingerprint, :now)
                                """ : """
                                update items set mention_no = case when :enrich then mention_no else :no end,
                                                 clues = cast(:clues as jsonb) || coalesce((
                                                     select jsonb_agg(c) from jsonb_array_elements(items.clues) c
                                                     where c ->> 'basis' = 'user'), '[]'),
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
                        .param("search", search == null ? null : search.outcome())
                        .param("fingerprint", prepared.fingerprintOf(itemId)).param("now", now).param("enrich", enrich)
                        .update();
                values.add(itemId, "target_name", "", mention.targetName(),
                        basisOfName(mention.targetName(), clues, cited, before == null ? null : before.targetName()), cited);
                values.add(itemId, "identity_unit", "", mention.identityUnit(),
                        basisOfName(mention.identityUnit(), clues, cited, before == null ? null : before.identityUnit()),
                        cited);
                values.add(itemId, "target_type", "", OrganizeOutput.TARGET_TYPE.get(mention.targetType()), "inferred",
                        cited);
                for (var a : nonNull(mention.attributes())) {
                    values.add(itemId, "attribute", a.name(), a.value(), OrganizeOutput.BASIS.get(a.basis()), cited,
                            OrganizeOutput.LOCATION.equals(a.basis()));
                }
                for (var c : nonNull(mention.classifications())) {
                    values.add(itemId, "classification", OrganizeOutput.AXIS.get(c.axis()), c.value(),
                            OrganizeOutput.BASIS.get(c.basis()), cited, OrganizeOutput.LOCATION.equals(c.basis()));
                }
            }
            values.flush();
            // 작업은 이어지는 연결 단계(LinkMaterial)가 끝낸다.
            return Outcome.APPLIED;
        });
    }

    /**
     * 새 항목(mention 번호)을 기존 항목 ID에 잇는다. 읽은 단서 글이 겹치거나 이름이 같은 항목 중 가장 많이 겹치는 것을 고른다.
     * 이어지지 않은 기존 항목은 지운다. 단, 사용자 결정(사용자 값·거절·제거, 사용자 연결·해당 없음·해제·대상 삭제)이나
     * 단서 보완(사용자 단서·보완 사진)이 있는 항목은 값까지 그대로 남긴다.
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
            var clues = nonNull(mention.legibleClues()).stream().map(c -> InfoValues.norm(c.text())).collect(Collectors.toSet());
            var name = mention.targetName() == null ? null : InfoValues.norm(mention.targetName());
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
                              and not exists (select 1 from item_links l where l.item_id = i.id
                                              and (l.origin = 'user' or l.status in ('rejected', 'unlinked', 'target_deleted')))
                              and not i.clues @> '[{"basis": "user"}]'
                              and not exists (select 1 from materials s where s.supplement_for_item_id = i.id)
                            """)
                    .param("ids", gone).update();
        }
        return matched;
    }

    /**
     * 단서 보완: 보완한 항목에 가장 많이 겹치는 새 항목 하나만 잇는다. 겹치는 것이 없으면 아무것도 바꾸지 않는다
     * (보완 후에도 정하지 못함과 같다).
     */
    private Map<Integer, UUID> enrichMatch(UUID itemId, List<OrganizeOutput.Mention> mentions) {
        var item = db.sql("""
                        select i.id, i.clues::text as clues, n.value_norm as name from items i
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        where i.id = :item
                        """)
                .param("item", itemId).query(ItemRow.class).list().get(0);
        var known = clueTexts(item.clues());
        OrganizeOutput.Mention best = null;
        var bestScore = 0;
        for (var mention : mentions) {
            var clues = nonNull(mention.legibleClues()).stream().map(c -> InfoValues.norm(c.text())).collect(Collectors.toSet());
            var name = mention.targetName() == null ? null : InfoValues.norm(mention.targetName());
            var score = 2 * (int) known.stream().filter(clues::contains).count()
                    + (name != null && !name.isEmpty() && name.equals(item.name()) ? 1 : 0);
            if (score > bestScore) {
                best = mention;
                bestScore = score;
            }
        }
        return best == null ? Map.of() : Map.of(best.mentionNo(), itemId);
    }

    private static List<String> clueTexts(String json) {
        try {
            List<Map<String, String>> raw = JSON.readValue(json, new TypeReference<>() {
            });
            return raw.stream().map(c -> c.get("text")).filter(t -> t != null && !t.isBlank())
                    .map(InfoValues::norm).toList();
        } catch (Exception e) {
            return List.of();
        }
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

    /**
     * 같은 칸의 같은 값은 한 번만 넣는다. 검색 근거 값에는 그 항목이 인용한 근거를 붙인다.
     * 사용자 결정이 있는 칸은 모아 두었다가 {@link #flush()}에서 칸 전체의 변경 제안으로 넣는다.
     * 값의 입력 지문은 항목 값이면 그 항목의 지문(사용자 단서·보완 사진 포함), 자료 값이면 자료 지문이다.
     */
    private final class Values {
        private record Pending(UUID itemId, String field, String key, String value, String norm, String basis,
                               List<ClaudeGateway.EvidenceItem> cited, boolean locationBased) {
        }

        private final JobQueue.Job job;
        private final Timestamp now;
        private final AnalysisInput.Prepared prepared;
        private final List<ValueRow> rows;
        private final Set<String> decidedSlots;
        private final Map<String, Set<String>> currentInDecided = new HashMap<>();
        private final Set<String> sameBasis = new HashSet<>();
        private final Map<String, List<Pending>> proposals = new java.util.LinkedHashMap<>();
        private final Set<String> seen = new HashSet<>();
        /** 이번 결과로 다시 본 범위(항목 ID, 자료 전체는 null) */
        private final Set<UUID> scopes = new HashSet<>();

        Values(JobQueue.Job job, Timestamp now, AnalysisInput.Prepared prepared, List<ValueRow> rows,
               Set<String> decidedSlots) {
            this.job = job;
            this.now = now;
            this.prepared = prepared;
            this.rows = rows;
            this.decidedSlots = decidedSlots;
            for (var r : rows) {
                if (!decidedSlots.contains(r.slot())) continue;
                if (r.state().equals("current")) {
                    currentInDecided.computeIfAbsent(r.slot(), k -> new HashSet<>()).add(r.valueNorm());
                }
                if (r.inputFingerprint() != null) sameBasis.add(r.slot() + "|" + r.inputFingerprint() + "|" + r.basis());
            }
        }

        void scope(UUID itemId) {
            scopes.add(itemId);
        }

        void add(UUID itemId, String field, String key, String value, String basis) {
            add(itemId, field, key, value, basis, List.of());
        }

        void add(UUID itemId, String field, String key, String value, String basis,
                 List<ClaudeGateway.EvidenceItem> cited) {
            add(itemId, field, key, value, basis, cited, false);
        }

        /** `byLocation`: 모델이 촬영 위치로 냈다고 한 값. 위치가 입력에 들어갔을 때만 ‘위치 근거’로 남긴다. */
        void add(UUID itemId, String field, String key, String value, String basis,
                 List<ClaudeGateway.EvidenceItem> cited, boolean byLocation) {
            if (value == null || value.isBlank()) return;
            var norm = InfoValues.norm(value);
            var slot = slot(itemId, field, key);
            if (!seen.add(slot + "|" + norm)) return;
            var pending = new Pending(itemId, field, key, value, norm, basis, cited, byLocation && prepared.usedLocation());
            if (decidedSlots.contains(slot)) proposals.computeIfAbsent(slot, k -> new ArrayList<>()).add(pending);
            else insert(pending, "current");
        }

        /**
         * 사용자 결정이 있는 칸: 새 결과(칸의 값 전체)가 지금 값과 같으면 넣지 않는다. 같은 입력 지문·근거 종류의 값이
         * 그 칸에 이미 있었어도 넣지 않는다. 아니면 이전 제안을 대신해 새 결과 전체를 제안으로 넣는다(적용하면 칸을 바꾼다).
         * 다시 본 범위에서 이번에 다시 내지 않은 이전 제안은 입력 지문이 다르면(새 근거로 다시 봤으면) 거둔다.
         * 지문이 같으면(‘다시 시도’) 그대로 둔다.
         */
        void flush() {
            var renewed = new HashSet<String>();
            proposals.forEach((slot, values) -> {
                var norms = values.stream().map(Pending::norm).collect(Collectors.toSet());
                if (norms.equals(currentInDecided.getOrDefault(slot, Set.of()))) return;
                var fingerprint = prepared.fingerprintOf(values.get(0).itemId());
                if (values.stream().anyMatch(v -> sameBasis.contains(slot + "|" + fingerprint + "|" + v.basis()))) {
                    return;
                }
                renewed.add(slot);
                var first = values.get(0);
                db.sql("""
                                update info_values set state = 'superseded'
                                where material_id = :material and item_id is not distinct from :item
                                  and field = :field and key = :key and state = 'proposed'
                                """)
                        .param("material", job.materialId()).param("item", first.itemId())
                        .param("field", first.field()).param("key", first.key()).update();
                values.forEach(v -> insert(v, "proposed"));
            });
            var stale = rows.stream()
                    .filter(r -> r.state().equals("proposed") && scopes.contains(r.itemId()) && !renewed.contains(r.slot())
                            && !prepared.fingerprintOf(r.itemId()).equals(r.inputFingerprint()))
                    .map(ValueRow::id).toList();
            if (!stale.isEmpty()) {
                db.sql("update info_values set state = 'superseded' where id in (:ids) and state = 'proposed'")
                        .param("ids", stale).update();
            }
        }

        private void insert(Pending v, String state) {
            var classValue = v.field().equals("classification")
                    ? classValues.resolve(job.accountId(), v.key(), v.value()) : null;
            db.sql("""
                            insert into info_values (id, account_id, material_id, item_id, field, key, value_text,
                                                     value_norm, class_value_id, basis, state, job_id, created_at,
                                                     evidence, input_fingerprint, location_based)
                            values (:id, :account, :material, :item, :field, :key, :value, :norm, :class, :basis,
                                    :state, :job, :now, cast(:evidence as jsonb), :fingerprint, :location)
                            on conflict do nothing
                            """)
                    .param("id", UUID.randomUUID()).param("account", job.accountId())
                    .param("material", job.materialId()).param("item", v.itemId()).param("field", v.field())
                    .param("key", v.key()).param("value", v.value().trim()).param("norm", v.norm())
                    .param("class", classValue).param("basis", v.basis()).param("state", state)
                    .param("job", job.id()).param("now", now)
                    .param("evidence", json(v.basis().equals("searched") ? v.cited() : List.of()))
                    .param("fingerprint", prepared.fingerprintOf(v.itemId())).param("location", v.locationBased())
                    .update();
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
