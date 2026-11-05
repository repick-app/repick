package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 자료 삭제 미리보기의 포함 묶음. 삭제 자체는 외래키(on delete cascade)로 모든 묶음에서 빠진다.
 * 지우는 자료가 근거인 미응답 제안은 지운다(다음 계산 때 남은 자료로 다시 만든다). 응답한 기록은 남긴다.
 * 검토 중(accepted) 질문도 응답 기록이라 남긴다. 근거가 모두 지워졌으면 만들기는 400이고 ‘아니에요’로 정리한다.
 */
@Component
class BundleDeletionImpacts implements MaterialDeletionHook {

    private final BundleService bundles;
    private final JdbcClient db;

    BundleDeletionImpacts(BundleService bundles, JdbcClient db) {
        this.bundles = bundles;
        this.db = db;
    }

    @Override
    public void beforeDelete(CurrentAccount account, Set<UUID> materialIds) {
        db.sql("""
                        delete from suggestions where account_id = :account and status in ('shown', 'deferred')
                          and material_ids && :ids
                        """)
                .param("account", account.id()).param("ids", materialIds.toArray(UUID[]::new)).update();
    }

    @Override
    public List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        return bundles.of(account, materialIds).bundles().stream()
                .map(b -> new Impact("bundle", b.id(), b.name(), List.of())).toList();
    }
}
