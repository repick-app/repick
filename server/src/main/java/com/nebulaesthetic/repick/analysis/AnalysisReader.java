package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 자료 상세의 정리 내용과 처리 상태. 다른 모듈은 계정·자료 ID만 넘긴다. */
@Component
public class AnalysisReader {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;
    private final Evaluation evaluation;

    AnalysisReader(JdbcClient db, Evaluation evaluation) {
        this.db = db;
        this.evaluation = evaluation;
    }

    /**
     * 값과 근거 종류(original 원본에서 읽음 / inferred AI 추정 / searched 검색 근거 / user). 검색 근거면 링크가 있다.
     * locationBased: 사진의 촬영 위치를 써서 낸 값(‘위치 근거’).
     */
    public record Value(String key, String value, String basis, List<ClaudeGateway.EvidenceItem> evidence,
                        boolean locationBased) {
    }

    /** basis: original(자료에서 읽음) / user(단서 더하기로 사용자가 적음) */
    public record Clue(String text, String location, String basis) {
    }

    /** searchOutcome: 분석 B를 거쳤으면 search_no_candidates / search_failed / search_ambiguous / search_resolved */
    /**
     * 현재 적용값과 따로 보여 줄 값. state: proposed(재분석이 사용자 결정이 있는 칸에 낸 변경 제안) /
     * conflict(현재값과 충돌하는 값). field는 info_values.field 이름이다.
     */
    public record Proposal(UUID id, String field, String key, String value, String basis, String state,
                           List<ClaudeGateway.EvidenceItem> evidence) {
    }

    /**
     * 항목의 연결. state: linked(연결됨) / candidates(후보 확인 필요) / held(구분 단서 부족으로 보류) / no_match(미확인).
     * linked면 대상과 같은 대상의 자료 수, origin(auto·user), 짧은 이유가 있다. 아직 판단 전이거나 not_needed면 항목에 없다(null).
     * needsConfirmation: 연결된 항목에 반대 근거가 나와 연결을 유지한 채 확인을 기다린다.
     * mapKind: 연결된 대상의 지금 지도 정보 종류(map_link·coordinate·search_clue, 없으면 null) — 항목 줄의 ‘지도’ 바로가기.
     */
    public record Link(String state, UUID targetId, String targetName, Long materialCount, String origin,
                       String reason, int candidateCount, boolean needsConfirmation, String mapKind) {
    }

    public record Item(UUID id, int mentionNo, Value name, Value identityUnit, String targetType, String status,
                       String supplementNeeded, String searchOutcome, String reason, List<Value> attributes,
                       List<Value> classifications, List<Clue> clues, List<Proposal> proposals, Link link) {
    }

    /** classifications는 자료 전체 범위 분류다(사용자가 자료 전체 탭에서 붙인다). */
    public record Organization(Value descriptiveTitle, Value summary, String pageKind, List<Value> keywords,
                               List<Value> classifications, Value sourceTitle, Value sourceAuthor, Value sourceUrl,
                               List<Item> items, List<Proposal> proposals) {
    }

    /** processing / problem / done / waiting_budget. problem이면 실패 단계와 오류 분류가 있다. */
    public record Processing(String state, String errorStage, String errorClass) {
    }

    private record Row(UUID id, UUID itemId, String field, String key, String valueText, String basis, String state,
                       String evidence, boolean locationBased) {
    }

    private record ItemRow(UUID id, int mentionNo, String clues, String identification, String supplementNeeded,
                           String searchOutcome, String reason, String linkOutcome) {
    }

    private record LinkRow(UUID itemId, String status, UUID targetId, String origin, String detail, String name,
                           long materialCount, boolean needsConfirmation, String mapKind) {
    }

    public Processing processing(UUID materialId) {
        return db.sql("""
                        select processing_state as state, error_stage, error_class
                        from material_processing where material_id = :id
                        """)
                .param("id", materialId).query(Processing.class).single();
    }

