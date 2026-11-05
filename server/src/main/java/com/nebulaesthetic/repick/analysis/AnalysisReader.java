package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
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

    AnalysisReader(JdbcClient db) {
        this.db = db;
    }

    /** 값과 근거 종류(original 원본에서 읽음 / inferred AI 추정 / searched 검색 근거 / user). 검색 근거면 링크가 있다. */
    public record Value(String key, String value, String basis, List<ClaudeGateway.EvidenceItem> evidence) {
    }

    public record Clue(String text, String location) {
    }

    /** searchOutcome: 분석 B를 거쳤으면 search_no_candidates / search_failed / search_ambiguous / search_resolved */
    /**
     * 현재 적용값과 따로 보여 줄 값. state: proposed(재분석이 사용자 결정이 있는 칸에 낸 변경 제안) /
     * conflict(현재값과 충돌하는 값). field는 info_values.field 이름이다.
     */
    public record Proposal(UUID id, String field, String key, String value, String basis, String state,
                           List<ClaudeGateway.EvidenceItem> evidence) {
    }

    public record Item(UUID id, int mentionNo, Value name, Value identityUnit, String targetType, String status,
                       String supplementNeeded, String searchOutcome, String reason, List<Value> attributes,
                       List<Value> classifications, List<Clue> clues, List<Proposal> proposals) {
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
                       String evidence) {
    }

    private record ItemRow(UUID id, int mentionNo, String clues, String identification, String supplementNeeded,
                           String searchOutcome, String reason) {
    }

    public Processing processing(UUID materialId) {
        return db.sql("""
                        select processing_state as state, error_stage, error_class
                        from material_processing where material_id = :id
                        """)
                .param("id", materialId).query(Processing.class).single();
    }

    /** 적용된 정리 내용이 없으면 null이다. */
    public Organization organization(UUID accountId, UUID materialId) {
        var rows = db.sql("""
                        select id, item_id, field, key, value_text, basis, state, evidence::text as evidence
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
                               reason
                        from items where account_id = :account and material_id = :material order by mention_no
                        """)
                .param("account", accountId).param("material", materialId).query(ItemRow.class).list().stream()
                .map(item -> {
                    var values = byItem.getOrDefault(item.id(), List.of());
                    return new Item(item.id(), item.mentionNo(), one(values, "target_name"),
                            one(values, "identity_unit"), text(one(values, "target_type")), item.identification(),
                            item.supplementNeeded(), item.searchOutcome(), item.reason(), all(values, "attribute"),
                            all(values, "classification"), clues(item.clues()), proposals(values));
                }).toList();
        return new Organization(one(material, "descriptive_title"), one(material, "summary"),
                text(one(material, "page_kind")), all(material, "keyword"), all(material, "classification"),
                one(material, "source_title"), one(material, "source_author"), one(material, "source_url"), items,
                proposals(material));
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
        return new Value(r.key(), r.valueText(), r.basis(), evidence(r));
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
            return raw.stream().map(c -> new Clue(c.get("text"), c.get("location"))).toList();
        } catch (Exception e) {
            return List.of();
        }
    }
}
