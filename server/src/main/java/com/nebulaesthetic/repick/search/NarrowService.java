package com.nebulaesthetic.repick.search;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 좁혀 찾기. 저장 정보 조건(형식·저장 시기)은 자료 단위로, 내용 조건(분류값·속성값)은 같은 항목 단위로 결합한다.
 * 자료 전체 범위 값(항목 없는 값)은 모든 항목에 적용된 것으로 본다. 지역 조건은 하위 지역 값도 포함한다.
 * 조건이 서로 다른 항목에만 맞는 자료는 ‘넣지 않은 자료’로 따로 돌려준다.
 *
 * shortcut: 후보 자료의 분류·속성 값을 모두 읽어 메모리에서 맞춘다. 보관함이 커지면 SQL로 항목 단위 결합을 옮긴다.
 */
@Service
public class NarrowService {

    private final JdbcClient db;
    private final MaterialService materials;
    private final SearchService search;
    private final Evaluation evaluation;

    NarrowService(JdbcClient db, MaterialService materials, SearchService search, Evaluation evaluation) {
        this.db = db;
        this.materials = materials;
        this.search = search;
        this.evaluation = evaluation;
    }

    /** 내용 조건: 분류값(type=class, id) 또는 속성값(type=attribute, name·value) */
    public record Condition(String type, UUID id, String name, String value) {
    }

    /** kinds·savedFrom·savedTo·conditions·query는 모두 비워도 된다(비운 조건은 거르지 않는다). */
    public record Query(String query, List<String> kinds, Instant savedFrom, Instant savedTo,
                        List<Condition> conditions) {
    }

    /** 조건 일치 근거: 모든 조건을 만족한 항목(항목 없는 자료면 없음)과 맞은 값 */
    public record ConditionMatch(@JsonInclude(JsonInclude.Include.NON_NULL) String item, List<String> values) {
    }

    public record Hit(@JsonUnwrapped MaterialService.Summary material,
                      @JsonInclude(JsonInclude.Include.NON_NULL) ConditionMatch conditionMatch,
                      @JsonInclude(JsonInclude.Include.NON_NULL) SearchService.Match match) {
    }

    public record Result(List<Hit> materials, List<MaterialService.Summary> excluded) {
    }

    private record Value(UUID materialId, UUID itemId, String field, String key, String valueNorm, UUID classValueId) {
    }

    private record ClassValue(UUID id, UUID parentId, String name) {
    }

    private record Item(UUID id, UUID materialId, String name) {
    }

    public Result narrow(CurrentAccount account, Query q) {
        var conditions = q.conditions() == null ? List.<Condition>of() : q.conditions();
        for (var c : conditions) {
            var valid = "class".equals(c.type()) ? c.id() != null
                    : "attribute".equals(c.type()) && notBlank(c.name()) && notBlank(c.value());
            if (!valid) throw new ApiException(HttpStatus.BAD_REQUEST, "narrow_invalid");
        }
        // 일반 검색어가 있으면 그 결과 안에서 좁힌다.
        Map<UUID, SearchService.Match> terms = null;
        if (q.query() != null && !q.query().isBlank()) {
            terms = new HashMap<>();
            for (var hit : search.search(account, q.query())) terms.put(hit.material().id(), hit.match());
        }
        var candidates = candidates(account, q);
        // 평가의 원본 목록 조건: 내용 조건(분류·속성)은 정리 결과라 맞는 자료가 없다.
        if (!conditions.isEmpty() && !evaluation.showsOrganization()) candidates.clear();
        if (terms != null) candidates.retainAll(terms.keySet());
        if (candidates.isEmpty()) return new Result(List.of(), List.of());

        var classes = db.sql("select id, parent_id, name from class_values where account_id = :account")
                .param("account", account.id()).query(ClassValue.class).list().stream()
                .collect(java.util.stream.Collectors.toMap(ClassValue::id, c -> c));
        var values = db.sql("""
                        select material_id, item_id, field, key, value_norm, class_value_id from info_values
                        where account_id = :account and state = 'current' and field in ('classification', 'attribute')
                          and material_id in (:ids)
                        """)
                .param("account", account.id()).param("ids", candidates).query(Value.class).list();
        var items = db.sql("""
                        select i.id, i.material_id, n.value_text as name from items i
                        left join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                        where i.account_id = :account and i.material_id in (:ids)
                        order by i.mention_no
                        """)
                .param("account", account.id()).param("ids", candidates).query(Item.class).list();

        var matched = new LinkedHashMap<UUID, ConditionMatch>();
        var excluded = new ArrayList<UUID>();
        for (var materialId : candidates) {
            if (conditions.isEmpty()) {
                matched.put(materialId, null);
                continue;
            }
            var own = values.stream().filter(v -> v.materialId().equals(materialId)).toList();
            var units = new ArrayList<Item>(items.stream().filter(i -> i.materialId().equals(materialId)).toList());
            if (units.isEmpty()) units.add(new Item(null, materialId, null)); // 항목 없는 자료는 자료 전체가 한 단위
            var everyConditionSomewhere = new boolean[conditions.size()];
            ConditionMatch match = null;
            for (var unit : units) {
                // 그 항목의 값 + 자료 전체 범위 값
                var unitValues = own.stream()
                        .filter(v -> v.itemId() == null || v.itemId().equals(unit.id())).toList();
                var matchedValues = new ArrayList<String>();
                for (int c = 0; c < conditions.size(); c++) {
                    var hit = matchingValue(conditions.get(c), unitValues, classes);
                    everyConditionSomewhere[c] |= hit != null;
                    if (hit != null) matchedValues.add(hit);
                }
                if (matchedValues.size() == conditions.size() && match == null) {
                    match = new ConditionMatch(unit.name(), matchedValues);
                }
            }
            if (match != null) matched.put(materialId, match);
            else if (allTrue(everyConditionSomewhere)) excluded.add(materialId);
        }
        var termMatches = terms;
        var hits = materials.summaries(account, matched.keySet()).stream()
                .map(m -> new Hit(m, matched.get(m.id()), termMatches == null ? null : termMatches.get(m.id())))
                .toList();
        return new Result(hits, materials.summaries(account, excluded));
    }

