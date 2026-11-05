package com.nebulaesthetic.repick.target;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 대상 탭: 연결된 항목의 현재 값에서 대표 정보를 계산해 보여 준다(대상에는 사용자 직접 값만 저장).
 * 대표 값마다 출처(자료·항목·근거 종류)를 붙이고, 같은 칸에 서로 다른 값이 있으면 확정하지 않고 충돌로 표시한다.
 */
@Service
public class TargetService {

    static final int MAX_MEMO = 2000;
    private static final Set<String> SORTS = Set.of("recent", "name", "count");

    private final JdbcClient db;
    private final MaterialService materials;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    TargetService(JdbcClient db, MaterialService materials, TransactionTemplate tx, Clock clock,
                  ApplicationEventPublisher events) {
        this.db = db;
        this.materials = materials;
        this.tx = tx;
        this.clock = clock;
        this.events = events;
    }

    /** badge: 카드 배지 하나(확인 필요 > 연결 자료 없음). match: 검색했을 때 어디서 맞았는지 */
    public record Card(UUID id, String name, boolean nameConflict, String kind, long materialCount,
                       Instant lastLinkedAt, String badge, UUID thumbnailMaterialId, String memo, String match) {
    }

    public record KindChip(UUID id, String name) {
    }

    /** targets: 연결 자료가 있는 대상, empty: 연결된 자료가 없는 대상(따로 보인다) */
    public record TargetList(List<Card> targets, List<Card> empty, List<KindChip> kinds) {
    }

    public record Source(UUID materialId, UUID itemId, String basis) {
    }

    public record SourcedValue(String value, List<Source> sources) {
    }

    /** 대표 정보 한 칸. 값이 둘 이상이면 conflict다. */
    public record Field(String key, List<SourcedValue> values, boolean conflict) {
    }

    public record Detail(UUID id, String name, String targetType, Field names, Field kinds, List<Field> attributes,
                         String memo, List<MaterialService.Summary> materials) {
    }

    private record SummaryRow(UUID targetId, String name, long nameCount, long materialCount, Instant lastLinkedAt,
                              String memo, boolean needsConfirmation, UUID thumbnailMaterialId) {
    }

    private record ValueRow(UUID targetId, UUID materialId, UUID itemId, String field, String key, String valueText,
                            String valueNorm, String basis, UUID classValueId, java.sql.Timestamp linkedAt) {
    }

    /** 연결된 항목의 현재 값(항목 범위) + 그 자료의 자료 전체 범위 종류 */
    private List<ValueRow> values(UUID accountId, UUID targetId) {
        return db.sql("""
                        select l.target_id, i.material_id, i.id as item_id, v.field, v.key, v.value_text, v.value_norm,
                               v.basis, v.class_value_id, l.created_at as linked_at
                        from item_links l
                        join items i on i.id = l.item_id
                        join info_values v on v.material_id = i.material_id and v.state = 'current'
                                          and (v.item_id = i.id
                                               or (v.item_id is null and v.field = 'classification' and v.key = 'kind'))
                        where l.account_id = :account and l.status = 'linked'
                          and (cast(:target as uuid) is null or l.target_id = :target)
                          and v.field in ('target_name', 'identity_unit', 'attribute', 'classification')
                        order by l.created_at, v.created_at, v.value_text
                        """)
                .param("account", accountId).param("target", targetId).query(ValueRow.class).list();
    }

    private List<SummaryRow> summaries(UUID accountId, UUID targetId) {
        return db.sql("""
                        select s.target_id, s.name, s.name_count, s.material_count, s.last_linked_at, t.memo,
                               exists (select 1 from item_links c where c.target_id = t.id and c.status = 'linked'
                                       and c.needs_confirmation) as needs_confirmation,
                               (select i.material_id from item_links tl join items i on i.id = tl.item_id
                                join materials m on m.id = i.material_id
                                where tl.target_id = t.id and tl.status = 'linked' and m.thumbnail_key is not null
                                order by tl.created_at desc limit 1) as thumbnail_material_id
                        from target_summary s join targets t on t.id = s.target_id
                        where s.account_id = :account and (cast(:target as uuid) is null or s.target_id = :target)
                        """)
                .param("account", accountId).param("target", targetId).query(SummaryRow.class).list();
    }

