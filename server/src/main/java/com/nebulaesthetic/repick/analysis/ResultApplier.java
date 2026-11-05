package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.HashSet;
import java.util.LinkedHashSet;
import java.util.Set;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.UUID;

import static com.nebulaesthetic.repick.analysis.OrganizeOutput.nonNull;

/**
 * 분석 결과를 적용한다. 작업 행을 잠근 트랜잭션에서 상태가 아직 running이고 임대 소유자가 자신일 때만 커밋한다.
 * 자료 전체 값은 이전 AI 값을 superseded로 남기고 사용자 값(basis = user)은 그대로 둔다.
 * 항목은 지우고 새로 만들어, 항목에 딸린 값은 사용자 값까지 함께 지워진다(아직 사용자 수정이 없다 — #56에서 항목을 이어 붙인다).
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

    Outcome apply(JobQueue.Job job, String owner, OrganizeOutput out) {
        return apply(job, owner, out, Map.of());
    }

    /** `searched`는 분석 B를 거친 항목(mention 번호)별 검색 결과 구분과 인용 근거다. */
    Outcome apply(JobQueue.Job job, String owner, OrganizeOutput out, Map<Integer, SearchSupplement.Searched> searched) {
        return tx.execute(status -> {
            var lock = db.sql("select status, lease_owner from jobs where id = :id for update")
                    .param("id", job.id()).query(Lock.class).single();
            if (!"running".equals(lock.status()) || !owner.equals(lock.leaseOwner())) return Outcome.LOST_LEASE;
            var now = Timestamp.from(clock.instant());
            var alive = db.sql("""
                            select count(*) from materials m join accounts a on a.id = m.account_id
                            where m.id = :material and a.status = 'active'
                            """)
                    .param("material", job.materialId()).query(Long.class).single() > 0;
            if (!alive) {
                finish(job, "cancelled", now);
                return Outcome.MATERIAL_GONE;
            }
            // shortcut: 재분석 때 항목을 원본 위치 단서로 이어 붙이지 않고 새로 만든다. 항목 ID 유지는 #56에서 한다.
            db.sql("delete from items where material_id = :material").param("material", job.materialId()).update();
            db.sql("""
                            update info_values set state = 'superseded'
                            where material_id = :material and state = 'current' and basis <> 'user'
                            """)
                    .param("material", job.materialId()).update();
            var values = new Values(job, now);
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
                var itemId = UUID.randomUUID();
                var clues = nonNull(mention.legibleClues());
                var search = searched.get(mention.mentionNo());
                var cited = search == null ? List.<ClaudeGateway.EvidenceItem>of() : search.cited();
                var before = search == null ? null : search.before();
                db.sql("""
                                insert into items (id, account_id, material_id, mention_no, clues, identification,
                                                   supplement_needed, reason, search_outcome, created_at)
                                values (:id, :account, :material, :no, cast(:clues as jsonb), :identification,
                                        :supplement, :reason, :search, :now)
                                """)
                        .param("id", itemId).param("account", job.accountId()).param("material", job.materialId())
                        .param("no", mention.mentionNo()).param("clues", json(clues.stream()
                                .map(c -> Map.of("text", c.text(), "location", c.location(), "basis", "original"))
                                .toList()))
                        .param("identification", OrganizeOutput.STATUS.get(mention.status()))
                        .param("supplement", OrganizeOutput.SUPPLEMENT.get(mention.supplementNeeded()))
                        .param("reason", mention.reason() == null ? "" : mention.reason())
                        .param("search", search == null ? null : search.outcome()).param("now", now)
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

    /** 같은 칸의 같은 값은 한 번만 넣는다. 검색 근거 값에는 그 항목이 인용한 근거를 붙인다. */
    private final class Values {
        private final JobQueue.Job job;
        private final Timestamp now;
        private final Set<String> seen = new HashSet<>();

        Values(JobQueue.Job job, Timestamp now) {
            this.job = job;
            this.now = now;
        }

        void add(UUID itemId, String field, String key, String value, String basis) {
            add(itemId, field, key, value, basis, List.of());
        }

        void add(UUID itemId, String field, String key, String value, String basis,
                 List<ClaudeGateway.EvidenceItem> cited) {
            if (value == null || value.isBlank()) return;
            var norm = value.trim().toLowerCase(Locale.ROOT);
            if (!seen.add(itemId + "|" + field + "|" + key + "|" + norm)) return;
            var classValue = field.equals("classification") ? classValues.resolve(job.accountId(), key, value) : null;
            db.sql("""
                            insert into info_values (id, account_id, material_id, item_id, field, key, value_text,
                                                     value_norm, class_value_id, basis, state, job_id, created_at,
                                                     evidence)
                            values (:id, :account, :material, :item, :field, :key, :value, :norm, :class, :basis,
                                    'current', :job, :now, cast(:evidence as jsonb))
                            on conflict do nothing
                            """)
                    .param("id", UUID.randomUUID()).param("account", job.accountId())
                    .param("material", job.materialId()).param("item", itemId).param("field", field)
                    .param("key", key).param("value", value.trim()).param("norm", norm).param("class", classValue).param("basis", basis)
                    .param("job", job.id()).param("now", now)
                    .param("evidence", json(basis.equals("searched") ? cited : List.of())).update();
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
