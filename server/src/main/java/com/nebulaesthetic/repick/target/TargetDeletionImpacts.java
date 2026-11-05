package com.nebulaesthetic.repick.target;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.map.MapInfos;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 자료 삭제 미리보기의 대상 영향: 지울 자료에서만 나온 값이 있는 대표 정보 칸, 마지막 자료가 되는 대상.
 * 삭제 자체는 외래키로 연결이 지워지고 대표 정보는 남은 연결에서 다시 계산되므로 할 일이 없다.
 */
@Component
class TargetDeletionImpacts implements MaterialDeletionHook {

    private final JdbcClient db;
    private final TargetService targets;
    private final MapInfos maps;

    TargetDeletionImpacts(JdbcClient db, TargetService targets, MapInfos maps) {
        this.db = db;
        this.targets = targets;
        this.maps = maps;
    }

    // shortcut: 영향받는 대상마다 대상 상세를 다시 읽는다(최대 200개 자료의 대상). 느려지면 값을 한 번에 읽어 나눈다.
    @Override
    public List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        var ids = db.sql("""
                        select distinct l.target_id from item_links l join items i on i.id = l.item_id
                        where l.account_id = :account and l.status = 'linked' and i.material_id in (:ids)
                        order by l.target_id
                        """)
                .param("account", account.id()).param("ids", materialIds).query(UUID.class).list();
        var impacts = new ArrayList<Impact>();
        var locations = maps.locationFrom(account, materialIds);
        for (var id : ids) {
            var t = targets.detail(account, id);
            if (t.materials().stream().allMatch(m -> materialIds.contains(m.id()))) {
                impacts.add(new Impact("last_material", id, t.name(), List.of()));
                continue;
            }
            // 지울 자료에서만 나온 값이 있는 칸은 대표 정보가 바뀐다(값이 빠지거나 충돌이 풀린다).
            // 칸 이름은 화면에 그대로 보인다: 이름·종류, 속성은 속성 이름.
            var fields = new ArrayList<Map.Entry<String, TargetService.Field>>();
            fields.add(Map.entry("이름", t.names()));
            fields.add(Map.entry("종류", t.kinds()));
            t.attributes().forEach(a -> fields.add(Map.entry(a.key(), a)));
            var lost = fields.stream()
                    .filter(e -> e.getValue().values().stream().anyMatch(v -> v.sources().stream()
                            .allMatch(s -> materialIds.contains(s.materialId()))))
                    .map(Map.Entry::getKey).distinct().collect(Collectors.toCollection(ArrayList::new));
            // 지울 자료에서 나온 자동 위치는 빠진다(MapDeletion).
            if (locations.contains(id)) lost.add("지도 정보");
            if (!lost.isEmpty()) impacts.add(new Impact("target_info", id, t.name(), lost));
        }
        // 연결은 풀렸지만 지울 자료에서 나온 위치를 쓰는 대상
        var unlinked = new LinkedHashSet<>(locations);
        ids.forEach(unlinked::remove);
        for (var id : unlinked) {
            impacts.add(new Impact("target_info", id, targets.detail(account, id).name(), List.of("지도 정보")));
        }
        return impacts;
    }
}
