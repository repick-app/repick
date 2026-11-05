package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/** 자료 삭제 미리보기의 포함 묶음. 삭제 자체는 외래키(on delete cascade)로 모든 묶음에서 빠지므로 할 일이 없다. */
@Component
class BundleDeletionImpacts implements MaterialDeletionHook {

    private final BundleService bundles;

    BundleDeletionImpacts(BundleService bundles) {
        this.bundles = bundles;
    }

    @Override
    public List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        return bundles.of(account, materialIds).bundles().stream()
                .map(b -> new Impact("bundle", b.id(), b.name(), List.of())).toList();
    }
}
