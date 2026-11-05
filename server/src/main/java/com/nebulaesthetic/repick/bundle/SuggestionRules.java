package com.nebulaesthetic.repick.bundle;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.TreeSet;
import java.util.UUID;
import java.util.stream.Collectors;

/**
 * 제안 규칙(모델 호출 없음). 계정의 분류값(지역·주제, 지역은 상위 지역까지), 연결된 대상, 묶음으로
 * 목적 질문과 추가 후보를 계산하고 근거 지문을 만든다. 같은 대상의 자료는 하나로 센다.
 * 같은 지역·주제라는 이유로 같은 대상이 되지는 않는다(연결은 건드리지 않는다).
 * 묶음 쪽(BundleService)이 자료 빼기·묶음 삭제 트랜잭션 안에서 억제 기록을 남길 수 있게 제안 행 쓰기도 여기 둔다
 * (BundleSuggestions가 BundleService에 기대므로 반대 방향 의존을 만들지 않는다).
 */
@Component
class SuggestionRules {

    static final String QUESTION = "purpose_question";
    static final String ADDITION = "bundle_addition";

    private final JdbcClient db;
    private final Clock clock;
    private final SuggestionProperties props;

    SuggestionRules(JdbcClient db, Clock clock, SuggestionProperties props) {
        this.db = db;
        this.clock = clock;
        this.props = props;
    }

    /** 공통 단서 하나 = 분류값 하나 */
    record Clue(UUID id, String axis, String name, UUID parentId) {
    }

    /** 목적 질문 후보: 근거 자료, 공통 단서, 근거 지문 */
    record Question(List<UUID> materialIds, List<Clue> clues, String fingerprint) {
        Set<UUID> clueIds() {
            return ids(clues);
        }
    }

    /** 추가 후보: 묶음 하나에 자료 하나 */
    record Addition(UUID bundleId, UUID materialId, List<Clue> clues, String fingerprint) {
    }

    private record Bundle(UUID id, Instant createdAt, Set<UUID> materials) {
    }

    /** serverSavedAt: 서버가 받은 시각. 기간·‘묶음을 만든 뒤 새 자료’는 기기 시계가 아니라 이 시각으로 센다. */
    private record MaterialRow(UUID id, Instant serverSavedAt) {
    }

    /** 계정 한 번 읽은 상태 */
    // shortcut: 계정의 자료·분류값·연결·묶음을 한 번에 메모리로 읽어 계산한다. 자료가 수만 개를 넘으면 SQL로 옮긴다.
    record Snapshot(Map<UUID, MaterialRow> materials, Map<UUID, Set<Clue>> clues, Map<UUID, Set<UUID>> targets,
                    List<Bundle> bundles) {
    }

    Snapshot load(UUID account) {
        var materials = new LinkedHashMap<UUID, MaterialRow>();
        // 보완 사진(supplement_for_item_id)은 원래 항목을 다시 알아보는 입력이라 근거·후보로 쓰지 않는다.
        db.sql("""
                        select id, server_saved_at from materials
                        where account_id = :account and supplement_for_item_id is null
                        """)
                .param("account", account).query(MaterialRow.class).list().forEach(m -> materials.put(m.id(), m));
        var clues = new HashMap<UUID, Set<Clue>>();
        db.sql("""
                        with own as (
                            select distinct v.material_id, c.id, c.axis, c.name, c.parent_id
                            from info_values v join class_values c on c.id = v.class_value_id
                            join materials m on m.id = v.material_id and m.supplement_for_item_id is null
                            where v.account_id = :account and v.state = 'current' and v.field = 'classification'
                              and c.axis in ('topic', 'region'))
                        select material_id, id, axis, name, parent_id from own
                        union
                        select own.material_id, p.id, p.axis, p.name, p.parent_id
                        from own join class_values p on p.id = own.parent_id
                        """)
                .param("account", account)
                .query((rs, n) -> {
                    clues.computeIfAbsent(rs.getObject("material_id", UUID.class), k -> new HashSet<>())
                            .add(new Clue(rs.getObject("id", UUID.class), rs.getString("axis"), rs.getString("name"),
                                    rs.getObject("parent_id", UUID.class)));
                    return null;
                }).list();
        var targets = new HashMap<UUID, Set<UUID>>();
        db.sql("""
                        select i.material_id, l.target_id from items i join item_links l on l.item_id = i.id
                        where i.account_id = :account and l.status = 'linked'
                        """)
                .param("account", account)
                .query((rs, n) -> targets.computeIfAbsent(rs.getObject("material_id", UUID.class),
                        k -> new HashSet<>()).add(rs.getObject("target_id", UUID.class))).list();
        var bundles = db.sql("""
                        select b.id, b.created_at,
                               array(select bm.material_id from bundle_materials bm where bm.bundle_id = b.id) as materials
                        from bundles b where b.account_id = :account
                        """)
                .param("account", account)
                .query((rs, n) -> new Bundle(rs.getObject("id", UUID.class), rs.getTimestamp("created_at").toInstant(),
                        Set.of((UUID[]) rs.getArray("materials").getArray()))).list();
        return new Snapshot(materials, clues, targets, bundles);
    }

