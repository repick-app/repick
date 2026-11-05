package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 자료 삭제의 보완 단서 영향(#59). 보완 참조는 외래키(on delete set null)로 풀리므로 지울 것은 없고, 미리보기 줄만 낸다.
 * supplement_clue: 지우는 보완 사진이 남는 자료의 항목 단서에서 빠진다(id = 원래 자료, name = 항목 이름).
 * supplement_photo: 지우는 자료의 항목을 보완한 사진은 별도 자료로 남는다(id = 보완 사진, name = 그 사진의 제목).
 */
@Component
class SupplementDeletion implements MaterialDeletionHook {

    private final JdbcClient db;

    SupplementDeletion(JdbcClient db) {
        this.db = db;
    }

    private record Row(String kind, UUID id, String name) {
    }

    @Override
    public List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        var rows = db.sql("""
                        select 'supplement_clue' as kind, i.material_id as id,
                               (select value_text from info_values where item_id = i.id and field = 'target_name'
                                  and state = 'current' limit 1) as name
                        from materials s join items i on i.id = s.supplement_for_item_id
                        where s.account_id = :account and s.id in (:ids) and i.material_id not in (:ids)
                        union all
                        select 'supplement_photo', s.id,
                               (select value_text from info_values where material_id = s.id and item_id is null
                                  and field = 'descriptive_title' and state = 'current' limit 1)
                        from materials s join items i on i.id = s.supplement_for_item_id
                        where s.account_id = :account and i.material_id in (:ids) and s.id not in (:ids)
                        """)
                .param("account", account.id()).param("ids", materialIds).query(Row.class).list();
        var impacts = new ArrayList<Impact>();
        for (var r : rows) impacts.add(new Impact(r.kind(), r.id(), r.name(), List.of()));
        return impacts;
    }
}