    /**
     * 대상 목록. sort: recent(최근 연결순)·name(이름순)·count(자료 많은순), kind: 종류 분류값 하나로 거른다.
     * q가 있으면 이름·종류·대표 정보·직접 메모에서 찾고 어디서 맞았는지 붙인다.
     * shortcut: 계정의 대상을 모두 읽어 메모리에서 거르고 정렬한다. 대상이 많아지면 SQL로 옮긴다.
     */
    public TargetList list(CurrentAccount account, String sort, UUID kind, String q) {
        if (sort != null && !SORTS.contains(sort)) throw new ApiException(HttpStatus.BAD_REQUEST, "target_invalid");
        var values = values(account.id(), null).stream().collect(Collectors.groupingBy(ValueRow::targetId));
        var query = q == null ? "" : q.strip().toLowerCase(Locale.ROOT);
        var cards = new ArrayList<Card>();
        var chips = new LinkedHashMap<UUID, KindChip>();
        var chipCounts = new LinkedHashMap<UUID, Integer>();
        for (var s : summaries(account.id(), null)) {
            var own = values.getOrDefault(s.targetId(), List.of());
            var kinds = kinds(own);
            for (var k : kinds) {
                chips.putIfAbsent(k.id(), k);
                chipCounts.merge(k.id(), 1, Integer::sum);
            }
            if (kind != null && kinds.stream().noneMatch(k -> k.id().equals(kind))) continue;
            String match = null;
            if (!query.isEmpty()) {
                match = match(s, own, query);
                if (match == null) continue;
            }
            var badge = s.needsConfirmation() ? "needs_confirmation" : s.materialCount() == 0 ? "no_materials" : null;
            cards.add(new Card(s.targetId(), s.name(), s.nameCount() > 1, kinds.isEmpty() ? null : kinds.get(0).name(),
                    s.materialCount(), s.lastLinkedAt(), badge, s.thumbnailMaterialId(), s.memo(), match));
        }
        Comparator<Card> order = switch (sort == null ? "recent" : sort) {
            case "name" -> Comparator.comparing((Card c) -> c.name() == null ? "" : c.name());
            case "count" -> Comparator.comparingLong(Card::materialCount).reversed();
            default -> Comparator.comparing(Card::lastLinkedAt, Comparator.nullsLast(Comparator.reverseOrder()));
        };
        cards.sort(order.thenComparing(Card::id));
        // 종류 칩은 대상이 많은 종류부터
        var chipList = chips.values().stream()
                .sorted(Comparator.comparing((KindChip c) -> -chipCounts.get(c.id())).thenComparing(KindChip::name))
                .toList();
        return new TargetList(cards.stream().filter(c -> c.materialCount() > 0).toList(),
                cards.stream().filter(c -> c.materialCount() == 0).toList(), chipList);
    }

    /** 대상의 종류: 연결된 항목 수가 많은 순(항목 범위 + 자료 전체 범위) */
    private static List<KindChip> kinds(List<ValueRow> rows) {
        var counts = new LinkedHashMap<UUID, Long>();
        var names = new LinkedHashMap<UUID, String>();
        rows.stream().filter(r -> r.field().equals("classification") && r.key().equals("kind")
                        && r.classValueId() != null)
                .collect(Collectors.groupingBy(ValueRow::classValueId, LinkedHashMap::new,
                        Collectors.mapping(ValueRow::itemId, Collectors.toSet())))
                .forEach((id, items) -> counts.put(id, (long) items.size()));
        rows.forEach(r -> {
            if (r.classValueId() != null) names.putIfAbsent(r.classValueId(), r.valueText());
        });
        return counts.entrySet().stream()
                .sorted(Map.Entry.<UUID, Long>comparingByValue().reversed())
                .map(e -> new KindChip(e.getKey(), names.get(e.getKey()))).toList();
    }

