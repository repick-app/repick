package com.nebulaesthetic.repick.linking;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 사용자의 연결 결정: 후보 중 연결·해당 없음·나중에 확인, 연결 유지·해제·다른 대상에 연결.
 * 결정은 그 항목의 연결 행만 바꾸고(대표 정보는 연결에서 계산되므로 함께 바뀐다), 항목 행을 잠근 한 트랜잭션에서 처리한다.
 * 해제·해당 없음은 결정 당시 항목의 입력 지문을 남겨 같은 근거로 다시 붙이거나 제안하지 않는다.
 * 응답(link_response)과 처리 결과(link_result: applied·failed, 거절이면 그 오류 코드)는 activity_events에 따로 남긴다.
 */
@Service
class LinkDecisions {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Set<String> DECISIONS = Set.of("link", "none", "defer", "keep", "unlink");

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final LinkReview review;
    private final ApplicationEventPublisher events;

    LinkDecisions(JdbcClient db, TransactionTemplate tx, Clock clock, LinkReview review,
                  ApplicationEventPublisher events) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.review = review;
        this.events = events;
    }

    /**
     * decision: link(targetId로 연결·재연결) / none(후보 모두 해당 없음) / defer(나중에 확인) / keep(연결 유지) / unlink(해제).
     * confirmed: 구분 단위가 서로 다른 대상을 골랐을 때 차이를 보고 한 번 더 확인했다.
     */
    record Decision(String decision, UUID targetId, Boolean confirmed) {
    }

    private record ItemRow(UUID id, UUID materialId, String fingerprint) {
    }

    void decide(CurrentAccount account, UUID itemId, Decision d) {
        if (d == null || !DECISIONS.contains(d.decision()) || (d.decision().equals("link") && d.targetId() == null)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "link_invalid");
        }
        item(account, itemId);
        var payload = new LinkedHashMap<String, Object>();
        payload.put("decision", d.decision());
        payload.put("itemId", itemId);
        if (d.targetId() != null) payload.put("targetId", d.targetId());
        // 응답은 처리 결과와 따로, 처리가 되돌려져도 남도록 트랜잭션 밖에서 먼저 기록한다.
        record(account.id(), "link_response", itemId, payload);
        try {
            tx.executeWithoutResult(status -> apply(account, itemId, d));
        } catch (RuntimeException e) {
            // 거절(한 번 더 확인 필요 link_conflict, 처리할 것 없음 link_not_found 등)은 그 이유를, 나머지는 실패로 남긴다.
            payload.put("result", e instanceof ApiException api ? api.code : "failed");
            record(account.id(), "link_result", itemId, payload);
            throw e;
        }
        payload.put("result", "applied");
        record(account.id(), "link_result", itemId, payload);
    }

    private ItemRow item(CurrentAccount account, UUID itemId) {
        return db.sql("""
                        select id, material_id, input_fingerprint as fingerprint
                        from items where account_id = :account and id = :id
                        """)
                .param("account", account.id()).param("id", itemId).query(ItemRow.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "item_not_found"));
    }

    private void apply(CurrentAccount account, UUID itemId, Decision d) {
        // 항목 행을 잠가 연결 단계(LinkMaterial.write)·다른 결정과 겹치지 않게 한다.
        db.sql("select id from items where id = :id for update").param("id", itemId).query(UUID.class).single();
        var item = item(account, itemId);
        var now = Timestamp.from(clock.instant());
        // decision은 decide()가 DECISIONS로 이미 검사했다.
        switch (d.decision()) {
            case "link" -> link(account, item, d, now);
            case "none" -> {
                if (count(item, "candidate") == 0) throw new ApiException(HttpStatus.NOT_FOUND, "link_not_found");
                endCandidates(item, now);
                settle(item, "no_match");
            }
            case "defer" -> db.sql("""
                            update items set deferred_fingerprint = input_fingerprint
                            where id = :id
                            """)
                    .param("id", item.id()).update();
            case "keep" -> {
                var waiting = db.sql("""
                                select count(*) from item_links where item_id = :item and status = 'linked'
                                  and needs_confirmation
                                """)
                        .param("item", item.id()).query(Long.class).single();
                if (waiting == 0) throw new ApiException(HttpStatus.NOT_FOUND, "link_not_found");
                confirm(item);
            }
            case "unlink" -> {
                if (count(item, "linked") == 0) throw new ApiException(HttpStatus.NOT_FOUND, "link_not_found");
                endLinked(account, item, now);
                settle(item, "no_match");
            }
        }
    }

    /** 연결을 유지한다: 확인 필요를 풀고 지금 근거로 확인한 연결이 된다(같은 근거로 다시 묻지 않음). */
    private void confirm(ItemRow item) {
        db.sql("""
                        update item_links set needs_confirmation = false, input_fingerprint = :fingerprint
                        where item_id = :item and status = 'linked'
                        """)
                .param("fingerprint", item.fingerprint()).param("item", item.id()).update();
        settle(item, null);
    }

    private long count(ItemRow item, String status) {
        return db.sql("select count(*) from item_links where item_id = :item and status = :status")
                .param("item", item.id()).param("status", status).query(Long.class).single();
    }

    private void link(CurrentAccount account, ItemRow item, Decision d, Timestamp now) {
        if (!review.owned(account, d.targetId())) throw new ApiException(HttpStatus.NOT_FOUND, "target_not_found");
        // 지금 연결된 대상을 다시 고르면 연결을 유지한 것이다(해제·새 연결 기록을 남기지 않는다).
        var current = db.sql("select target_id from item_links where item_id = :item and status = 'linked'")
                .param("item", item.id()).query(UUID.class).optional();
        if (current.isPresent() && current.get().equals(d.targetId())) {
            confirm(item);
            return;
        }
        if (!Boolean.TRUE.equals(d.confirmed()) && review.conflicts(item.id(), d.targetId())) {
            throw new ApiException(HttpStatus.CONFLICT, "link_conflict");
        }
        endLinked(account, item, now);
        db.sql("delete from item_links where item_id = :item and status = 'candidate' and target_id = :target")
                .param("item", item.id()).param("target", d.targetId()).update();
        endCandidates(item, now);
        db.sql("""
                        insert into item_links (id, account_id, item_id, target_id, status, origin, input_fingerprint,
                                                created_at)
                        values (:id, :account, :item, :target, 'linked', 'user', :fingerprint, :now)
                        """)
                .param("id", UUID.randomUUID()).param("account", account.id()).param("item", item.id())
                .param("target", d.targetId()).param("fingerprint", item.fingerprint()).param("now", now).update();
        settle(item, null);
    }

    /**
     * 현재 연결을 해제한다. 결정 당시 지문을 남겨 같은 근거로 다시 붙이지 않는다.
     * 빠진 대상의 공유에서 그 자료를 같은 트랜잭션에서 영구 제외한다(LinkEvents.Ended).
     */
    private void endLinked(CurrentAccount account, ItemRow item, Timestamp now) {
        var ended = db.sql("""
                        update item_links set status = 'unlinked', needs_confirmation = false, ended_at = :now,
                                              input_fingerprint = :fingerprint
                        where item_id = :item and status = 'linked'
                        returning target_id
                        """)
                .param("now", now).param("fingerprint", item.fingerprint())
                .param("item", item.id()).query(UUID.class).list();
        ended.forEach(t -> events.publishEvent(new LinkEvents.Ended(account.id(), item.materialId(), t)));
    }

    /** 남은 후보를 해당 없음으로 끝낸다. */
    private void endCandidates(ItemRow item, Timestamp now) {
        db.sql("""
                        update item_links set status = 'rejected', ended_at = :now, input_fingerprint = :fingerprint
                        where item_id = :item and status = 'candidate'
                        """)
                .param("now", now).param("fingerprint", item.fingerprint()).param("item", item.id()).update();
    }

    /** 연결 판단 결과를 정하고 ‘나중에 확인’을 푼다(결정했으니 미룬 할 일이 아니다). */
    private void settle(ItemRow item, String outcome) {
        db.sql("update items set link_outcome = :outcome, deferred_fingerprint = null where id = :id")
                .param("outcome", outcome).param("id", item.id()).update();
    }

    private void record(UUID accountId, String type, UUID itemId, Map<String, Object> payload) {
        try {
            db.sql("""
                            insert into activity_events (account_id, event_type, subject_id, payload, occurred_at)
                            values (:account, :type, :subject, cast(:payload as jsonb), :now)
                            """)
                    .param("account", accountId).param("type", type).param("subject", itemId.toString())
                    .param("payload", JSON.writeValueAsString(payload))
                    .param("now", Timestamp.from(clock.instant())).update();
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
