package com.nebulaesthetic.repick.evaluation;

import com.nebulaesthetic.repick.evaluation.Evaluation.Condition;
import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** S1: 평가 조건별 검색·표시 차이와 평가 기록 */
@SuppressWarnings("unchecked")
class EvaluationTest extends LinkFixture {

    /** 원문에 ‘애월 바다’가 있고, 정리 결과에만 ‘카페 봄날’(항목 이름)과 키워드 ‘카페’가 있다. */
    UUID cafe() {
        claude.thenRespond(mention("카페 봄날", "애월점", "식별")
                .replace("\"keywords\": []", "\"keywords\": [\"카페\"]"));
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "애월 바다 보이는 곳");
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    Map<String, Object> search(String q) {
        return get("/api/search?q=" + q, token).getBody();
    }

    List<Object> foundIds(String q) {
        return ((List<Map<String, Object>>) search(q).get("materials")).stream().map(m -> m.get("id")).toList();
    }

    Map<String, Object> card(UUID id) {
        var list = (List<Map<String, Object>>) get("/api/materials", token).getBody().get("materials");
        return list.stream().filter(m -> m.get("id").equals(id.toString())).findFirst().orElseThrow();
    }

    @Test
    void rawListFindsOnlyByBasicSavedInfoAndShowsNoOrganization() {
        var id = cafe();
        evaluation.condition = Condition.RAW_LIST;

        assertThat(foundIds("카페봄날")).isEmpty();
        assertThat(foundIds("애월바다")).containsExactly(id.toString());
        assertThat((List<String>) search("x").get("scope")).doesNotContain("target_name", "keyword", "summary")
                .contains("text", "memo", "link_body");
        assertThat(card(id).get("title")).isNull();
        assertThat(get("/api/materials/" + id, token).getBody().get("organization")).isNull();
        assertThat((List<?>) get("/api/search/quick-terms", token).getBody().get("terms")).isEmpty();
        var conditions = get("/api/search/conditions", token).getBody();
        assertThat((List<?>) conditions.get("classes")).isEmpty();
        assertThat((List<?>) conditions.get("attributes")).isEmpty();

        evaluation.condition = Condition.AI_ORGANIZE;
        assertThat(foundIds("카페봄날")).containsExactly(id.toString());
        assertThat(card(id).get("title")).isEqualTo("카페 봄날 소개");
    }

    long badge() {
        return ((Number) get("/api/review", token).getBody().get("badge")).longValue();
    }

    @Test
    void aiOrganizeKeepsTheOrganizationButHidesEveryLink() {
        var first = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        var target = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(target, "보류"), "다름", List.of());
        var held = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        var heldItem = (String) item(held).get("id");
        evaluation.condition = Condition.AI_ORGANIZE;

        assertThat(item(first)).containsEntry("link", null)
                .satisfies(i -> assertThat((Map<String, Object>) i.get("name")).containsEntry("value", "나이키 에어 조던 1"));
        assertThat(targets()).isEmpty();
        assertThat(get("/api/targets/" + target, token).getStatusCode().value()).isEqualTo(404);
        assertThat(get("/api/items/" + heldItem + "/link", token).getStatusCode().value()).isEqualTo(404);
        assertThat(reviewTasks(held)).isEmpty();
        assertThat(badge()).isZero();
        assertThat(foundIds("에어조던")).contains(first.toString(), held.toString());

        evaluation.condition = Condition.WITH_LINKING;
        assertThat(link(first)).containsEntry("state", "linked");
        assertThat(targets()).hasSize(1);
        assertThat(reviewTasks(held)).extracting(t -> t.get("kind")).containsExactly("link_candidates");
        assertThat(badge()).isEqualTo(1);
    }

    /** 지역(제주시)이 붙은 대상 항목 하나짜리 정리 결과 */
    static String spot(String name) {
        return mention(name, "", "식별").replace("{\"axis\": \"종류\", \"value\": \"신발\", \"basis\": \"추정\"}",
                "{\"axis\": \"지역\", \"value\": \"제주시\", \"basis\": \"추정\"}");
    }

    @Test
    void rawListShowsNoBundleSuggestionsOrConfirmTasks() {
        var first = save(spot("책방 무사"));
        save(spot("소리소문"));
        save(spot("만춘서점"));
        claude.thenJudge(Map.of((String) link(first).get("targetId"), "보류"), "다름", List.of());
        var held = save(mention("책방 무사", "", "식별"));
        assertThat((List<?>) get("/api/suggestions", token).getBody().get("questions")).hasSize(1);
        assertThat(reviewTasks(held)).isNotEmpty();

        evaluation.condition = Condition.RAW_LIST;

        assertThat((List<?>) get("/api/suggestions", token).getBody().get("questions")).isEmpty();
        assertThat(reviewTasks(held)).isEmpty();
        assertThat(badge()).isZero();
    }
}
