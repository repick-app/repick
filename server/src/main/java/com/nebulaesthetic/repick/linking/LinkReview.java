package com.nebulaesthetic.repick.linking;

import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 항목 연결 비교 화면의 내용. 후보마다 그 항목의 이름·구분 단위·속성을 대상에 연결된 다른 항목의 값과 견줘
 * 맞는 점·다른 점을 만든다(확률 숫자 없이). 구분 단위가 서로 다르면 충돌(conflict)이다 — 고르면 한 번 더 확인한다.
 */
@Component
class LinkReview {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;

    LinkReview(JdbcClient db) {
        this.db = db;
    }

    /** 비교한 대상 하나 */
    record Compared(UUID targetId, String name, long materialCount, List<String> matches, List<String> differences,
                    boolean conflict) {
    }

    /**
     * otherItems: 같은 자료의 다른 항목 이름(영향 범위 문구용). current: 지금 연결(없으면 null).
     * picked: 직접 찾아 고른 대상(요청했을 때만).
     */
    record Comparison(UUID itemId, UUID materialId, String name, List<String> clues, List<String> otherItems,
                      Compared current, boolean needsConfirmation, List<Compared> candidates, Compared picked,
                      boolean deferred) {
    }

    private record ItemRow(UUID id, UUID materialId, String clues, boolean deferred) {
    }

    private record LinkRow(UUID targetId, String status, boolean needsConfirmation, String detail) {
    }

    private record ValueRow(UUID itemId, String field, String key, String valueText, String valueNorm) {
    }

    private record Summary(UUID targetId, String name, long materialCount) {
    }

