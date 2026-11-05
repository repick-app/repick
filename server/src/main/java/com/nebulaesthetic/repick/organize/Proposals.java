package com.nebulaesthetic.repick.organize;

import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 변경 제안 처리(‘지금 값 유지 / 제안 적용’). 범위(자료 전체 / 항목 하나)의 남은 제안을 한 번에 처리한다.
 * 유지하면 제안을 dismissed로 남겨 같은 근거로 다시 묻지 않는다. 적용하면 제안이 현재값이 된다.
 * 사용자의 응답(수락)과 적용 결과(완료·실패)는 activity_events에 따로 남긴다.
 */
@Service
class Proposals {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final List<String> SINGLE = List.of(
            "descriptive_title", "summary", "page_kind", "source_title", "source_author", "source_url",
            "target_name", "identity_unit", "target_type");

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;

    Proposals(JdbcClient db, TransactionTemplate tx, Clock clock) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
    }

    record Decision(UUID itemId, String decision) {
    }

    private record Pending(UUID id, UUID itemId, String field, String key, String valueNorm) {
    }

    void decide(CurrentAccount account, UUID materialId, Decision decision) {
        if (decision == null || !List.of("keep", "apply").contains(decision.decision())) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "proposal_invalid");
        }
        var payload = new LinkedHashMap<String, Object>();
        payload.put("decision", decision.decision());
        payload.put("itemId", decision.itemId());
        var owned = db.sql("select count(*) from materials where account_id = :account and id = :id")
                .param("account", account.id()).param("id", materialId).query(Long.class).single() > 0;
        if (!owned) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
        // 수락(응답)은 적용 결과와 따로, 적용이 되돌려져도 남도록 트랜잭션 밖에서 먼저 기록한다.
        record(account.id(), "proposal_response", materialId, payload);
        try {
            tx.executeWithoutResult(status -> {
                var found = db.sql("select id from materials where account_id = :account and id = :id for update")
                        .param("account", account.id()).param("id", materialId).query(UUID.class).optional();
                if (found.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
                var pending = db.sql("""
                                select id, item_id, field, key, value_norm from info_values
                                where material_id = :material and item_id is not distinct from :item
                                  and state in ('proposed', 'conflict')
                                order by created_at desc, id
                                """)
                        .param("material", materialId).param("item", decision.itemId()).query(Pending.class).list();
                if (pending.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "proposal_not_found");
                var now = Timestamp.from(clock.instant());
                if (decision.decision().equals("keep")) {
                    db.sql("update info_values set state = 'dismissed', decided_at = :now where id in (:ids)")
                            .param("now", now).param("ids", pending.stream().map(Pending::id).toList()).update();
                    return;
                }
                // 최신 제안부터 적용한다. 단일값 칸에 제안이 여럿이면 최신 것만 현재값이 된다.
                var taken = new HashSet<String>();
                for (var p : pending) {
                    var single = SINGLE.contains(p.field());
                    var slot = p.itemId() + "|" + p.field() + "|" + p.key() + (single ? "" : "|" + p.valueNorm());
                    if (!taken.add(slot)) {
                        db.sql("update info_values set state = 'superseded', decided_at = :now where id = :id")
                                .param("now", now).param("id", p.id()).update();
                        continue;
                    }
                    db.sql("""
                                    update info_values c set state = 'superseded', decided_at = :now
                                    from info_values p
                                    where p.id = :id and c.material_id = p.material_id
                                      and c.item_id is not distinct from p.item_id
                                      and c.field = p.field and c.key = p.key and c.state = 'current'
                                      and (:single or c.value_norm = p.value_norm)
                                    """)
                            .param("now", now).param("id", p.id()).param("single", single).update();
                    db.sql("update info_values set state = 'current', decided_at = :now where id = :id")
                            .param("now", now).param("id", p.id()).update();
                }
            });
        } catch (RuntimeException e) {
            record(account.id(), "proposal_apply_failed", materialId, payload);
            throw e;
        }
        record(account.id(), "proposal_applied", materialId, payload);
    }

    private void record(UUID accountId, String type, UUID materialId, Map<String, Object> payload) {
        try {
            db.sql("""
                            insert into activity_events (account_id, event_type, subject_id, payload, occurred_at)
                            values (:account, :type, :subject, cast(:payload as jsonb), :now)
                            """)
                    .param("account", accountId).param("type", type).param("subject", materialId.toString())
                    .param("payload", JSON.writeValueAsString(payload))
                    .param("now", Timestamp.from(clock.instant())).update();
        } catch (com.fasterxml.jackson.core.JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
