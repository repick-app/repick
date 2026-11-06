package com.nebulaesthetic.repick.organize;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.UUID;

/**
 * 홈 ‘확인할 내용’: 자료별로 묶은 항목별 할 일. confirm(확인 필요)과 problem(처리 문제)을 나누고,
 * 배지는 미루지 않은 확인 필요가 있는 자료 수만 센다.
 */
@Service
class Review {

    /** 연결·지도(대상) 할 일 */
    private static final List<String> LINK_KINDS = List.of("link_candidates", "link_held", "link_needs_confirmation",
            "map_conflict");

    /** 정리 결과에서 나온 할 일(값 제안 — 제안·충돌 값 모두 value_proposal —, 묶음 제안 실패) */
    private static final List<String> ORGANIZATION_KINDS = List.of("value_proposal", "suggestion_apply_failed");

    private final JdbcClient db;
    private final MaterialService materials;
    private final Evaluation evaluation;

    Review(JdbcClient db, MaterialService materials, Evaluation evaluation) {
        this.db = db;
        this.materials = materials;
        this.evaluation = evaluation;
    }

    /** 평가 조건이 보이지 않게 하는 할 일. 처리 문제(processing_failed)는 늘 보인다. */
    private List<String> hiddenKinds() {
        var hidden = new ArrayList<String>(List.of("")); // 빈 목록은 SQL `in ()`이 되지 않게 자리만 둔다
        if (!evaluation.showsLinks()) hidden.addAll(LINK_KINDS);
        if (!evaluation.showsOrganization()) hidden.addAll(ORGANIZATION_KINDS);
        return hidden;
    }

    /**
     * itemId·itemName은 항목 범위 할 일에만 있다. count는 그 범위의 같은 종류 할 일 수다.
     * deferred: 그 항목을 ‘나중에 확인’했고 그 뒤 새 근거가 없다(배지에서 빠진다).
     * targetId: 위치 정보 충돌(map_conflict)의 대상(대상 상세의 위치 카드에서 정한다).
     */
    record Task(String category, String kind, UUID itemId, String itemName, long count, boolean deferred,
                UUID targetId) {
    }

    /** shareHidden: 연결 확인이 필요해 활성 공유에서 공개 보류 중인 자료(‘공유에서 숨김 중’) */
    record Entry(MaterialService.Summary material, List<Task> tasks, boolean shareHidden) {
    }

    /** suggestionProblems: 묶음 제안 만들기·추가 실패(처리 문제). 자료 하나에 묶이지 않아 따로 센다. */
    record Result(long badge, List<Entry> materials, long suggestionProblems) {
    }

    private record Row(UUID materialId, String category, String kind, UUID itemId, String itemName, long count,
                       boolean deferred, UUID targetId) {
    }

    Result list(CurrentAccount account) {
        var hiddenKinds = hiddenKinds();
        var rows = db.sql("""
                        select r.material_id, r.category, r.kind, r.item_id, n.value_text as item_name,
                               count(*) as count, r.deferred, mi.target_id
                        from review_items r
                        left join map_infos mi on r.kind = 'map_conflict' and mi.id::text = r.ref_id
                        left join items i on i.id = r.item_id
                        left join info_values n on n.item_id = r.item_id and n.field = 'target_name'
                             and n.state = 'current'
                        where r.account_id = :account and r.material_id is not null and r.kind not in (:hidden)
                        group by r.material_id, r.category, r.kind, r.item_id, n.value_text, i.mention_no, r.deferred,
                                 mi.target_id
                        order by r.category, i.mention_no nulls first
                        """)
                .param("account", account.id()).param("hidden", hiddenKinds).query(Row.class).list();
        var badge = db.sql("""
                        select count(distinct material_id) from review_items
                        where account_id = :account and category = 'confirm' and not deferred and kind not in (:hidden)
                        """)
                .param("account", account.id()).param("hidden", hiddenKinds).query(Long.class).single();
        var suggestionProblems = db.sql("""
                        select count(*) from review_items
                        where account_id = :account and kind = 'suggestion_apply_failed' and kind not in (:hidden)
                        """)
                .param("account", account.id()).param("hidden", hiddenKinds).query(Long.class).single();
        var tasks = new LinkedHashMap<UUID, List<Task>>();
        for (var r : rows) {
            tasks.computeIfAbsent(r.materialId(), k -> new ArrayList<>())
                    .add(new Task(r.category(), r.kind(), r.itemId(), r.itemName(), r.count(), r.deferred(),
                            r.targetId()));
        }
        var hidden = new HashSet<>(db.sql("""
                        select distinct unnest(held_material_ids) from share_pages
                        where account_id = :account and status = 'active'
                        """)
                .param("account", account.id()).query(UUID.class).list());
        // 카드 요약은 보관함 목록과 같은 모양·순서(최근 저장순)다.
        var entries = materials.summaries(account, tasks.keySet()).stream()
                .map(m -> new Entry(m, tasks.get(m.id()), hidden.contains(m.id()))).toList();
        return new Result(badge, entries, suggestionProblems);
    }
}
