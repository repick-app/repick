package com.nebulaesthetic.repick.map;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.UUID;

/**
 * 자료 삭제: 그 자료에서 나온 자동 지도 정보(지금 위치·충돌)를 거둔다. 근거가 사라진 위치를 남기지 않는다. 사용자 값은 그대로다.
 * shortcut: 남은 자료에 같은 근거가 있어도 다음 정리 때까지 지금 위치가 비어 있다, 문제되면 삭제 뒤 남은 자료로 다시 정한다.
 */
@Component
class MapDeletion implements MaterialDeletionHook {

    private final JdbcClient db;

    MapDeletion(JdbcClient db) {
        this.db = db;
    }

    @Override
    public void beforeDelete(CurrentAccount account, Set<UUID> materialIds) {
        db.sql("""
                        update map_infos set state = 'superseded'
                        where account_id = :account and origin = 'auto' and state in ('current', 'conflict')
                          and source_material_id in (:ids)
                        """)
                .param("account", account.id()).param("ids", materialIds).update();
    }
}
