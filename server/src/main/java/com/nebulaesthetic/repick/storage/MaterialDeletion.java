package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.Collection;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * 자료 삭제. 휴지통·되돌리기는 없다. 한 트랜잭션에서 대기 작업을 취소하고 자료를 지운다(항목·정보값·연결·후보는 외래키로 함께).
 * 대상의 대표 정보는 연결된 항목에서 계산하므로 따로 다시 계산하지 않아도 바뀐다. 마지막 자료를 잃은 대상은 남는다.
 * 원본 파일은 커밋 뒤에 지운다.
 */
@Service
public class MaterialDeletion {

    private static final Logger log = LoggerFactory.getLogger(MaterialDeletion.class);
    /** 보관함 목록 한 번 분량(MaterialService.list의 200개)과 같다. */
    static final int MAX_IDS = 200;

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final OriginalStore originals;
    private final Clock clock;
    private final ObjectProvider<MaterialDeletionHook> hooks;

    MaterialDeletion(JdbcClient db, TransactionTemplate tx, OriginalStore originals, Clock clock,
                     ObjectProvider<MaterialDeletionHook> hooks) {
        this.db = db;
        this.tx = tx;
        this.originals = originals;
        this.clock = clock;
        this.hooks = hooks;
    }

    /** count: 이 계정에서 찾은 자료 수(다른 계정·이미 지운 자료는 세지 않는다) */
    public record Preview(int count, List<MaterialDeletionHook.Impact> impacts) {
    }

    private record Keys(UUID id, String originalKey, String thumbnailKey, String linkImageKey) {
    }

    public Preview preview(CurrentAccount account, Collection<UUID> ids) {
        var found = owned(account, ids);
        var impacts = new ArrayList<MaterialDeletionHook.Impact>();
        if (!found.isEmpty()) hooks.orderedStream().forEach(h -> impacts.addAll(h.impacts(account, found)));
        return new Preview(found.size(), impacts);
    }

    /** 이미 없거나 다른 계정의 자료는 건너뛴다(응답을 못 받고 다시 보내도 성공한다). 실패하면 아무것도 지우지 않는다. */
    public void delete(CurrentAccount account, Collection<UUID> ids) {
        var request = validate(ids);
        var deleted = tx.execute(status -> {
            var now = Timestamp.from(clock.instant());
            // 정리 결과 적용(작업 → 자료 순으로 잠금)과 같은 순서로 작업을 먼저 취소한다. 실행 중이던 작업은 임대를 잃어
            // 결과를 적용하지 못한다. 그 뒤 새로 등록된 작업은 자료가 없어 실행될 때 스스로 취소된다.
            // 겹치는 여러 건 삭제끼리 교착하지 않게 작업도 ID 순서로 잠근다.
            db.sql("""
                            update jobs set status = 'cancelled', finished_at = :now, lease_owner = null,
                                            lease_expires_at = null
                            where id in (select id from jobs
                                         where account_id = :account and material_id in (:ids)
                                           and status in ('queued', 'retry_wait', 'running', 'waiting_budget')
                                         order by id for update)
                            """)
                    .param("now", now).param("account", account.id()).param("ids", request).update();
            var rows = db.sql("""
                            select id, original_key, thumbnail_key, link_image_key from materials
                            where account_id = :account and id in (:ids) order by id for update
                            """)
                    .param("account", account.id()).param("ids", request).query(Keys.class).list();
            if (rows.isEmpty()) return rows;
            var found = Set.copyOf(rows.stream().map(Keys::id).toList());
            hooks.orderedStream().forEach(h -> h.beforeDelete(account, found));
            db.sql("delete from materials where id in (:ids)").param("ids", found).update();
            db.sql("""
                            insert into activity_events (account_id, event_type, subject_id, payload, occurred_at)
                            values (:account, 'material_delete', null, jsonb_build_object('count', :count), :now)
                            """)
                    .param("account", account.id()).param("count", found.size()).param("now", now).update();
            return rows;
        });
        // 커밋 뒤에 원본을 지운다. 실패해도 자료는 이미 지워졌으니 남은 파일만 기록한다.
        // shortcut: 남은 파일을 다시 지우는 정리 작업은 없다. 쌓이면 키가 materials에 없는 파일을 지우는 작업을 둔다.
        deleted.stream().flatMap(k -> Stream.of(k.originalKey(), k.thumbnailKey(), k.linkImageKey()))
                .filter(Objects::nonNull).forEach(key -> {
                    try {
                        originals.delete(key);
                    } catch (RuntimeException e) {
                        log.warn("original not deleted after material delete: key={}", key, e);
                    }
                });
    }

    private Set<UUID> owned(CurrentAccount account, Collection<UUID> ids) {
        return Set.copyOf(db.sql("select id from materials where account_id = :account and id in (:ids)")
                .param("account", account.id()).param("ids", validate(ids)).query(UUID.class).list());
    }

    private static Set<UUID> validate(Collection<UUID> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > MAX_IDS || ids.stream().anyMatch(Objects::isNull)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        }
        return new LinkedHashSet<>(ids);
    }
}
