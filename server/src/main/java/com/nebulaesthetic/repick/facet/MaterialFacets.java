package com.nebulaesthetic.repick.facet;

import com.nebulaesthetic.repick.analysis.BroadKinds;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.net.URI;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;

/**
 * 기능 ‘자료별 정리 값’(스위치 repick.features.material-facets): 보관함을 묶어 보는 데 쓰는 값을 자료마다 한 번에 준다.
 * 읽기 전용이다. 종류·주제·지역 분류값(지역은 상위 값 포함), 출처, 연결된 대상, 들어 있는 묶음.
 * 보관함 목록(/api/materials)은 고치지 않는다. 앱은 목록의 자료 ID로 이 값을 찾아 쓴다(이 응답이 없으면 예전처럼 동작한다).
 * 평가 조건을 따른다: 원본 목록 조건에서는 정리 값(분류·출처)을, 연결을 보이지 않는 조건에서는 대상을 주지 않는다.
 */
@RestController
@ConditionalOnProperty("repick.features.material-facets")
class MaterialFacets {

    /** parent: 상위 지역 이름(시·군·구의 시·도). 상위가 없으면 null */
    record Region(String name, String parent) {
    }

    record Ref(UUID id, String name) {
    }

    /** source: 자료에서 읽은 작성자·채널, 없으면 링크의 사이트 주소(host), 둘 다 없으면 null */
    record Facet(UUID id, Set<String> kinds, Set<String> topics, Set<Region> regions, String source,
                 Set<Ref> targets, Set<Ref> bundles) {
    }

    /** kindGroups: 큰 종류 목록(기능 ‘큰 종류’가 꺼져 있으면 비어 있다) */
    record Facets(List<String> kindGroups, List<Facet> materials) {
    }

    private record ClassRow(UUID materialId, String axis, String name, String parent) {
    }

    private record TextRow(UUID materialId, String text) {
    }

    private record RefRow(UUID materialId, UUID id, String name) {
    }

    private static final class Builder {
        final Set<String> kinds = new LinkedHashSet<>();
        final Set<String> topics = new LinkedHashSet<>();
        final Set<Region> regions = new LinkedHashSet<>();
        final Set<Ref> targets = new LinkedHashSet<>();
        final Set<Ref> bundles = new LinkedHashSet<>();
        String source;
    }

    private final JdbcClient db;
    private final Evaluation evaluation;
    private final ObjectProvider<BroadKinds> broadKinds;

    MaterialFacets(JdbcClient db, Evaluation evaluation, ObjectProvider<BroadKinds> broadKinds) {
        this.db = db;
        this.evaluation = evaluation;
        this.broadKinds = broadKinds;
    }

    @GetMapping("/api/material-facets")
    Facets facets(CurrentAccount account) {
        var byMaterial = new LinkedHashMap<UUID, Builder>();
        if (evaluation.showsOrganization()) {
            // 한 자료의 여러 항목이 같은 값을 가지면 한 번만 준다. 항목 순서(먼저 나온 대상)대로 준다.
            for (var r : db.sql("""
                            select v.material_id, v.key as axis, coalesce(c.name, v.value_text) as name, p.name as parent
                            from info_values v
                            left join class_values c on c.id = v.class_value_id
                            left join class_values p on p.id = c.parent_id
                            left join items i on i.id = v.item_id
                            where v.account_id = :account and v.field = 'classification' and v.state = 'current'
                            order by i.mention_no nulls last, v.created_at
                            """).param("account", account.id()).query(ClassRow.class).list()) {
                var b = byMaterial.computeIfAbsent(r.materialId(), id -> new Builder());
                switch (r.axis()) {
                    case "kind" -> b.kinds.add(r.name());
                    case "topic" -> b.topics.add(r.name());
                    case "region" -> b.regions.add(new Region(r.name(), r.parent()));
                    default -> {
                    }
                }
            }
            for (var r : db.sql("""
                            select material_id, value_text as text from info_values
                            where account_id = :account and field = 'source_author' and state = 'current'
                                  and item_id is null and value_text <> ''
                            """).param("account", account.id()).query(TextRow.class).list()) {
                byMaterial.computeIfAbsent(r.materialId(), id -> new Builder()).source = r.text();
            }
        }
        // 링크의 사이트 주소는 저장한 원문이라 정리 값이 아니어도 준다.
        for (var r : db.sql("select id as material_id, url as text from materials where account_id = :account and url is not null")
                .param("account", account.id()).query(TextRow.class).list()) {
            var b = byMaterial.computeIfAbsent(r.materialId(), id -> new Builder());
            if (b.source == null) b.source = host(r.text());
        }
        if (evaluation.showsLinks()) {
            for (var r : db.sql("""
                            select i.material_id, l.target_id as id, s.name
                            from item_links l
                            join items i on i.id = l.item_id
                            left join target_summary s on s.target_id = l.target_id
                            where l.account_id = :account and l.status = 'linked'
                            order by i.mention_no
                            """).param("account", account.id()).query(RefRow.class).list()) {
                byMaterial.computeIfAbsent(r.materialId(), id -> new Builder()).targets.add(new Ref(r.id(), r.name()));
            }
        }
        for (var r : db.sql("""
                        select bm.material_id, b.id, b.name
                        from bundle_materials bm
                        join bundles b on b.id = bm.bundle_id
                        where bm.account_id = :account
                        order by bm.added_at
                        """).param("account", account.id()).query(RefRow.class).list()) {
            byMaterial.computeIfAbsent(r.materialId(), id -> new Builder()).bundles.add(new Ref(r.id(), r.name()));
        }
        var materials = new ArrayList<Facet>(byMaterial.size());
        for (Map.Entry<UUID, Builder> e : byMaterial.entrySet()) {
            var b = e.getValue();
            materials.add(new Facet(e.getKey(), b.kinds, b.topics, b.regions, b.source, b.targets, b.bundles));
        }
        var kinds = broadKinds.getIfAvailable();
        return new Facets(kinds == null ? List.of() : kinds.names(), materials);
    }

    /** 링크 주소의 사이트 이름(앞의 www.·m.은 뺀다). 읽을 수 없으면 null */
    static String host(String url) {
        try {
            var host = URI.create(url.strip()).getHost();
            if (host == null) return null;
            host = host.toLowerCase(Locale.ROOT);
            return host.startsWith("www.") ? host.substring(4) : host.startsWith("m.") ? host.substring(2) : host;
        } catch (IllegalArgumentException e) {
            return null;
        }
    }
}