    /** 저장 정보 조건(형식·저장 시기)에 맞는 자료 ID */
    private Set<UUID> candidates(CurrentAccount account, Query q) {
        var kinds = q.kinds() == null || q.kinds().isEmpty() ? null : q.kinds();
        return new HashSet<>(db.sql("""
                        select id from materials
                        where account_id = :account
                          and (cast(:anyKind as boolean) or kind in (:kinds))
                          and (cast(:from as timestamptz) is null or saved_at >= :from)
                          and (cast(:to as timestamptz) is null or saved_at < :to)
                        """)
                .param("account", account.id()).param("anyKind", kinds == null)
                .param("kinds", kinds == null ? List.of("") : kinds)
                .param("from", q.savedFrom() == null ? null : Timestamp.from(q.savedFrom()))
                .param("to", q.savedTo() == null ? null : Timestamp.from(q.savedTo()))
                .query(UUID.class).list());
    }

    /** 조건을 만족하는 값의 표시 이름(근거로 보인다). 없으면 null이다. */
    private static String matchingValue(Condition c, List<Value> values, Map<UUID, ClassValue> classes) {
        if ("class".equals(c.type())) {
            // 하위 지역 값도 상위 지역 조건을 만족한다. 근거는 실제로 맞은 값(‘제주특별자치도 › 서귀포시’)이다.
            return values.stream().filter(v -> v.classValueId() != null)
                    .filter(v -> isSelfOrDescendant(v.classValueId(), c.id(), classes))
                    .map(v -> pathName(classes.get(v.classValueId()), classes)).findFirst().orElse(null);
        }
        var name = norm(c.name());
        var value = norm(c.value());
        return values.stream().anyMatch(v -> v.field().equals("attribute")
                && norm(v.key()).equals(name) && v.valueNorm().equals(value)) ? c.name() + ": " + c.value() : null;
    }

    private static String pathName(ClassValue value, Map<UUID, ClassValue> classes) {
        var parent = value.parentId() == null ? null : classes.get(value.parentId());
        return parent == null ? value.name() : parent.name() + " › " + value.name();
    }

    private static boolean isSelfOrDescendant(UUID id, UUID ancestor, Map<UUID, ClassValue> classes) {
        for (var at = classes.get(id); at != null; at = at.parentId() == null ? null : classes.get(at.parentId())) {
            if (at.id().equals(ancestor)) return true;
        }
        return false;
    }

    private static boolean allTrue(boolean[] flags) {
        for (var f : flags) if (!f) return false;
        return true;
    }

    private static boolean notBlank(String s) {
        return s != null && !s.isBlank();
    }

    private static String norm(String s) {
        return s == null ? "" : s.trim().toLowerCase(Locale.ROOT);
    }

    /** 좁혀 찾기 조건 후보: 보관함에 실제로 있는 값과 성격(기준·속성 이름)·자료 수 */
    public record ClassCandidate(UUID id, String axis, String name, UUID parentId, long materials) {
    }

    public record AttributeCandidate(String name, String value, long materials) {
    }

    public record Candidates(List<ClassCandidate> classes, List<AttributeCandidate> attributes) {
    }

    public Candidates candidates(CurrentAccount account) {
        if (!evaluation.showsOrganization()) return new Candidates(List.of(), List.of());
        // 상위 지역의 자료 수는 하위 지역 자료를 포함한다.
        var classes = db.sql("""
                        with recursive up (class_id, ancestor_id) as (
                            select id, id from class_values where account_id = :account
                            union all
                            select up.class_id, c.parent_id from up join class_values c on c.id = up.ancestor_id
                            where c.parent_id is not null
                        )
                        select c.id, c.axis, c.name, c.parent_id, count(distinct v.material_id) as materials
                        from class_values c
                        join up on up.ancestor_id = c.id
                        join info_values v on v.class_value_id = up.class_id and v.state = 'current'
                        where c.account_id = :account
                        group by c.id, c.axis, c.name, c.parent_id
                        order by c.axis, count(distinct v.material_id) desc, c.name
                        """)
                .param("account", account.id()).query(ClassCandidate.class).list();
        var attributes = db.sql("""
                        select min(key) as name, min(value_text) as value, count(distinct material_id) as materials
                        from info_values
                        where account_id = :account and state = 'current' and field = 'attribute'
                        group by lower(trim(key)), value_norm
                        order by count(distinct material_id) desc, min(key), min(value_text)
                        """)
                .param("account", account.id()).query(AttributeCandidate.class).list();
        return new Candidates(classes, attributes);
    }
}
