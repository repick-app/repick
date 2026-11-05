package com.nebulaesthetic.repick.map;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.Set;
import java.util.UUID;

/**
 * 자료 삭제: 그 자료에서 나온 자동 지도 정보(지금 위치·충돌)를 거둔다. 근거가 사라진 위치를 남기지 않는다. 사용자 값은 그대로다.
 * 지금 위치가 빠지고 다른 자료의 충돌만 남으면 그 충돌이 지금 위치가 된다(확인할 수 없는 할 일을 남기지 않는다).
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
        // 지금 위치가 빠진 대상은 견줄 값이 없어 남은 충돌이 더는 충돌이 아니다: 가장 먼저 나온 것이 지금 위치가 된다.
        db.sql("""
                        update map_infos m set state = 'current'
                        where m.id in (select distinct on (c.target_id) c.id from map_infos c
                                       where c.account_id = :account and c.state = 'conflict'
                                         and not exists (select 1 from map_infos k where k.target_id = c.target_id
                                                         and k.state = 'current')
                                       order by c.target_id, c.created_at, c.id)
                        """)
                .param("account", account.id()).update();
    }
}
