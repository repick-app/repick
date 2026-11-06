package com.nebulaesthetic.repick.evaluation;

import com.fasterxml.jackson.databind.ObjectMapper;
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

    record Event(String type, Map<String, Object> payload, String evalCondition) {
    }

    List<Event> events(Object subject, String type) {
        return db.sql("""
                        select event_type, payload::text as payload, eval_condition from activity_events
                        where subject_id = :subject and event_type = :type order by id
                        """)
                .param("subject", subject.toString()).param("type", type)
                .query((rs, n) -> new Event(rs.getString(1), json(rs.getString(2)), rs.getString(3))).list();
    }

    static Map<String, Object> json(String text) {
        try {
            return new ObjectMapper().readValue(text, Map.class);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    Map<String, Object> decision(UUID material) {
        return events(item(material).get("id"), "link_decision").getFirst().payload();
    }

    List<Map<String, Object>> judgments(UUID material) {
        return (List<Map<String, Object>>) decision(material).get("judgments");
    }

    @Test
    void everyLinkDecisionAndTheUserResponseAreRecordedWithTheirEvidenceAndCondition() {
        evaluation.condition = Condition.WITH_LINKING;
        var first = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        var target = (String) link(first).get("targetId");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("모델명"));
        var auto = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("모델명"));
        var held = save(mention("나이키 에어 조던 1", "", "식별"));
        claude.thenJudge(Map.of(target, "보류"), "다름", List.of());
        var candidates = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        var separate = save(mention("나이키 에어 조던 1", "로우", "식별"));
        var unknown = save(mention("이름 모를 물건", "", "후보"));
        var heldItem = item(held).get("id");

        assertThat(events(item(first).get("id"), "link_decision")).singleElement().satisfies(e -> {
            assertThat(e.payload()).containsEntry("outcome", "new_target").containsEntry("judgments", List.of());
            assertThat(e.evalCondition()).isEqualTo("with_linking");
        });
        assertThat(decision(auto)).containsEntry("outcome", "auto_linked").containsEntry("identityUnit", "하이 OG");
        assertThat(judgments(auto)).singleElement().satisfies(j -> assertThat(j).containsEntry("targetId", target)
                .containsEntry("judgment", "same").containsEntry("decidingClues", List.of("모델명")));
        // 구분 단위가 빠진 ‘같음’은 보류다. 근거로 그 항목의 구분 단위(빈 값)가 함께 남는다.
        assertThat(decision(held)).containsEntry("outcome", "held").containsEntry("identityUnit", "");
        assertThat(judgments(held)).singleElement().satisfies(j -> assertThat(j).containsEntry("judgment", "same")
                .containsEntry("decidingClues", List.of()));
        assertThat(decision(candidates)).containsEntry("outcome", "candidates");
        assertThat(judgments(candidates)).extracting(j -> j.get("judgment")).contains("hold");
        assertThat(decision(separate)).containsEntry("outcome", "new_target");
        assertThat(judgments(separate)).extracting(j -> j.get("judgment")).containsOnly("different");
        assertThat(decision(unknown)).containsEntry("outcome", "no_match");

        http.post().uri("/api/items/{id}/link", heldItem).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("decision", "none")).retrieve().toBodilessEntity();
        assertThat(events(heldItem, "link_response")).singleElement().satisfies(e -> {
            assertThat(e.payload()).containsEntry("decision", "none")
                    .containsEntry("inputFingerprint", decision(held).get("inputFingerprint"));
            assertThat(e.evalCondition()).isEqualTo("with_linking");
        });
        assertThat(events(heldItem, "link_result")).singleElement().satisfies(e ->
                assertThat(e.payload()).containsEntry("result", "applied"));
    }

    List<Map<String, Object>> questions() {
        return (List<Map<String, Object>>) get("/api/suggestions", token).getBody().get("questions");
    }

    @Test
    void aSuggestionExposureIsRecordedWhenTheUserSeesItOncePerEvidenceAndAgainAfterAnAnswer() {
        evaluation.condition = Condition.AI_ORGANIZE;
        var first = save(spot("책방 무사"));
        save(spot("소리소문"));
        save(spot("만춘서점"));
        var id = db.sql("select id::text from suggestions where kind = 'purpose_question' and :m = any (material_ids)")
                .param("m", first).query(String.class).single();
        assertThat(events(id, "suggestion_shown")).isEmpty(); // 만들었을 때가 아니라 볼 때 남는다

        questions();
        questions(); // 같은 근거로 다시 열어도 한 번
        assertThat(events(id, "suggestion_shown")).singleElement().satisfies(e -> {
            assertThat(e.payload()).containsEntry("kind", "purpose_question");
            assertThat((List<?>) e.payload().get("materialIds")).hasSize(3);
            assertThat((List<Map<String, Object>>) e.payload().get("clues")).extracting(c -> c.get("name"))
                    .containsExactly("제주시");
            assertThat(e.evalCondition()).isEqualTo("ai_organize");
        });

        http.post().uri("/api/suggestions/{id}/answer", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("answer", "later")).retrieve().toBodilessEntity();
        questions(); // 보류한 제안을 다시 봤다
        assertThat(events(id, "suggestion_shown")).hasSize(2);
        save(spot("새 책방"));
        questions(); // 새 근거로 다시 보였다
        questions();

        assertThat(events(id, "suggestion_shown")).hasSize(3)
                .last().satisfies(e -> assertThat((List<?>) e.payload().get("materialIds")).hasSize(4));
        assertThat(events(id, "suggestion_response")).singleElement().satisfies(e -> {
            assertThat(e.payload()).containsEntry("answer", "later");
            assertThat(e.evalCondition()).isEqualTo("ai_organize");
        });

        // ‘맞아요 · 검토’로 답한 질문은 묶음을 만들 때까지 모음에 남지만 새로 묻는 것이 아니다(무응답으로 세지 않는다).
        http.post().uri("/api/suggestions/{id}/answer", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("answer", "review")).retrieve().toBodilessEntity();
        assertThat(questions()).extracting(q -> q.get("status")).contains("accepted");
        assertThat(events(id, "suggestion_shown")).hasSize(3);

        evaluation.condition = Condition.RAW_LIST;
        save(spot("또 다른 책방"));
        questions();
        assertThat(events(id, "suggestion_shown")).hasSize(3); // 보이지 않으면 노출이 아니다
    }

    @Test
    void eachMapActionIsADistinctRecordAndNoneOfThemMeansTheLocationWasConfirmed() {
        evaluation.condition = Condition.WITH_LINKING;
        var place = save(mention("카페 봄날", "애월점", "식별").replace("\"상품\"", "\"장소\""));
        var target = (String) link(place).get("targetId");

        for (var action : List.of("open_app", "open_failed", "open_web", "search", "copy")) {
            assertThat(http.post().uri("/api/map/events").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .body(Map.of("targetId", target, "action", action)).retrieve().toBodilessEntity()
                    .getStatusCode().value()).isEqualTo(204);
        }

        assertThat(db.sql("""
                        select event_type || ':' || eval_condition from activity_events where subject_id = :target
                        order by id
                        """).param("target", target).query(String.class).list())
                .containsExactly("map_open_app:with_linking", "map_open_failed:with_linking",
                        "map_open_web:with_linking", "map_search:with_linking", "map_copy:with_linking");
    }
}