    /**
     * 적용된 정리 내용이 없으면 null이다. 평가 조건에 따라 원본 목록이면 정리 내용 전체(null), AI 정리면 항목의 연결을 뺀다.
     */
    public Organization organization(UUID accountId, UUID materialId) {
        if (!evaluation.showsOrganization()) return null;
        var rows = db.sql("""
                        select id, item_id, field, key, value_text, basis, state, evidence::text as evidence,
                               location_based
                        from info_values
                        where account_id = :account and material_id = :material
                          and state in ('current', 'proposed', 'conflict')
                        order by created_at, value_text
                        """)
                .param("account", accountId).param("material", materialId).query(Row.class).list();
        if (rows.stream().noneMatch(r -> r.state().equals("current"))) return null;
        var byItem = new LinkedHashMap<UUID, List<Row>>();
        var material = new ArrayList<Row>();
        for (var row : rows) {
            if (row.itemId() == null) material.add(row);
            else byItem.computeIfAbsent(row.itemId(), k -> new ArrayList<>()).add(row);
        }
        var items = db.sql("""
                        select id, mention_no, clues::text as clues, identification, supplement_needed, search_outcome,
                               reason, link_outcome
                        from items where account_id = :account and material_id = :material order by mention_no
                        """)
                .param("account", accountId).param("material", materialId).query(ItemRow.class).list();
        var links = db.sql("""
                        select l.item_id, l.status, l.target_id, l.origin, l.detail::text as detail, s.name,
                               s.material_count, l.needs_confirmation, mi.kind as map_kind
                        from item_links l
                        join items i on i.id = l.item_id
                        join target_summary s on s.target_id = l.target_id
                        left join map_infos mi on mi.target_id = l.target_id and mi.state = 'current'
                        where l.account_id = :account and i.material_id = :material
                          and l.status in ('linked', 'candidate')
                        """)
                .param("account", accountId).param("material", materialId).query(LinkRow.class).list();
        var organizedItems = items.stream()
                .map(item -> {
                    var values = byItem.getOrDefault(item.id(), List.of());
                    return new Item(item.id(), item.mentionNo(), one(values, "target_name"),
                            one(values, "identity_unit"), text(one(values, "target_type")), item.identification(),
                            item.supplementNeeded(), item.searchOutcome(), item.reason(), all(values, "attribute"),
                            all(values, "classification"), clues(item.clues()), proposals(values),
                            !evaluation.showsLinks() ? null : link(item, links.stream().filter(l -> l.itemId().equals(item.id())).toList()));
                }).toList();
        return new Organization(one(material, "descriptive_title"), one(material, "summary"),
                text(one(material, "page_kind")), all(material, "keyword"), all(material, "classification"),
                one(material, "source_title"), one(material, "source_author"), one(material, "source_url"),
                organizedItems, proposals(material));
    }

    private static Link link(ItemRow item, List<LinkRow> rows) {
        var linked = rows.stream().filter(r -> r.status().equals("linked")).findFirst();
        if (linked.isPresent()) {
            var r = linked.get();
            return new Link("linked", r.targetId(), r.name(), r.materialCount(), r.origin(), reasonOf(r), 0,
                    r.needsConfirmation(), r.mapKind());
        }
        var candidates = (int) rows.stream().filter(r -> r.status().equals("candidate")).count();
        // 구분 단서가 빠진 보류는 후보가 있어도 보류로 보인다(후보 확인과 다른 할 일).
        if ("held".equals(item.linkOutcome())) return new Link("held", null, null, null, null, null, candidates, false, null);
        if (candidates > 0) return new Link("candidates", null, null, null, null, null, candidates, false, null);
        if (item.linkOutcome() == null) return null;
        return new Link("no_match", null, null, null, null, null, 0, false, null);
    }

    /** 확률 숫자 없이 짧게: ‘모델명·버전 일치로 자동 연결’, ‘처음 저장한 대상’, ‘내가 연결’ */
    private static String reasonOf(LinkRow r) {
        if ("user".equals(r.origin())) return "내가 연결";
        try {
            Map<String, Object> detail = JSON.readValue(r.detail(), new TypeReference<>() {
            });
            if ("new_target".equals(detail.get("reason"))) return "처음 저장한 대상";
            @SuppressWarnings("unchecked")
            var clues = (List<String>) detail.getOrDefault("deciding_clues", List.of());
            return clues.isEmpty() ? "자동 연결" : String.join("·", clues) + " 일치로 자동 연결";
        } catch (JsonProcessingException e) {
            return "자동 연결";
        }
    }

    private static Value one(List<Row> rows, String field) {
        return rows.stream().filter(r -> r.state().equals("current") && r.field().equals(field)).findFirst()
                .map(AnalysisReader::value).orElse(null);
    }

    private static List<Value> all(List<Row> rows, String field) {
        return rows.stream().filter(r -> r.state().equals("current") && r.field().equals(field))
                .map(AnalysisReader::value).toList();
    }

    private static List<Proposal> proposals(List<Row> rows) {
        return rows.stream().filter(r -> !r.state().equals("current"))
                .map(r -> new Proposal(r.id(), r.field(), r.key(), r.valueText(), r.basis(), r.state(),
                        evidence(r)))
                .toList();
    }

    private static Value value(Row r) {
        return new Value(r.key(), r.valueText(), r.basis(), evidence(r), r.locationBased());
    }

    private static List<ClaudeGateway.EvidenceItem> evidence(Row r) {
        try {
            return JSON.readValue(r.evidence(), new TypeReference<>() {
            });
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("broken evidence JSON on info value", e);
        }
    }

    private static String text(Value value) {
        return value == null ? null : value.value();
    }

    private static List<Clue> clues(String json) {
        try {
            List<Map<String, String>> raw = JSON.readValue(json, new TypeReference<>() {
            });
            return raw.stream().map(c -> new Clue(c.get("text"), c.get("location"),
                    "user".equals(c.get("basis")) ? "user" : "original")).toList();
        } catch (Exception e) {
            return List.of();
        }
    }
}
