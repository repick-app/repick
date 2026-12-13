package com.nebulaesthetic.repick.storage;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.util.Collection;
import java.util.List;
import java.util.Objects;
import java.util.UUID;
import java.util.stream.Stream;

/**
 * 계정 자료 삭제(delete_account_data 작업). 그 계정의 자료·정리 결과·대상·묶음·제안·공유 페이지를 모두 지운다.
 * 항목·정보값·연결·후보·묶음 담기는 외래키로 함께 지워진다. 모델 호출 기록(analysis_runs)과 평가 기록(activity_events)은
 * 평가 집계에 남기되(데이터 모델 열린 질문 5), 모델 출력(정리 결과 원문)은 비운다.
 * 원본 파일은 커밋 뒤에 {@link #deleteOriginals}로 지운다.
 */
@Service
public class AccountDataDeletion {

    private static final Logger log = LoggerFactory.getLogger(AccountDataDeletion.class);
    /**
     * 계정 행이 있는 표. 참조하는 쪽부터 지운다: 자료 → 대상 순서여야 연결 행(item_links)이 대상 삭제 검사에 걸리지 않고,
     * 정보값이 먼저 지워져야 분류 값을 지울 수 있다.
     */
    private static final List<String> TABLES_IN_DELETE_ORDER =
            List.of("agent_rules", "share_pages", "suggestions", "bundles", "materials", "targets", "class_values");

    private final JdbcClient db;
    private final OriginalStore originals;

    AccountDataDeletion(JdbcClient db, OriginalStore originals) {
        this.db = db;
        this.originals = originals;
    }

    private record Keys(String originalKey, String thumbnailKey, String linkImageKey) {
    }

    /** 부르는 쪽의 트랜잭션 안에서 행을 지우고, 커밋 뒤에 지울 원본 키를 돌려준다. */
    @Transactional(propagation = Propagation.MANDATORY)
    public List<String> deleteRows(UUID accountId) {
        var keys = db.sql("select original_key, thumbnail_key, link_image_key from materials where account_id = :a")
                .param("a", accountId).query(Keys.class).list().stream()
                .flatMap(k -> Stream.of(k.originalKey(), k.thumbnailKey(), k.linkImageKey()))
                .filter(Objects::nonNull).toList();
        for (var table : TABLES_IN_DELETE_ORDER) {
            db.sql("delete from " + table + " where account_id = :a").param("a", accountId).update();
        }
        db.sql("update analysis_runs set output = null where job_id in (select id from jobs where account_id = :a)")
                .param("a", accountId).update();
        return keys;
    }

    /** 커밋 뒤에 원본을 지운다. 실패해도 자료는 이미 지워졌으니 남은 파일만 기록한다. */
    public void deleteOriginals(Collection<String> keys) {
        // shortcut: 남은 파일을 다시 지우는 정리 작업은 없다(자료 삭제와 같다).
        for (var key : keys) {
            try {
                originals.delete(key);
            } catch (RuntimeException e) {
                log.warn("original not deleted after account delete: key={}", key, e);
            }
        }
    }
}
