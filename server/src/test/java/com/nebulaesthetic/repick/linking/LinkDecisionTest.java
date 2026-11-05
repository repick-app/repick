package com.nebulaesthetic.repick.linking;

import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 연결 확인·수정(#58): 후보 응답, 해제·재연결, 확인 필요, 대상 삭제를 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class LinkDecisionTest extends LinkFixture {

    /** 신발 하나와 가방 하나가 함께 있는 자료 */
    static String shoeAndBag(String bag, String bagUnit) {
        var shoe = mention("뉴발란스 530", "화이트", "식별");
        var second = mention(bag, bagUnit, "식별");
        var mentionOf = second.substring(second.indexOf("{\"mention_no\""), second.lastIndexOf("]}"))
                .replace("\"mention_no\": 1", "\"mention_no\": 2").replace("\"value\": \"신발\"", "\"value\": \"가방\"");
        return shoe.substring(0, shoe.lastIndexOf("]}")) + ", " + mentionOf + "]}";
    }

    List<Map<String, Object>> items(UUID material) {
        var org = (Map<String, Object>) get("/api/materials/" + material, token).getBody().get("organization");
        return (List<Map<String, Object>>) org.get("items");
    }

    ResponseEntity<Map> decide(Object itemId, String decision, Object targetId, Boolean confirmed) {
        var body = new HashMap<String, Object>();
        body.put("decision", decision);
        if (targetId != null) body.put("targetId", targetId);
        if (confirmed != null) body.put("confirmed", confirmed);
        return http.post().uri("/api/items/{id}/link", itemId).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(body).retrieve().toEntity(Map.class);
    }

    ResponseEntity<Map> decide(Object itemId, String decision) {
        return decide(itemId, decision, null, null);
    }

    Map<String, Object> target(Object id) {
        return get("/api/targets/" + id, token).getBody();
    }

    @Test
    void relinkingOneItemChangesOnlyThatLinkAndItsRepresentativeValues() {
        var photo = save(shoeAndBag("르메르 크루아상 백", "스몰"));
        var other = save(mention("폴렌느 뉴메로 디즈", "스몰", "식별"));
        var shoe = items(photo).get(0);
        var bag = items(photo).get(1);
        var shoeTarget = ((Map<String, Object>) shoe.get("link")).get("targetId");
        var bagTarget = ((Map<String, Object>) bag.get("link")).get("targetId");
        var otherTarget = link(other).get("targetId");
        http.put().uri("/api/materials/{id}/memo", photo).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", "선물 후보")).retrieve().toBodilessEntity();

        var response = decide(bag.get("id"), "link", otherTarget, null);

        assertThat(response.getStatusCode().value()).isEqualTo(200);
        var after = items(photo);
        assertThat((Map<String, Object>) after.get(0).get("link")).containsEntry("targetId", shoeTarget)
                .containsEntry("origin", "auto");
        assertThat((Map<String, Object>) after.get(1).get("link")).containsEntry("targetId", otherTarget)
                .containsEntry("origin", "user").containsEntry("reason", "내가 연결").containsEntry("materialCount", 2);
        // 원본·메모·분류·같은 자료의 다른 항목은 그대로다.
        var detail = get("/api/materials/" + photo, token).getBody();
        assertThat(detail).containsEntry("memo", "선물 후보");
        assertThat((List<Map<String, Object>>) after.get(1).get("classifications")).extracting(c -> c.get("value"))
                .containsExactly("가방");
        // 빠진 대상에는 그 항목에서 온 대표 정보가 남지 않고, 연결된 자료가 없는 대상으로 남는다.
        var emptied = target(bagTarget);
        assertThat(emptied).containsEntry("name", null);
        assertThat((List<?>) ((Map<String, Object>) emptied.get("names")).get("values")).isEmpty();
        assertThat((List<?>) emptied.get("materials")).isEmpty();
        var list = get("/api/targets", token).getBody();
        assertThat((List<Map<String, Object>>) list.get("empty")).extracting(c -> c.get("id"))
                .containsExactly(bagTarget);
        assertThat((Map<String, Object>) target(otherTarget).get("names")).satisfies(n -> assertThat(
                (List<Map<String, Object>>) n.get("values")).extracting(v -> v.get("value"))
                .containsExactlyInAnyOrder("폴렌느 뉴메로 디즈", "르메르 크루아상 백"));
    }

    Map<String, Object> comparison(Object itemId) {
        return get("/api/items/" + itemId + "/link", token).getBody();
    }

    void reanalyze(UUID material, String json) {
        claude.thenRespond(json);
        http.post().uri("/api/materials/{id}/reanalyze", material).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();
        runAllPendingJobs();
    }

    long badge() {
        return ((Number) get("/api/review", token).getBody().get("badge")).longValue();
    }

    @Test
    void candidatesAreComparedAndCanBeDeferredOrRejectedWithoutComingBackOnTheSameEvidence() {
        var ids = twoTargets();
        claude.thenJudge(Map.of(ids.get(0), "같음", ids.get(1), "같음"), "다름", List.of("모델명"));
        var json = mention("나이키 에어 조던 1", "하이 OG", "식별");
        var material = save(json);
        var itemId = item(material).get("id");

        var compared = comparison(itemId);
        assertThat(compared).containsEntry("current", null).containsEntry("name", "나이키 에어 조던 1");
        assertThat((List<String>) compared.get("clues")).containsExactly("나이키 에어 조던 1 하이 OG");
        var candidates = (List<Map<String, Object>>) compared.get("candidates");
        assertThat(candidates).extracting(c -> c.get("targetId")).containsExactlyInAnyOrderElementsOf(ids);
        assertThat(candidates.get(0)).containsEntry("materialCount", 1).containsEntry("conflict", false);
        assertThat((List<String>) candidates.get(0).get("matches")).contains("모델명", "나이키 에어 조던 1", "하이 OG");

        // 나중에 확인: 배지에서 빠지고 목록에는 미룬 할 일로 남는다.
        assertThat(badge()).isEqualTo(1);
        assertThat(decide(itemId, "defer").getStatusCode().value()).isEqualTo(200);
        assertThat(badge()).isZero();
        assertThat(reviewTasks(material)).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("kind", "link_candidates").containsEntry("deferred", true));

        // 해당 없음: 후보가 모두 빠지고 미확인으로 남는다. 같은 근거로 다시 정리해도 다시 묻거나 새 대상을 만들지 않는다.
        assertThat(decide(itemId, "none").getStatusCode().value()).isEqualTo(200);
        assertThat(link(material)).containsEntry("state", "no_match");
        assertThat(reviewTasks(material)).isEmpty();
        claude.linkRequests.clear();
        reanalyze(material, json);
        assertThat(claude.linkRequests).isEmpty();
        assertThat(link(material)).containsEntry("state", "no_match");
        assertThat(targets()).hasSize(2);
        assertThat(decide(itemId, "none").getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void anUnlinkedItemIsNotRelinkedByReanalysisOnTheSameEvidence() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var json = mention("카페 봄날", "애월점", "식별");
        var material = save(json);
        assertThat(link(material)).containsEntry("state", "linked").containsEntry("targetId", target);

        assertThat(decide(item(material).get("id"), "unlink").getStatusCode().value()).isEqualTo(200);
        assertThat(link(material)).containsEntry("state", "no_match");

        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        reanalyze(material, json);
        assertThat(link(material)).containsEntry("state", "no_match");
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
    }

    @Test
    void anItemWithAUserLinkSurvivesAReanalysisThatNoLongerFindsIt() {
        var photo = save(shoeAndBag("르메르 크루아상 백", "스몰"));
        var other = save(mention("폴렌느 뉴메로 디즈", "스몰", "식별"));
        var bag = items(photo).get(1);
        decide(bag.get("id"), "link", link(other).get("targetId"), null);

        reanalyze(photo, mention("뉴발란스 530", "화이트", "식별"));

        assertThat(items(photo)).extracting(i -> i.get("id")).contains(bag.get("id"));
        assertThat((List<?>) target(link(other).get("targetId")).get("materials")).hasSize(2);
    }

    /** 링크 자료(페이지는 읽지 못한다). 링크 자료의 메모는 정리 입력에 들어가 메모를 바꾸면 새 근거가 된다. */
    UUID saveLink(String json) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new org.springframework.util.LinkedMultiValueMap<String, Object>();
        form.add("kind", "link");
        form.add("inputPath", "link_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("url", "http://127.0.0.1:9/" + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(org.springframework.http.MediaType.MULTIPART_FORM_DATA).body(form).retrieve()
                .toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    void memo(UUID material, String memo) {
        http.put().uri("/api/materials/{id}/memo", material).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", memo)).retrieve().toBodilessEntity();
    }

    @Test
    void aLinkedItemWithNewContraryEvidenceKeepsItsLinkButNeedsConfirmation() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var json = mention("카페 봄날", "애월점", "식별");
        var material = saveLink(json);
        var itemId = item(material).get("id");

        // 같은 근거로 다시 정리하면 다시 판단하지 않는다.
        claude.linkRequests.clear();
        reanalyze(material, json);
        assertThat(claude.linkRequests).isEmpty();

        // 새 근거(메모)로 다시 정리했더니 지금 대상과 다르다고 나왔다: 연결은 그대로, 확인 필요.
        memo(material, "애월 말고 성수에 있는 곳");
        claude.thenJudge(Map.of(target, "다름"), "다름", List.of());
        reanalyze(material, json);
        assertThat(link(material)).containsEntry("state", "linked").containsEntry("targetId", target)
                .containsEntry("needsConfirmation", true);
        assertThat(reviewTasks(material)).extracting(t -> t.get("kind")).containsExactly("link_needs_confirmation");
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("badge", "needs_confirmation")
                .containsEntry("materialCount", 2));
        // 평가 기록: 다시 본 판단과 근거가 남는다(사용자의 유지·해제 응답과 맞춰 본다).
        assertThat(db.sql("""
                        select payload->>'outcome' || ':' || (payload->'judgments'->0->>'judgment') from activity_events
                        where subject_id = :item and event_type = 'link_recheck'
                        """).param("item", itemId.toString()).query(String.class).list())
                .containsExactly("needs_confirmation:different");
        assertThat(comparison(itemId)).containsEntry("needsConfirmation", true)
                .satisfies(c -> assertThat((Map<String, Object>) c.get("current")).containsEntry("targetId", target));

        // 유지: 확인 필요가 풀리고, 같은 근거로 다시 묻지 않는다.
        // 지금 대상을 다시 고르는 것도 유지다(연결 행을 바꾸지 않는다).
        assertThat(decide(itemId, "link", target, null).getStatusCode().value()).isEqualTo(200);
        assertThat(link(material)).containsEntry("origin", "auto").containsEntry("needsConfirmation", false);
        assertThat(decide(itemId, "keep").getStatusCode().value()).isEqualTo(404);
        assertThat(link(material)).containsEntry("needsConfirmation", false);
        assertThat(reviewTasks(material)).isEmpty();
        claude.linkRequests.clear();
        reanalyze(material, json);
        assertThat(claude.linkRequests).isEmpty();
        assertThat(link(material)).containsEntry("needsConfirmation", false);
    }

    @Test
    void aConflictingIdentityUnitOnNewEvidenceAlsoNeedsConfirmation() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var material = saveLink(mention("카페 봄날", "애월점", "식별"));

        memo(material, "성수점이었다");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
        reanalyze(material, mention("카페 봄날", "성수점", "식별"));

        assertThat(link(material)).containsEntry("targetId", target).containsEntry("needsConfirmation", true);
        // 다른 대상에 연결하면 확인 필요도 함께 끝난다.
        var other = save(mention("카페 봄날 성수", "성수점", "식별"));
        assertThat(decide(item(material).get("id"), "link", link(other).get("targetId"), null)
                .getStatusCode().value()).isEqualTo(200);
        assertThat(link(material)).containsEntry("needsConfirmation", false)
                .containsEntry("targetId", link(other).get("targetId"));
    }

    @Test
    void pickingATargetWhoseIdentityUnitClashesShowsTheDifferenceAndNeedsASecondConfirmation() {
        var aewol = save(mention("카페 봄날", "애월점", "식별"));
        var aewolTarget = link(aewol).get("targetId");
        var seongsu = save(mention("카페 봄날", "성수점", "식별"));     // 기본 판단 다름 → 새 대상
        var itemId = item(seongsu).get("id");
        var before = link(seongsu).get("targetId");

        var picked = (Map<String, Object>) get("/api/items/" + itemId + "/link?target=" + aewolTarget, token)
                .getBody().get("picked");
        assertThat(picked).containsEntry("targetId", aewolTarget).containsEntry("name", "카페 봄날")
                .containsEntry("conflict", true);
        assertThat((List<String>) picked.get("matches")).containsExactly("카페 봄날");
        assertThat((List<String>) picked.get("differences")).containsExactly("구분 · 이 항목 성수점, 대상 애월점");

        var refused = decide(itemId, "link", aewolTarget, null);
        assertThat(refused.getStatusCode().value()).isEqualTo(409);
        assertThat(refused.getBody()).containsEntry("error", "link_conflict");
        assertThat(link(seongsu)).containsEntry("targetId", before);

        assertThat(decide(itemId, "link", aewolTarget, true).getStatusCode().value()).isEqualTo(200);
        assertThat(link(seongsu)).containsEntry("targetId", aewolTarget).containsEntry("origin", "user");
        // 응답과 처리 결과는 따로 남는다(한 번 더 확인이 필요했던 첫 시도는 그 이유로).
        assertThat(db.sql("""
                        select event_type || ':' || coalesce(payload->>'result', '') from activity_events
                        where subject_id = :item and event_type <> 'link_decision' order by id
                        """).param("item", itemId.toString()).query(String.class).list())
                .containsExactly("link_response:", "link_result:link_conflict", "link_response:", "link_result:applied");
    }

    int delete(Object targetId, String as) {
        return http.delete().uri("/api/targets/{id}", targetId).header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .retrieve().toBodilessEntity().getStatusCode().value();
    }

    @Test
    void deletingATargetUnlinksItsItemsKeepsTheMaterialsAndDoesNotRelinkOnTheSameEvidence() {
        var json = mention("책방 무사", "", "식별");
        var first = save(json);
        var target = link(first).get("targetId");
        claude.thenJudge(Map.of((String) target, "같음"), "다름", List.of("상호명"));
        var second = save(mention("책방 무사", "", "식별"));
        assertThat(link(second)).containsEntry("targetId", target);

        assertThat(delete(target, signUp())).isEqualTo(404);
        assertThat(delete(target, token)).isEqualTo(204);

        assertThat(get("/api/targets/" + target, token).getStatusCode().value()).isEqualTo(404);
        assertThat(targets()).isEmpty();
        assertThat((List<?>) get("/api/targets", token).getBody().get("empty")).isEmpty();
        assertThat(get("/api/materials/" + first, token).getStatusCode().value()).isEqualTo(200);
        assertThat(link(first)).containsEntry("state", "no_match");
        assertThat(link(second)).containsEntry("state", "no_match");

        assertThat(db.sql("select count(*) from activity_events where event_type = 'target_delete' and subject_id = :t")
                .param("t", target).query(Long.class).single()).isEqualTo(1);

        claude.linkRequests.clear();
        reanalyze(first, json);
        assertThat(claude.linkRequests).isEmpty();
        assertThat(link(first)).containsEntry("state", "no_match");
        assertThat(targets()).isEmpty();
        // 대상 삭제 기록이 있는 항목은 재분석이 그 항목을 찾지 못해도 남는다(같은 근거 억제 기록이 지워지지 않게).
        var itemId = item(first).get("id");
        reanalyze(first, mention("다른 가게", "", "식별"));
        assertThat(items(first)).extracting(i -> i.get("id")).contains(itemId);
    }

    @Test
    void anUnlinkedTargetIsSuppressedButOtherTargetsCanStillBeProposed() {
        save(mention("카페 봄날", "애월점", "식별"));
        var first = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(first, "같음"), "다름", List.of("지점명"));
        var json = mention("카페 봄날", "애월점", "식별");
        var material = save(json);
        save(mention("카페 봄날", "애월점", "식별"));            // 기본 판단 다름 → 두 번째 대상
        var second = targets().stream().map(t -> (String) t.get("id")).filter(id -> !id.equals(first)).findFirst()
                .orElseThrow();

        decide(item(material).get("id"), "unlink");
        claude.linkRequests.clear();
        claude.thenJudge(Map.of(second, "보류"), "다름", List.of());
        reanalyze(material, json);

        // 해제한 대상은 같은 근거로 다시 후보가 되지 않고, 다른 대상은 후보로 물을 수 있다.
        assertThat(claude.linkRequests).singleElement().satisfies(r -> assertThat(
                com.nebulaesthetic.repick.S1Test.FakeClaudeGateway.candidateKeys(r.text())).containsExactly(second));
        assertThat(link(material)).containsEntry("state", "candidates").containsEntry("candidateCount", 1);
    }
}
