package com.nebulaesthetic.repick.organize;

import com.fasterxml.jackson.core.JsonProcessingException;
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
import java.util.Set;
import java.util.UUID;

/**
 * 변경 제안 처리(‘지금 값 유지 / 제안 적용’). 범위(자료 전체 / 항목 하나)의 남은 제안을 한 번에 처리한다.
 * 유지하면 제안을 dismissed로 남겨 같은 근거로 다시 묻지 않는다. 적용하면 제안이 그 칸의 현재값이 된다.
 * 사용자의 응답(proposal_response)과 처리 결과(proposal_result: applied·kept·failed)는 activity_events에 따로 남긴다.
 */
@Service
class Proposals {

    private static final ObjectMapper JSON = new ObjectMapper();
    /** 현재값이 하나뿐인 칸 */
    private static final Set<String> SINGLE = Set.of(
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
        var owned = db.sql("select count(*) from materials where account_id = :account and id = :id")
                .param("account", account.id()).param("id", materialId).query(Long.class).single() > 0;
        if (!owned) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
        if (pending(materialId, decision.itemId()).isEmpty()) {
            throw new ApiException(HttpStatus.NOT_FOUND, "proposal_not_found");
        }
        var payload = new LinkedHashMap<String, Object>();
        payload.put("decision", decision.decision());
        payload.put("itemId", decision.itemId());
        // 응답(수락·유지)은 처리 결과와 따로, 처리가 되돌려져도 남도록 트랜잭션 밖에서 먼저 기록한다.
        record(account.id(), "proposal_response", materialId, payload);
        try {
            tx.executeWithoutResult(status -> {
                db.sql("select id from materials where id = :id for update").param("id", materialId)
                        .query(UUID.class).single();
                // 잠근 뒤 다시 읽는다. 그 사이 새 분석이 제안을 대신했으면 처리할 것이 없다.
                var pending = pending(materialId, decision.itemId());
                if (pending.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "proposal_not_found");
                var now = Timestamp.from(clock.instant());
                if (decision.decision().equals("keep")) {
                    db.sql("update info_values set state = 'dismissed', decided_at = :now where id in (:ids)")
                            .param("now", now).param("ids", pending.stream().map(Pending::id).toList()).update();
                    return;
                }
                // 제안은 칸 전체의 새 결과다. 적용하면 그 칸의 지금 값을 모두 내리고 제안을 현재값으로 올린다.
                // 한 칸에 같은 값이 겹치거나 단일값 칸에 값이 여럿이면(충돌 값과 제안이 함께 있을 때) 최신 것만 올린다.
                var slots = new HashSet<String>();
                var promoted = new HashSet<String>();
                for (var p : pending) {
                    var slot = p.itemId() + "|" + p.field() + "|" + p.key();
                    if (slots.add(slot)) {
                        db.sql("""
                                        update info_values set state = 'superseded', decided_at = :now
                                        where material_id = :material and item_id is not distinct from :item
                                          and field = :field and key = :key and state = 'current'
                                        """)
                                .param("now", now).param("material", materialId).param("item", p.itemId())
                                .param("field", p.field()).param("key", p.key()).update();
                    }
                    var keep = promoted.add(SINGLE.contains(p.field()) ? slot : slot + "|" + p.valueNorm());
                    db.sql("update info_values set state = :state, decided_at = :now where id = :id")
                            .param("state", keep ? "current" : "superseded").param("now", now).param("id", p.id())
                            .update();
                }
            });
        } catch (RuntimeException e) {
            payload.put("result", "failed");
            record(account.id(), "proposal_result", materialId, payload);
            throw e;
        }
        payload.put("result", decision.decision().equals("keep") ? "kept" : "applied");
        record(account.id(), "proposal_result", materialId, payload);
    }

    /** 범위의 남은 제안·충돌 값, 최신 것부터 */
    private List<Pending> pending(UUID materialId, UUID itemId) {
        return db.sql("""
                        select id, item_id, field, key, value_norm from info_values
                        where material_id = :material and item_id is not distinct from :item
                          and state in ('proposed', 'conflict')
                        order by created_at desc, id
                        """)
                .param("material", materialId).param("item", itemId).query(Pending.class).list();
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
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
