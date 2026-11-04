package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.databind.DeserializationFeature;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;

import java.util.List;
import java.util.Map;

/** 분석 A 결과(스키마 v1)와 DB 값으로의 대응. 스키마 밖 값이 오면 schema_violation이다. */
record OrganizeOutput(Material material, List<Mention> mentions) {

    static final String SCHEMA_VERSION = "v1-2026-11-01";

    record Material(String pageKind, String descriptiveTitle, String summary, List<String> keywords, Source source,
                    List<String> unreadableRegions) {
    }

    record Source(String title, String authorOrChannel, String url) {
    }

    record Mention(int mentionNo, List<Clue> legibleClues, String targetName, String identityUnit, String targetType,
                   String status, String supplementNeeded, List<Labeled> attributes, List<Classification> classifications,
                   String reason) {
    }

    record Clue(String text, String location) {
    }

    record Labeled(String name, String value, String basis) {
    }

    record Classification(String axis, String value, String basis) {
    }

    static final Map<String, String> STATUS = Map.of(
            "식별", "identified", "후보", "candidate", "판단 불가", "undeterminable", "해당 없음", "not_needed");
    static final Map<String, String> SUPPLEMENT = Map.of(
            "불필요", "none", "단서 부족", "missing_clues", "단서 충돌", "conflicting_clues", "판독 어려움", "hard_to_read");
    static final Map<String, String> TARGET_TYPE = Map.of(
            "장소", "place", "상품", "product", "콘텐츠", "content", "일반 정보", "general", "기타", "other");
    static final Map<String, String> BASIS = Map.of("원본에서 읽음", "original", "추정", "inferred");
    static final Map<String, String> AXIS = Map.of("종류", "kind", "주제", "topic", "지역", "region");
    static final List<String> PAGE_KINDS = List.of("목록/검색", "상세/본문", "기타");

    private static final ObjectMapper JSON = new ObjectMapper()
            .setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
            .configure(DeserializationFeature.FAIL_ON_NULL_FOR_PRIMITIVES, true);

    static class Invalid extends Exception {
        Invalid(String message, Throwable cause) {
            super(message, cause);
        }
    }

    static OrganizeOutput parse(String json) throws Invalid {
        OrganizeOutput out;
        try {
            out = JSON.readValue(json, OrganizeOutput.class);
        } catch (Exception e) {
            throw new Invalid("output does not match schema " + SCHEMA_VERSION, e);
        }
        var m = out.material();
        require(m != null && m.descriptiveTitle() != null && m.summary() != null && m.keywords() != null
                && PAGE_KINDS.contains(m.pageKind()) && out.mentions() != null, "material");
        for (var mention : out.mentions()) {
            require(STATUS.containsKey(mention.status()) && SUPPLEMENT.containsKey(mention.supplementNeeded())
                    && TARGET_TYPE.containsKey(mention.targetType()), "mention " + mention.mentionNo());
            for (var a : nonNull(mention.attributes())) require(BASIS.containsKey(a.basis()), "attribute basis");
            for (var c : nonNull(mention.classifications())) {
                require(BASIS.containsKey(c.basis()) && AXIS.containsKey(c.axis()), "classification");
            }
        }
        return out;
    }

    static <T> List<T> nonNull(List<T> list) {
        return list == null ? List.of() : list;
    }

    private static void require(boolean ok, String what) throws Invalid {
        if (!ok) throw new Invalid("invalid " + what, null);
    }
}
