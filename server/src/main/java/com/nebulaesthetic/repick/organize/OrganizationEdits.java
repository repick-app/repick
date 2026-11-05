package com.nebulaesthetic.repick.organize;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.analysis.ClassValues;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 정리 정보 수정. 범위(자료 전체 / 항목 하나)의 값을 한 트랜잭션에서 모두 저장하고 그 범위의 정보값만 바꾼다.
 * 바꾼 값은 근거 종류 ‘사용자’로 새로 넣고, 지운 값은 removed로 남겨 같은 근거로 되살리지 않는다.
 * 바꾸지 않은 값은 원래 행(근거 종류)을 그대로 둔다.
 */
@Service
class OrganizationEdits {

    static final int MAX_LENGTH = 200;
    static final int MAX_VALUES = 30;
    private static final Set<String> AXES = Set.of("kind", "topic", "region");

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ClassValues classValues;

    OrganizationEdits(JdbcClient db, TransactionTemplate tx, Clock clock, ClassValues classValues) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.classValues = classValues;
    }

    record Classification(String axis, String value) {
    }

    record Attribute(String name, String value) {
    }

    /**
     * 범위의 값 전체. itemId가 없으면 자료 전체(설명형 제목·키워드·분류), 있으면 그 항목(이름·분류·속성)이다.
     * 비운 칸(빈 제목·이름, 빈 목록)은 값을 지운다.
     */
    record Edit(UUID itemId, String descriptiveTitle, String name, List<String> keywords,
                List<Classification> classifications, List<Attribute> attributes) {
    }

    /** 칸 하나: (field, key)와 단일값 여부 */
    private record Slot(String field, String key, boolean single) {
    }

    private record Current(UUID id, String valueNorm) {
    }

    void save(CurrentAccount account, UUID materialId, Edit edit) {
        var wanted = validate(edit);
        tx.executeWithoutResult(status -> {
            // 분석 결과 적용과 같은 자료 행을 잠가 서로의 값을 덮지 않게 한다.
            var found = db.sql("select id from materials where account_id = :account and id = :id for update")
                    .param("account", account.id()).param("id", materialId).query(UUID.class).optional();
            if (found.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
            if (edit.itemId() != null) {
                var item = db.sql("select count(*) from items where material_id = :material and id = :item")
                        .param("material", materialId).param("item", edit.itemId()).query(Long.class).single();
                if (item == 0) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
                // 이미 있는 속성 이름 중 이번에 빠진 것은 지운다.
                db.sql("""
                                select distinct key from info_values
                                where material_id = :material and item_id = :item and field = 'attribute'
                                  and state = 'current'
                                """)
                        .param("material", materialId).param("item", edit.itemId()).query(String.class).list()
                        .forEach(key -> wanted.putIfAbsent(new Slot("attribute", key, false), List.of()));
            }
            var now = Timestamp.from(clock.instant());
            wanted.forEach((slot, values) -> apply(account.id(), materialId, edit.itemId(), slot, values, now));
        });
    }

    private void apply(UUID accountId, UUID materialId, UUID itemId, Slot slot, List<String> values, Timestamp now) {
        var current = db.sql("""
                        select id, value_norm from info_values
                        where material_id = :material and item_id is not distinct from :item
                          and field = :field and key = :key and state = 'current'
                        """)
                .param("material", materialId).param("item", itemId).param("field", slot.field())
                .param("key", slot.key()).query(Current.class).list();
        var wantedNorms = values.stream().map(OrganizationEdits::norm).toList();
        for (var row : current) {
            if (wantedNorms.contains(row.valueNorm())) continue;
            // 단일값을 다른 값으로 바꾸면 이전 값은 superseded, 비우거나 목록에서 빼면 removed다.
            var state = slot.single() && !values.isEmpty() ? "superseded" : "removed";
            db.sql("update info_values set state = :state, decided_at = :now where id = :id")
                    .param("state", state).param("now", now).param("id", row.id()).update();
        }
        var have = current.stream().map(Current::valueNorm).toList();
        for (var value : values) {
            if (have.contains(norm(value))) continue;
            var classValue = slot.field().equals("classification")
                    ? classValues.resolveUser(accountId, slot.key(), value) : null;
            db.sql("""
                            insert into info_values (id, account_id, material_id, item_id, field, key, value_text,
                                                     value_norm, class_value_id, basis, state, created_at, decided_at)
                            values (:id, :account, :material, :item, :field, :key, :value, :norm, :class, 'user',
                                    'current', :now, :now)
                            """)
                    .param("id", UUID.randomUUID()).param("account", accountId).param("material", materialId)
                    .param("item", itemId).param("field", slot.field()).param("key", slot.key())
                    .param("value", value).param("norm", norm(value)).param("class", classValue).param("now", now)
                    .update();
        }
        // 이제 적용된 값과 같은 변경 제안은 더 물을 필요가 없다.
        db.sql("""
                        update info_values p set state = 'superseded', decided_at = :now
                        where p.material_id = :material and p.item_id is not distinct from :item
                          and p.field = :field and p.key = :key and p.state in ('proposed', 'conflict')
                          and exists (select 1 from info_values c
                                      where c.material_id = p.material_id and c.item_id is not distinct from p.item_id
                                        and c.field = p.field and c.key = p.key and c.state = 'current'
                                        and c.value_norm = p.value_norm)
                        """)
                .param("now", now).param("material", materialId).param("item", itemId)
                .param("field", slot.field()).param("key", slot.key()).update();
    }

    private static final Set<String> SUGGESTED = Set.of("keyword", "classification", "attribute");
    private static final int SUGGESTIONS = 20;

    /** 보관함에 이미 있는 값. 키워드·분류(key = 기준)·속성(key = 속성 이름)만 */
    List<String> existingValues(CurrentAccount account, String field, String key, String q) {
        if (!SUGGESTED.contains(field)) throw new ApiException(HttpStatus.BAD_REQUEST, "organization_invalid");
        return db.sql("""
                        select min(value_text) from info_values
                        where account_id = :account and field = :field and key = :key and state = 'current'
                          and strpos(value_norm, :q) > 0
                        group by value_norm
                        order by count(distinct material_id) desc, value_norm
                        limit :limit
                        """)
                .param("account", account.id()).param("field", field).param("key", key)
                .param("q", norm(q)).param("limit", SUGGESTIONS).query(String.class).list();
    }

    /** info_values.value_norm과 같은 규칙 */
    static String norm(String value) {
        return value.trim().toLowerCase(Locale.ROOT);
    }

    /** 범위에 맞는 칸만 받고, 칸마다 정리한 값 목록(같은 값은 한 번)으로 바꾼다. */
    private static Map<Slot, List<String>> validate(Edit edit) {
        var invalid = new ApiException(HttpStatus.BAD_REQUEST, "organization_invalid");
        var material = edit.itemId() == null;
        if (edit.classifications() == null) throw invalid;
        if (material ? edit.keywords() == null || edit.name() != null || edit.attributes() != null
                : edit.attributes() == null || edit.descriptiveTitle() != null || edit.keywords() != null) {
            throw invalid;
        }
        var slots = new LinkedHashMap<Slot, List<String>>();
        if (material) {
            slots.put(new Slot("descriptive_title", "", true), single(edit.descriptiveTitle()));
            slots.put(new Slot("keyword", "", false), list(edit.keywords()));
        } else {
            slots.put(new Slot("target_name", "", true), single(edit.name()));
            var byName = new LinkedHashMap<String, List<String>>();
            for (var a : edit.attributes()) {
                if (a == null || a.name() == null || a.name().isBlank()) throw invalid;
                byName.computeIfAbsent(a.name().strip(), k -> new ArrayList<>()).add(a.value());
            }
            byName.forEach((name, values) -> slots.put(new Slot("attribute", check(name), false), list(values)));
        }
        var byAxis = new LinkedHashMap<String, List<String>>();
        for (var axis : AXES) byAxis.put(axis, new ArrayList<>());
        for (var c : edit.classifications()) {
            if (c == null || !AXES.contains(c.axis())) throw invalid;
            byAxis.get(c.axis()).add(c.value());
        }
        byAxis.forEach((axis, values) -> slots.put(new Slot("classification", axis, false), list(values)));
        return slots;
    }

    private static List<String> single(String value) {
        return value == null || value.isBlank() ? List.of() : List.of(check(value.strip()));
    }

    private static List<String> list(List<String> values) {
        if (values.size() > MAX_VALUES) throw new ApiException(HttpStatus.BAD_REQUEST, "organization_invalid");
        var seen = new LinkedHashSet<String>();
        var out = new ArrayList<String>();
        for (var v : values) {
            if (v == null || v.isBlank()) throw new ApiException(HttpStatus.BAD_REQUEST, "organization_invalid");
            if (seen.add(norm(v))) out.add(check(v.strip()));
        }
        return out;
    }

    private static String check(String value) {
        if (value.length() > MAX_LENGTH) throw new ApiException(HttpStatus.BAD_REQUEST, "organization_invalid");
        return value;
    }
}