    /**
     * 목적 질문: 기간 안에 저장한 자료 중 같은 단서를 가진 자료가 서로 다른 대상(대상 없는 자료는 자료 하나)으로
     * minSources개 이상이면 후보다. 근거 자료가 같은 단서는 한 질문으로 합치고, 하위 지역이 함께 있으면 상위 지역은 뺀다.
     */
    List<Question> questions(Snapshot s) {
        var since = clock.instant().minus(props.period());
        var byClue = new HashMap<Clue, TreeSet<UUID>>();
        s.materials().values().stream().filter(m -> !m.serverSavedAt().isBefore(since)).forEach(m ->
                s.clues().getOrDefault(m.id(), Set.of()).forEach(c ->
                        byClue.computeIfAbsent(c, k -> new TreeSet<>()).add(m.id())));
        var bySet = new LinkedHashMap<TreeSet<UUID>, List<Clue>>();
        byClue.entrySet().stream()
                .filter(e -> sources(s, e.getValue()) >= props.minSources())
                .sorted(Comparator.comparing(e -> e.getKey().id()))
                .forEach(e -> bySet.computeIfAbsent(e.getValue(), k -> new ArrayList<>()).add(e.getKey()));
        var result = new ArrayList<Question>();
        bySet.forEach((materials, clues) -> {
            var parents = clues.stream().map(Clue::parentId).collect(Collectors.toSet());
            var shown = clues.stream().filter(c -> !parents.contains(c.id())).sorted(ORDER).toList();
            result.add(new Question(List.copyOf(materials), shown,
                    fingerprint(QUESTION, List.of(), materials, ids(shown))));
        });
        return result;
    }

    /** 묶음의 자료 과반이 가진 단서(자료가 minBundleMaterials개보다 적으면 없다) */
    Set<UUID> majority(Snapshot s, UUID bundleId) {
        return s.bundles().stream().filter(b -> b.id().equals(bundleId)).findFirst()
                .map(b -> majority(s, b)).orElse(Set.of());
    }

    private Set<UUID> majority(Snapshot s, Bundle b) {
        if (b.materials().size() < props.minBundleMaterials()) return Set.of();
        var counts = new HashMap<UUID, Integer>();
        b.materials().forEach(m -> s.clues().getOrDefault(m, Set.of()).forEach(c -> counts.merge(c.id(), 1, Integer::sum)));
        return counts.entrySet().stream().filter(e -> e.getValue() * 2 > b.materials().size())
                .map(Map.Entry::getKey).collect(Collectors.toSet());
    }

    /** 모든 묶음의 과반 단서(이미 묶음이 있는 단서는 목적을 다시 묻지 않는다) */
    Set<UUID> bundleClues(Snapshot s) {
        return s.bundles().stream().flatMap(b -> majority(s, b).stream()).collect(Collectors.toSet());
    }

    /** 추가 후보: 묶음을 만든 뒤 저장한 자료 중 묶음 과반 단서를 가진, 아직 그 묶음에 없는 자료 */
    List<Addition> additions(Snapshot s) {
        var result = new ArrayList<Addition>();
        for (var b : s.bundles()) {
            var common = majority(s, b);
            if (common.isEmpty()) continue;
            s.materials().values().stream()
                    .filter(m -> !b.materials().contains(m.id()) && m.serverSavedAt().isAfter(b.createdAt()))
                    .forEach(m -> addition(s, b.id(), m.id(), common).ifPresent(result::add));
        }
        return result;
    }

    /** 이 자료를 이 묶음에 제안할 근거(공통 단서가 없으면 없다). 자료 빼기의 억제 지문에도 쓴다. */
    Optional<Addition> addition(Snapshot s, UUID bundleId, UUID materialId, Set<UUID> common) {
        var shared = s.clues().getOrDefault(materialId, Set.of()).stream().filter(c -> common.contains(c.id()))
                .sorted(ORDER).toList();
        if (shared.isEmpty()) return Optional.empty();
        return Optional.of(new Addition(bundleId, materialId, shared,
                fingerprint(ADDITION, List.of(bundleId), List.of(materialId), ids(shared))));
    }

    private static final Comparator<Clue> ORDER =
            Comparator.comparing((Clue c) -> !"region".equals(c.axis())).thenComparing(Clue::name).thenComparing(Clue::id);

    /**
     * 서로 다른 대상(또는 대상 없는 자료)의 자료 수: 같은 대상에 이어진 자료끼리 한 묶음으로 센다.
     * 같은 대상의 재저장은 하나이고, 대상 여럿을 담은 자료 하나도 하나다.
     */
    private static int sources(Snapshot s, Collection<UUID> materials) {
        var groupOf = new HashMap<UUID, Integer>(); // 대상 → 묶음 번호
        var parent = new ArrayList<Integer>();
        for (var m : materials) {
            int group = parent.size();
            parent.add(group);
            for (var t : s.targets().getOrDefault(m, Set.of())) {
                var other = groupOf.putIfAbsent(t, group);
                if (other != null) parent.set(root(parent, other), group);
            }
        }
        var roots = new HashSet<Integer>();
        for (int i = 0; i < parent.size(); i++) roots.add(root(parent, i));
        return roots.size();
    }

