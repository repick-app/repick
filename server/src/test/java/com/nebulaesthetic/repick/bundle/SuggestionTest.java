package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 묶음 제안(#62): 목적 질문·추가 후보를 HTTP로만 확인한다. 제안은 정리 결과 적용 뒤에 만들어진다. */
@SuppressWarnings("unchecked")
class SuggestionTest extends LinkFixture {

    @org.springframework.beans.factory.annotation.Autowired
    BundleSuggestions suggestions;

    ResponseEntity<Map> send(String method, String path, Object body) {
        return http.method(org.springframework.http.HttpMethod.valueOf(method)).uri(path)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(body == null ? Map.of() : body).retrieve().toEntity(Map.class);
    }

    /** 지역·주제가 붙은 대상 항목 하나짜리 정리 결과 */
    static String spot(String name, String region, String topic) {
        return mention(name, "", "식별").replace(
                "[{\"axis\": \"종류\", \"value\": \"신발\", \"basis\": \"추정\"}]",
                "[{\"axis\": \"지역\", \"value\": \"%s\", \"basis\": \"추정\"}, {\"axis\": \"주제\", \"value\": \"%s\", \"basis\": \"추정\"}]"
                        .formatted(region, topic));
    }

    Map<String, Object> suggestions() {
        return get("/api/suggestions", token).getBody();
    }

    List<Map<String, Object>> questions() {
        return (List<Map<String, Object>>) suggestions().get("questions");
    }

    @Test
    void resavingTheSameTargetDoesNotAskButDifferentTargetsSharingAClueDo() {
        var first = save(spot("책방 무사", "제주시", "서점"));
        var target = (String) link(first).get("targetId");
        for (int i = 0; i < 3; i++) {
            claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
            save(spot("책방 무사", "제주시", "서점"));
        }
        assertThat(questions()).isEmpty();

        var second = save(spot("소리소문", "제주시", "서점"));
        assertThat(questions()).isEmpty();
        var third = save(spot("만춘서점", "제주시", "카페"));

        assertThat(questions()).singleElement().satisfies(q -> {
            assertThat(q).containsEntry("status", "shown").containsEntry("materialCount", 6);
            assertThat((List<Map<String, Object>>) q.get("clues")).extracting(c -> c.get("name"))
                    .containsExactly("제주시");
        });
    }

    /** 서로 다른 대상 셋이 같은 지역(제주시)을 공유한다. 목적 질문 ID를 돌려준다. */
    String askAboutJeju(String topic) {
        save(spot("책방 무사 " + topic, "제주시", topic));
        save(spot("소리소문 " + topic, "제주시", topic));
        save(spot("만춘서점 " + topic, "제주시", topic));
        return (String) questions().stream().filter(q -> ((List<Map<String, Object>>) q.get("clues")).stream()
                .anyMatch(c -> c.get("name").equals("제주시"))).findFirst().orElseThrow().get("id");
    }

    Map<String, Object> answer(String id, String answer) {
        var res = send("POST", "/api/suggestions/" + id + "/answer", Map.of("answer", answer));
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    List<Map<String, Object>> bundles() {
        return (List<Map<String, Object>>) get("/api/bundles", token).getBody().get("bundles");
    }

    @Test
    void reviewRecordsThePurposeAndReturnsTheReviewDataWithoutMakingABundle() {
        var id = askAboutJeju("서점");

        var review = answer(id, "review");

        assertThat(review).containsEntry("status", "accepted").containsEntry("purpose", "제주시 · 서점")
                .containsEntry("suggestedName", "제주시 서점");
        assertThat((List<?>) review.get("materials")).hasSize(3);
        assertThat(bundles()).isEmpty();
        // 검토 중인 질문은 제안 모음에 남아 다시 열 수 있다.
        assertThat(questions()).singleElement().satisfies(q -> assertThat(q).containsEntry("status", "accepted"));
    }

    @Test
    void confirmOnlyRecordsThePurposeAndNeverAsksAgainForThatClue() {
        var id = askAboutJeju("서점");

        assertThat(answer(id, "confirm")).containsEntry("status", "confirmed_only").containsEntry("purpose", "제주시 · 서점");
        assertThat(bundles()).isEmpty();
        assertThat(questions()).isEmpty();
        // 새 자료가 생겨도 확인한 목적의 단서로는 다시 묻지 않는다.
        save(spot("새 책방", "제주시", "서점"));
        assertThat(questions()).isEmpty();
        assertThat(send("POST", "/api/suggestions/" + id + "/answer", Map.of("answer", "reject")).getStatusCode().value())
                .isEqualTo(409);
    }

    @Test
    void laterKeepsTheQuestionAsDeferredAndNoAnswerChangesNothing() {
        var id = askAboutJeju("서점");
        assertThat(questions()).singleElement().satisfies(q -> assertThat(q).containsEntry("status", "shown"));

        answer(id, "later");

        assertThat(questions()).singleElement().satisfies(q -> assertThat(q)
                .containsEntry("id", id).containsEntry("status", "deferred"));
        // 다시 계산해도(주기 점검) 보류는 그대로다.
        suggestions.refreshAll();
        assertThat(questions()).singleElement().satisfies(q -> assertThat(q).containsEntry("status", "deferred"));
        assertThat(answer(id, "review")).containsEntry("status", "accepted");
    }

    @Test
    void rejectingHidesTheQuestionAndCountsItAsDismissed() {
        var id = askAboutJeju("서점");

        assertThat(answer(id, "reject")).containsEntry("status", "rejected");

        assertThat(questions()).isEmpty();
        assertThat(suggestions()).containsEntry("dismissed", 1);
        assertThat(send("POST", "/api/suggestions/" + id + "/answer", Map.of("answer", "maybe")).getStatusCode().value())
                .isEqualTo(400);
    }

    Map<String, Object> review() {
        return get("/api/review", token).getBody();
    }

    @Test
    void creatingFromTheReviewMakesTheBundleAndItsMaterialsInOneTransaction() {
        var id = askAboutJeju("서점");
        var review = answer(id, "review");
        var evidence = ((List<Map<String, Object>>) review.get("materials")).stream().map(m -> m.get("id")).toList();
        var other = save(FakeClaudeGateway.defaultJson("메모"));

        // 실패: 아무 묶음도 생기지 않고 제안은 그대로이며 확인할 내용의 처리 문제에 나온다.
        db.sql("""
                create or replace function pg_temp_fail() returns trigger language plpgsql as $$
                begin raise exception 'scripted bundle failure'; end $$""").update();
        db.sql("create trigger suggestion_test_fail before insert on bundle_materials for each row execute function pg_temp_fail()")
                .update();
        var body = Map.of("name", "제주 책방", "materialIds", List.of(evidence.get(0), evidence.get(1), other.toString()));
        try {
            var failed = send("POST", "/api/suggestions/" + id + "/bundle", body);
            assertThat(failed.getStatusCode().value()).isEqualTo(500);
            assertThat(failed.getBody()).containsEntry("error", "suggestion_apply_failed");
        } finally {
            db.sql("drop trigger suggestion_test_fail on bundle_materials").update();
            db.sql("drop function pg_temp_fail()").update();
        }
        assertThat(bundles()).isEmpty();
        assertThat(questions()).singleElement().satisfies(q -> assertThat(q)
                .containsEntry("status", "accepted").containsEntry("applyFailed", true));
        assertThat(review()).containsEntry("suggestionProblems", 1);

        // 다시 시도: 고른 근거 자료만 담긴다(근거가 아닌 자료는 건너뛴다).
        var created = send("POST", "/api/suggestions/" + id + "/bundle", body);
        assertThat(created.getStatusCode().value()).isEqualTo(201);
        var bundle = (String) created.getBody().get("id");
        var detail = get("/api/bundles/" + bundle, token).getBody();
        assertThat(detail).containsEntry("name", "제주 책방").containsEntry("origin", "suggestion");
        assertThat(((List<Map<String, Object>>) detail.get("materials")).stream().map(m -> m.get("id")).toList())
                .containsExactlyInAnyOrder(evidence.get(0), evidence.get(1));
        assertThat(questions()).isEmpty();
        assertThat(review()).containsEntry("suggestionProblems", 0);
        // 한 번 만든 제안으로 다시 만들 수 없다.
        assertThat(send("POST", "/api/suggestions/" + id + "/bundle", body).getStatusCode().value()).isEqualTo(409);
    }

    @Test
    void aQuestionMustBeReviewedBeforeABundleIsMade() {
        var id = askAboutJeju("서점");
        var evidence = ((List<Map<String, Object>>) get("/api/suggestions/" + id, token).getBody().get("materials"))
                .stream().map(m -> m.get("id")).toList();

        assertThat(send("POST", "/api/suggestions/" + id + "/bundle", Map.of("name", "제주", "materialIds", evidence))
                .getStatusCode().value()).isEqualTo(409);
        answer(id, "review");
        assertThat(send("POST", "/api/suggestions/" + id + "/bundle", Map.of("name", " ", "materialIds", evidence))
                .getStatusCode().value()).isEqualTo(400);
        assertThat(review()).containsEntry("suggestionProblems", 0);
        assertThat(bundles()).isEmpty();
    }

    @Test
    void existingReviewKindsStillAppearNextToSuggestionProblems() {
        var id = askAboutJeju("서점");
        // 준비한 실패가 먼저 쓰여 정리가 멈춘다(뒤에 준비한 응답은 쓰이지 않는다).
        claude.thenFail(com.nebulaesthetic.repick.analysis.ClaudeGateway.ErrorClass.PERMANENT);
        var broken = save(FakeClaudeGateway.defaultJson("메모"));
        answer(id, "review");
        db.sql("update suggestions set apply_error = 'scripted' where id = cast(:id as uuid)").param("id", id).update();

        assertThat(review()).containsEntry("suggestionProblems", 1);
        assertThat(reviewTasks(broken)).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("category", "problem").containsEntry("kind", "processing_failed"));
    }

    List<Map<String, Object>> candidates(String bundle) {
        return (List<Map<String, Object>>) get("/api/bundles/" + bundle + "/candidates", token).getBody().get("candidates");
    }

    static List<Object> candidateIds(List<Map<String, Object>> candidates) {
        return candidates.stream().map(c -> ((Map<String, Object>) c.get("material")).get("id")).toList();
    }

    /** 제주시 서점 자료 둘을 직접 담은 묶음 */
    String jejuBundle() {
        var a = save(spot("책방 무사", "제주시", "서점"));
        var b = save(spot("소리소문", "제주시", "서점"));
        var res = send("POST", "/api/bundles", Map.of("name", "제주 책방", "materialIds", List.of(a, b)));
        clock.advance(java.time.Duration.ofMinutes(1));
        return (String) res.getBody().get("id");
    }

    @Test
    void onlyTheChosenCandidatesGoIntoTheBundleAndTheOthersStayCandidates() {
        var bundle = jejuBundle();
        var older = save(spot("오래된 메모", "부산", "바다"));
        var first = save(spot("만춘서점", "제주시", "카페"));
        var second = save(spot("서귀포 책방", "서귀포시", "서점"));

        var shown = candidates(bundle);
        assertThat(candidateIds(shown)).containsExactlyInAnyOrder(first.toString(), second.toString());
        assertThat(shown).filteredOn(c -> ((Map<String, Object>) c.get("material")).get("id").equals(first.toString()))
                .singleElement().satisfies(c -> assertThat((List<Map<String, Object>>) c.get("clues"))
                        .extracting(x -> x.get("name")).contains("제주시"));
        assertThat((List<Map<String, Object>>) suggestions().get("additions")).singleElement()
                .satisfies(g -> assertThat(g).containsEntry("bundleId", bundle).containsEntry("count", 2));

        var added = send("POST", "/api/bundles/" + bundle + "/candidates", Map.of("ids", List.of(first)));
        assertThat(added.getBody()).containsEntry("added", 1);

        var detail = get("/api/bundles/" + bundle, token).getBody();
        assertThat(((List<Map<String, Object>>) detail.get("materials")).stream().map(m -> m.get("id")).toList())
                .contains(first.toString()).doesNotContain(second.toString(), older.toString());
        assertThat(candidateIds(candidates(bundle))).containsExactly(second.toString());
        suggestions.refreshAll();
        assertThat(candidateIds(candidates(bundle))).containsExactly(second.toString());
    }

    @Test
    void dismissedAndRemovedCandidatesAreNotSuggestedAgainOnTheSameEvidence() {
        var bundle = jejuBundle();
        var dismissed = save(spot("만춘서점", "제주시", "카페"));
        var kept = save(spot("서귀포 책방", "서귀포시", "서점"));

        send("POST", "/api/bundles/" + bundle + "/candidates/dismiss", Map.of("ids", List.of(dismissed)));
        assertThat(candidateIds(candidates(bundle))).containsExactly(kept.toString());

        send("POST", "/api/bundles/" + bundle + "/candidates", Map.of("ids", List.of(kept)));
        send("POST", "/api/bundles/" + bundle + "/materials/remove", Map.of("ids", List.of(kept)));
        suggestions.refreshAll();
        assertThat(candidates(bundle)).isEmpty();
    }

    @Test
    void aRejectedQuestionComesBackOnlyWithNewEvidence() {
        var id = askAboutJeju("서점");
        answer(id, "reject");
        suggestions.refreshAll();
        assertThat(questions()).isEmpty();

        // 새 자료가 생기면 근거 자료 집합이 바뀌어 새 지문이다.
        save(spot("새 책방", "제주시", "서점"));

        assertThat(questions()).singleElement().satisfies(q -> {
            assertThat(q.get("id")).isNotEqualTo(id);
            assertThat(q).containsEntry("status", "shown").containsEntry("materialCount", 4);
        });
    }

    @Test
    void deletingABundleMadeFromAQuestionDoesNotAskAgainOnTheSameEvidence() {
        var id = askAboutJeju("서점");
        var evidence = ((List<Map<String, Object>>) answer(id, "review").get("materials")).stream().map(m -> m.get("id")).toList();
        var bundle = (String) send("POST", "/api/suggestions/" + id + "/bundle",
                Map.of("name", "제주 책방", "materialIds", evidence)).getBody().get("id");

        assertThat(send("DELETE", "/api/bundles/" + bundle, null).getStatusCode().value()).isEqualTo(204);
        suggestions.refreshAll();
        assertThat(questions()).isEmpty();

        save(spot("새 책방", "제주시", "서점"));
        assertThat(questions()).singleElement().satisfies(q -> assertThat(q).containsEntry("materialCount", 4));
    }

    /** 보완 사진(#59)으로 표시한다: 원래 항목을 다시 알아보는 데 쓰는 사진이라 제안 근거가 아니다. */
    void markAsSupplementOf(UUID photo, UUID original) {
        db.sql("update materials set supplement_for_item_id = cast(:item as uuid) where id = :id")
                .param("item", item(original).get("id")).param("id", photo).update();
    }

    @Test
    void supplementPhotosNeitherCountTowardAQuestionNorBecomeCandidates() {
        var a = save(spot("책방 무사", "제주시", "서점"));
        var b = save(spot("소리소문", "제주시", "서점"));
        var photo = save(spot("만춘서점", "제주시", "서점"));
        markAsSupplementOf(photo, a);
        suggestions.refreshAll();
        assertThat(questions()).isEmpty();

        var bundle = (String) send("POST", "/api/bundles", Map.of("name", "제주 책방", "materialIds", List.of(a, b)))
                .getBody().get("id");
        clock.advance(java.time.Duration.ofMinutes(1));
        var other = save(spot("서귀포 책방", "서귀포시", "서점"));
        var supplement = save(spot("서귀포 서점", "서귀포시", "서점"));
        markAsSupplementOf(supplement, a);
        suggestions.refreshAll();

        assertThat(candidateIds(candidates(bundle))).containsExactly(other.toString());
    }

    @Test
    void losingEvidenceIsNotNewEvidenceSoARejectedQuestionStaysAway() {
        var first = save(spot("책방 무사", "제주시", "서점"));
        var id = askAboutJeju("서점");
        answer(id, "reject");

        assertThat(send("POST", "/api/materials/delete", Map.of("ids", List.of(first))).getStatusCode().value())
                .isEqualTo(204);
        suggestions.refreshAll();

        assertThat(questions()).isEmpty();
    }

    @Test
    void rejectingAfterAFailedMakeClearsTheProblem() {
        var id = askAboutJeju("서점");
        answer(id, "review");
        db.sql("update suggestions set apply_error = 'scripted' where id = cast(:id as uuid)").param("id", id).update();
        assertThat(review()).containsEntry("suggestionProblems", 1);

        answer(id, "reject");

        assertThat(review()).containsEntry("suggestionProblems", 0);
    }

    @Test
    void oneMaterialAboutSeveralTargetsCountsOnce() {
        var one = spot("책방 무사", "제주시", "서점");
        var mention = one.substring(one.indexOf("{\"mention_no\""), one.lastIndexOf("]}"));
        var three = one.replace(mention, String.join(", ", mention,
                mention.replace("\"mention_no\": 1", "\"mention_no\": 2").replace("책방 무사", "소리소문"),
                mention.replace("\"mention_no\": 1", "\"mention_no\": 3").replace("책방 무사", "만춘서점")));
        save(three);
        save(spot("새 책방", "제주시", "서점"));

        assertThat(targets()).hasSize(4);
        assertThat(questions()).isEmpty();
    }
}