    private static String match(SummaryRow s, List<ValueRow> own, String query) {
        for (var r : own) {
            if (r.field().equals("target_name") && r.valueNorm().contains(query)) return "이름 일치 · ‘" + r.valueText() + "’";
        }
        for (var r : own) {
            if (!r.valueNorm().contains(query)) continue;
            var label = switch (r.field()) {
                case "classification" -> "분류";
                case "attribute" -> r.key();
                case "identity_unit" -> "구분";
                default -> null;
            };
            if (label != null) return "대표 정보 일치 · " + label + " ‘" + r.valueText() + "’";
        }
        if (s.memo() != null && s.memo().toLowerCase(Locale.ROOT).contains(query)) {
            return "남긴 정보 일치 · 메모 ‘" + s.memo() + "’";
        }
        return null;
    }

    public Detail detail(CurrentAccount account, UUID id) {
        var summary = summaries(account.id(), id).stream().findFirst()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "target_not_found"));
        var targetType = db.sql("select target_type from targets where account_id = :account and id = :id")
                .param("account", account.id()).param("id", id).query(String.class).single();
        var own = values(account.id(), id);
        var attributes = own.stream().filter(r -> r.field().equals("attribute"))
                .collect(Collectors.groupingBy(ValueRow::key, LinkedHashMap::new, Collectors.toList()))
                .entrySet().stream().map(e -> field(e.getKey(), e.getValue())).toList();
        var materialIds = own.stream().map(ValueRow::materialId).distinct().toList();
        // 대상에 연결된 자료(값이 없어도 연결은 있을 수 있어 연결 표에서 따로 읽는다)
        var linked = db.sql("""
                        select distinct i.material_id from item_links l join items i on i.id = l.item_id
                        where l.account_id = :account and l.target_id = :target and l.status = 'linked'
                        """)
                .param("account", account.id()).param("target", id).query(UUID.class).list();
        var ids = new java.util.LinkedHashSet<UUID>(materialIds);
        ids.addAll(linked);
        return new Detail(id, summary.name(), targetType,
                field("name", own.stream().filter(r -> r.field().equals("target_name")).toList()),
                field("kind", own.stream().filter(r -> r.field().equals("classification") && r.key().equals("kind"))
                        .toList()),
                attributes, summary.memo(), materials.summaries(account, ids));
    }

    /** 같은 값(정규화, 띄어쓰기 무시)끼리 출처를 모은다. 서로 다른 값이 둘 이상이면 충돌이다. */
    private static Field field(String key, List<ValueRow> rows) {
        var byValue = new LinkedHashMap<String, List<ValueRow>>();
        for (var r : rows) byValue.computeIfAbsent(sameValue(r.valueNorm()), k -> new ArrayList<>()).add(r);
        var values = byValue.values().stream()
                .map(group -> new SourcedValue(group.get(0).valueText(), group.stream()
                        .map(r -> new Source(r.materialId(), r.itemId(), r.basis())).distinct().toList()))
                .toList();
        // 종류는 여러 값이 함께 있을 수 있어 충돌로 보지 않는다.
        return new Field(key, values, !key.equals("kind") && values.size() > 1);
    }

    /** 띄어쓰기만 다른 값은 같은 값이다(target_summary의 이름 규칙 regexp_replace(…, '\\s+', '', 'g')와 같다). */
    static String sameValue(String norm) {
        // (?U): PostgreSQL처럼 전각 공백 같은 유니코드 공백도 뺀다.
        return norm.replaceAll("(?U)\\s+", "");
    }

    public Detail saveMemo(CurrentAccount account, UUID id, String memo) {
        var value = memo == null || memo.isBlank() ? null : memo.strip();
        if (value != null && value.length() > MAX_MEMO) throw new ApiException(HttpStatus.BAD_REQUEST, "target_invalid");
        var updated = db.sql("update targets set memo = :memo where account_id = :account and id = :id")
                .param("memo", value).param("account", account.id()).param("id", id).update();
        if (updated == 0) throw new ApiException(HttpStatus.NOT_FOUND, "target_not_found");
        return detail(account, id);
    }

    /** 대상 행을 지우기 직전(대상을 잠근 뒤, 같은 트랜잭션)에 알린다. 공유는 이때 활성 페이지를 끝낸다. */
    public record Deleting(UUID accountId, UUID targetId) {
    }

    /**
     * 대상 삭제. 연결을 대상 삭제(target_deleted, 그때 항목의 입력 지문)로 끝내 같은 근거로 다시 붙이지 않고, 대상 행을 지운다.
     * 자료·항목·정리 정보는 그대로 남는다. 삭제는 activity_events(target_delete)에 남긴다.
     * 데이터 모델 초안은 그 대상의 모든 연결 행을 target_deleted로 바꾸지만, target_deleted는 그 항목을 같은 근거로 어느 대상에도
     * 다시 붙이지 않는 기록이라 실제로 연결돼 있던 행만 바꾼다. 후보·거절·해제 기록은 가리키던 대상이 없어져 함께 지운다.
     * 이 대상의 활성 공유 페이지는 같은 트랜잭션에서 종료된다(Deleting 이벤트).
     */
    public void delete(CurrentAccount account, UUID id) {
        tx.executeWithoutResult(status -> {
            // 연결 단계·연결 결정과 같은 순서(항목 → 대상)로 잠근다. 연결 행을 넣을 때 외래키가 대상 행을 잠그기 때문이다.
            var before = items(account, id);
            if (!before.isEmpty()) {
                db.sql("select id from items where id in (:ids) order by id for update").param("ids", before)
                        .query(UUID.class).list();
            }
            var found = db.sql("select id from targets where account_id = :account and id = :id for update")
                    .param("account", account.id()).param("id", id).query(UUID.class).optional();
            if (found.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "target_not_found");
            // 대상 행을 지우기 전에, 같은 트랜잭션에서 이 대상을 쓰는 곳(공유 페이지 종료)을 정리하게 한다.
            // 리스너는 같은 스레드에서 바로 돌아 이 트랜잭션에 함께 커밋되거나 함께 되돌려진다.
            events.publishEvent(new Deleting(account.id(), id));
            // 대상을 잠근 뒤 다시 읽는다(그 사이 생긴 연결도 함께 정리한다). 이제 이 대상을 가리키는 연결 행을 넣으려는 쪽은
            // 외래키 잠금에서 기다리므로, 여기서 새로 보인 항목은 이미 커밋을 마쳐 항목 잠금이 없다(잠그지 않고 정리해도 된다).
            var affected = items(account, id);
            var now = Timestamp.from(clock.instant());
            var unlinked = db.sql("""
                            update item_links l set status = 'target_deleted', needs_confirmation = false,
                                                    ended_at = :now, input_fingerprint = i.input_fingerprint
                            from items i where i.id = l.item_id and l.target_id = :id and l.status = 'linked'
                            """)
                    .param("now", now).param("id", id).update();
            db.sql("delete from item_links where target_id = :id and status <> 'target_deleted'").param("id", id)
                    .update();
            db.sql("delete from targets where id = :id").param("id", id).update();
            if (!affected.isEmpty()) {
                // 연결·후보가 모두 빠진 항목은 미확인으로 보인다(구분 단서 누락 보류는 그대로).
                db.sql("""
                                update items i set link_outcome = coalesce(i.link_outcome, 'no_match'),
                                                   deferred_fingerprint = null
                                where i.id in (:ids) and not exists (select 1 from item_links l where l.item_id = i.id
                                                                     and l.status in ('linked', 'candidate'))
                                """)
                        .param("ids", affected).update();
            }
            db.sql("""
                            insert into activity_events (account_id, event_type, subject_id, payload, occurred_at)
                            values (:account, 'target_delete', :subject, jsonb_build_object('unlinked', :unlinked), :now)
                            """)
                    .param("account", account.id()).param("subject", id.toString()).param("unlinked", unlinked)
                    .param("now", now).update();
        });
    }

    private List<UUID> items(CurrentAccount account, UUID targetId) {
        return db.sql("select distinct item_id from item_links where account_id = :account and target_id = :id")
                .param("account", account.id()).param("id", targetId).query(UUID.class).list();
    }
}