    private static int root(List<Integer> parent, int i) {
        while (parent.get(i) != i) i = parent.get(i);
        return i;
    }

    static Set<UUID> ids(Collection<Clue> clues) {
        return clues.stream().map(Clue::id).collect(Collectors.toSet());
    }

    /** 근거 지문: 종류 + 범위(묶음) + 근거 자료 집합 + 공통 단서. 자료나 단서가 바뀔 때만 달라진다. */
    static String fingerprint(String kind, List<UUID> scope, Collection<UUID> materials, Collection<UUID> clues) {
        var text = kind + "|" + scope + "|" + new TreeSet<>(materials) + "|" + new TreeSet<>(clues);
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(text.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 제안 행 하나를 만들고 그 ID를 돌려준다(같은 지문의 억제 기록이 이미 있으면 억제 기록은 다시 만들지 않는다). */
    UUID insert(UUID account, String kind, UUID bundle, List<UUID> materialIds, List<Clue> clues, String fingerprint,
                String status) {
        var id = UUID.randomUUID();
        db.sql("""
                        insert into suggestions (id, account_id, kind, bundle_id, common_clues, material_ids, fingerprint,
                                                 status, created_at, responded_at)
                        select :id, :account, :kind, :bundle, cast(:clues as jsonb), :materials, :fingerprint, :status, :now,
                               cast(:responded as timestamptz)
                        where cast(:status as text) <> 'suppressed' or not exists (
                            select 1 from suggestions where account_id = :account and kind = :kind
                              and fingerprint = :fingerprint and status = 'suppressed')
                        """)
                .param("id", id).param("account", account).param("kind", kind).param("bundle", bundle)
                .param("clues", json(clues)).param("materials", materialIds.toArray(UUID[]::new))
                .param("fingerprint", fingerprint).param("status", status).param("now", now())
                .param("responded", status.equals("suppressed") ? now() : null).update();
        return id;
    }

    /** 자료 빼기(묶음 트랜잭션 안, 뺀 뒤): 뺀 자료를 그 묶음의 추가 후보로 같은 근거에서 다시 내지 않는다. */
    // shortcut: 빼기·삭제 요청마다 계정 상태(load)를 한 번 읽는다. 자료가 수만 개를 넘으면 그 묶음 자료만 읽게 줄인다.
    void suppressRemoved(UUID account, UUID bundle, Set<UUID> materialIds) {
        var s = load(account);
        var common = majority(s, bundle);
        for (var m : materialIds) {
            if (!s.materials().containsKey(m)) continue;
            addition(s, bundle, m, common).ifPresent(a ->
                    insert(account, ADDITION, bundle, List.of(m), a.clues(), a.fingerprint(), "suppressed"));
        }
        db.sql("""
                        delete from suggestions where account_id = :account and bundle_id = :bundle
                          and kind = 'bundle_addition' and status = 'shown' and material_ids[1] in (:ids)
                        """)
                .param("account", account).param("bundle", bundle).param("ids", materialIds).update();
    }

    /**
     * 묶음 삭제(묶음 트랜잭션 안, 지우기 전): 이 묶음을 만든 목적 질문과, 지금 이 묶음의 단서로 물을 목적 질문을
     * 억제한다(같은 근거로 다시 묻지 않는다). 그 묶음의 추가 후보는 지운다.
     */
    void suppressDeleted(UUID account, UUID bundle) {
        var s = load(account);
        var common = majority(s, bundle);
        for (var q : questions(s)) {
            if (Collections.disjoint(q.clueIds(), common)) continue;
            insert(account, QUESTION, null, q.materialIds(), q.clues(), q.fingerprint(), "suppressed");
        }
        db.sql("""
                        update suggestions set status = 'suppressed', responded_at = :now
                        where account_id = :account and bundle_id = :bundle and kind = 'purpose_question'
                        """)
                .param("now", now()).param("account", account).param("bundle", bundle).update();
        db.sql("delete from suggestions where account_id = :account and bundle_id = :bundle and kind = 'bundle_addition'")
                .param("account", account).param("bundle", bundle).update();
    }

    /** common_clues(jsonb)에 쓰는 모양: 화면에 보이는 공통 단서 */
    static String json(List<Clue> clues) {
        return write(clues.stream().map(c -> new BundleSuggestions.Clue(c.id(), c.axis(), c.name())).toList());
    }

    static String write(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    static List<BundleSuggestions.Clue> parse(String json) {
        try {
            return JSON.readValue(json, CLUES);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final TypeReference<List<BundleSuggestions.Clue>> CLUES = new TypeReference<>() {
    };

    Timestamp now() {
        return Timestamp.from(clock.instant());
    }
}