    Comparison compare(CurrentAccount account, UUID itemId, UUID picked) {
        var item = db.sql("""
                        select id, material_id, clues::text as clues,
                               coalesce(deferred_fingerprint = coalesce(input_fingerprint, 'before-v11'), false)
                                   as deferred
                        from items where account_id = :account and id = :id
                        """)
                .param("account", account.id()).param("id", itemId).query(ItemRow.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "item_not_found"));
        var links = db.sql("""
                        select target_id, status, needs_confirmation, detail::text as detail from item_links
                        where item_id = :item and status in ('linked', 'candidate') order by created_at, target_id
                        """)
                .param("item", itemId).query(LinkRow.class).list();
        var targetIds = new ArrayList<UUID>(links.stream().map(LinkRow::targetId).toList());
        if (picked != null) {
            var owned = db.sql("select count(*) from targets where account_id = :account and id = :id")
                    .param("account", account.id()).param("id", picked).query(Long.class).single() > 0;
            if (!owned) throw new ApiException(HttpStatus.NOT_FOUND, "target_not_found");
            targetIds.add(picked);
        }
        var own = values(List.of(itemId));
        var name = own.stream().filter(v -> v.field().equals("target_name")).map(ValueRow::valueText).findFirst()
                .orElse(null);
        Compared current = null;
        var needsConfirmation = false;
        var candidates = new ArrayList<Compared>();
        for (var l : links) {
            var compared = compared(itemId, l.targetId(), own, clues(l.detail()));
            if (l.status().equals("linked")) {
                current = compared;
                needsConfirmation = l.needsConfirmation();
            } else {
                candidates.add(compared);
            }
        }
        var others = db.sql("""
                        select coalesce(n.value_text, '') from items i
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        where i.material_id = :material and i.id <> :item order by i.mention_no
                        """)
                .param("material", item.materialId()).param("item", itemId).query(String.class).list();
        return new Comparison(itemId, item.materialId(), name, clueTexts(item.clues()), others, current,
                needsConfirmation, candidates, picked == null ? null : compared(itemId, picked, own, List.of()),
                item.deferred());
    }

    /** 그 항목과 대상의 구분 단위가 서로 다른가(고르면 한 번 더 확인한다) */
    boolean conflicts(UUID itemId, UUID targetId) {
        return compared(itemId, targetId, values(List.of(itemId)), List.of()).conflict();
    }

    /** 그 항목의 값을 대상에 연결된 다른 항목의 값과 견준다. 판단에서 온 구분 단서는 맞는 점 앞에 둔다. */
    private Compared compared(UUID itemId, UUID targetId, List<ValueRow> own, List<String> decidingClues) {
        var summary = db.sql("select target_id, name, material_count from target_summary where target_id = :id")
                .param("id", targetId).query(Summary.class).single();
        var theirs = db.sql("""
                        select v.item_id, v.field, v.key, v.value_text, v.value_norm from item_links l
                        join info_values v on v.item_id = l.item_id and v.state = 'current'
                        where l.target_id = :target and l.status = 'linked' and l.item_id <> :item
                          and v.field in ('target_name', 'identity_unit', 'attribute')
                        order by l.created_at, v.created_at
                        """)
                .param("target", targetId).param("item", itemId).query(ValueRow.class).list();
        var matches = new LinkedHashSet<>(decidingClues);
        var differences = new ArrayList<String>();
        var conflict = false;
        for (var slot : slots(own).entrySet()) {
            var mine = slot.getValue();
            var other = slots(theirs).getOrDefault(slot.getKey(), List.of());
            if (other.isEmpty()) continue;
            var same = mine.stream().filter(m -> other.stream().anyMatch(o -> same(o, m))).toList();
            if (!same.isEmpty()) {
                same.forEach(m -> matches.add(m.valueText()));
                continue;
            }
            var label = label(mine.get(0));
            differences.add(label + " · 이 항목 " + texts(mine) + ", 대상 " + texts(other));
            if (mine.get(0).field().equals("identity_unit")) conflict = true;
        }
        return new Compared(targetId, summary.name(), summary.materialCount(), List.copyOf(matches), differences,
                conflict);
    }

    private List<ValueRow> values(List<UUID> itemIds) {
        return db.sql("""
                        select item_id, field, key, value_text, value_norm from info_values
                        where item_id in (:ids) and state = 'current'
                          and field in ('target_name', 'identity_unit', 'attribute')
                        order by created_at, value_text
                        """)
                .param("ids", itemIds).query(ValueRow.class).list();
    }

    private static Map<String, List<ValueRow>> slots(List<ValueRow> rows) {
        var out = new LinkedHashMap<String, List<ValueRow>>();
        for (var r : rows) out.computeIfAbsent(r.field() + "|" + r.key(), k -> new ArrayList<>()).add(r);
        return out;
    }

    /** 띄어쓰기만 다른 값은 같은 값이다(대상 대표 정보와 같은 규칙). */
    private static boolean same(ValueRow a, ValueRow b) {
        return a.valueNorm().replaceAll("(?U)\\s+", "").equals(b.valueNorm().replaceAll("(?U)\\s+", ""));
    }

    private static String label(ValueRow r) {
        return switch (r.field()) {
            case "target_name" -> "이름";
            case "identity_unit" -> "구분";
            default -> r.key();
        };
    }

    private static String texts(List<ValueRow> rows) {
        return String.join("·", rows.stream().map(ValueRow::valueText).distinct().toList());
    }

    private static List<String> clues(String detail) {
        try {
            Map<String, Object> raw = JSON.readValue(detail, new TypeReference<>() {
            });
            @SuppressWarnings("unchecked")
            var clues = (List<String>) raw.getOrDefault("deciding_clues", List.of());
            return clues;
        } catch (Exception e) {
            return List.of();
        }
    }

    private static List<String> clueTexts(String json) {
        try {
            List<Map<String, String>> raw = JSON.readValue(json, new TypeReference<>() {
            });
            return raw.stream().map(c -> c.get("text")).filter(t -> t != null && !t.isBlank()).toList();
        } catch (Exception e) {
            return List.of();
        }
    }
}
