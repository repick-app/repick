package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;

import static org.assertj.core.api.Assertions.assertThat;

/** 묶음(#61): 직접 만들기·담기·빼기·삭제, 중복 없음, 자료 삭제 연동을 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class BundleTest extends LinkFixture {

    ResponseEntity<Map> send(String method, String path, Object body) {
        return http.method(org.springframework.http.HttpMethod.valueOf(method)).uri(path)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(body == null ? Map.of() : body).retrieve().toEntity(Map.class);
    }

    String create(String name, Object... materials) {
        var res = send("POST", "/api/bundles", Map.of("name", name, "materialIds", List.of(materials)));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return (String) res.getBody().get("id");
    }

    List<Map<String, Object>> bundles() {
        return (List<Map<String, Object>>) get("/api/bundles", token).getBody().get("bundles");
    }

    @Test
    void aBundleIsCreatedWithOnlyANameAndListedEvenWhenEmpty() {
        var id = create("  제주 여행  ");

        assertThat(bundles()).singleElement().satisfies(b -> assertThat(b)
                .containsEntry("id", id).containsEntry("name", "제주 여행").containsEntry("materialCount", 0));
        assertThat(send("POST", "/api/bundles", Map.of("name", "  ")).getStatusCode().value()).isEqualTo(400);
    }

    Map<String, Object> detail(String bundle) {
        return get("/api/bundles/" + bundle, token).getBody();
    }

    List<Object> materialIds(String bundle) {
        return ((List<Map<String, Object>>) detail(bundle).get("materials")).stream().map(m -> m.get("id")).toList();
    }

    Map<String, Object> add(String bundle, Object... ids) {
        return send("POST", "/api/bundles/" + bundle + "/materials", Map.of("ids", List.of(ids))).getBody();
    }

    @Test
    void addingMaterialsSkipsOnesAlreadyInTheBundleAndTheChoicesSayHowManyAreAlreadyThere() {
        var a = save(FakeClaudeGateway.defaultJson("메모"));
        var b = save(FakeClaudeGateway.defaultJson("메모"));
        var c = save(FakeClaudeGateway.defaultJson("메모"));
        var trip = create("제주 여행", a, b);
        var gifts = create("선물 후보");

        var choices = send("POST", "/api/bundles/choices", Map.of("ids", List.of(a, b, c))).getBody();
        assertThat(choices).containsEntry("count", 3);
        assertThat((List<Map<String, Object>>) choices.get("bundles")).extracting(m -> m.get("name"), m -> m.get("alreadyIn"))
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple("제주 여행", 2),
                        org.assertj.core.groups.Tuple.tuple("선물 후보", 0));

        assertThat(add(trip, a, b, c)).containsEntry("added", 1);
        assertThat(add(trip, a, b, c)).containsEntry("added", 0);
        assertThat(materialIds(trip)).containsExactlyInAnyOrder(a.toString(), b.toString(), c.toString());
        // 한 자료가 여러 묶음에 들어간다.
        assertThat(add(gifts, a)).containsEntry("added", 1);
        assertThat(detail(gifts)).containsEntry("name", "선물 후보");
        assertThat(bundles()).extracting(m -> m.get("materialCount")).containsExactlyInAnyOrder(3, 1);
    }

    @Test
    void onlyTheChosenMaterialGoesInNotOtherMaterialsOfTheSameTarget() {
        var first = save(place("책방 무사", "", "서점", "조용함"));
        var target = (String) link(first).get("targetId");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
        var second = save(mention("책방 무사", "", "식별"));
        assertThat(link(second)).containsEntry("targetId", target);

        var bundle = create("서점");
        add(bundle, first);

        assertThat(materialIds(bundle)).containsExactly(first.toString());
    }

    @Test
    void anotherAccountsBundleAndMaterialsAreOutOfReach() {
        var mine = save(FakeClaudeGateway.defaultJson("메모"));
        var bundle = create("제주 여행");
        var other = signUp();
        var theirs = save(FakeClaudeGateway.defaultJson("메모"), other);

        assertThat(get("/api/bundles/" + bundle, other).getStatusCode().value()).isEqualTo(404);
        assertThat(add(bundle, theirs, mine)).containsEntry("added", 1);
        assertThat(materialIds(bundle)).containsExactly(mine.toString());
    }

    @Test
    void renamingRemovingAndDeletingTouchOnlyTheBundle() {
        var a = save(place("책방 무사", "", "서점", "조용함"));
        var target = (String) link(a).get("targetId");
        var b = save(FakeClaudeGateway.defaultJson("메모"));
        var trip = create("제주 여행", a, b);
        var gifts = create("선물 후보", a);

        assertThat(send("PUT", "/api/bundles/" + trip + "/name", Map.of("name", "제주 여행 (11월)")).getStatusCode().value())
                .isEqualTo(204);
        assertThat(send("PUT", "/api/bundles/" + trip + "/name", Map.of("name", "")).getStatusCode().value())
                .isEqualTo(400);
        assertThat(detail(trip)).containsEntry("name", "제주 여행 (11월)");

        assertThat(send("POST", "/api/bundles/" + trip + "/materials/remove", Map.of("ids", List.of(a)))
                .getStatusCode().value()).isEqualTo(204);
        assertThat(materialIds(trip)).containsExactly(b.toString());
        assertThat(materialIds(gifts)).containsExactly(a.toString());

        assertThat(send("DELETE", "/api/bundles/" + trip, null).getStatusCode().value()).isEqualTo(204);
        assertThat(get("/api/bundles/" + trip, token).getStatusCode().value()).isEqualTo(404);
        assertThat(get("/api/materials/" + b, token).getStatusCode().value()).isEqualTo(200);
        assertThat(materialIds(gifts)).containsExactly(a.toString());
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("id", target)
                .containsEntry("materialCount", 1));
        // 이미 지운 묶음을 다시 지우면 404다.
        assertThat(send("DELETE", "/api/bundles/" + trip, null).getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void openingABundleMovesItUpAndCountsHowOftenItIsOpened() {
        var older = create("제주 여행");
        clock.advance(java.time.Duration.ofMinutes(1));
        var newer = create("선물 후보");
        assertThat(bundles()).extracting(m -> m.get("id")).containsExactly(newer, older);

        clock.advance(java.time.Duration.ofMinutes(1));
        send("POST", "/api/bundles/" + older + "/opened", null);
        send("POST", "/api/bundles/" + older + "/opened", null);

        assertThat(bundles()).extracting(m -> m.get("id"), m -> m.get("openCount"))
                .containsExactly(org.assertj.core.groups.Tuple.tuple(older, 2),
                        org.assertj.core.groups.Tuple.tuple(newer, 0));
    }

    @Test
    void aMaterialKnowsWhichBundlesItIsIn() {
        var a = save(FakeClaudeGateway.defaultJson("메모"));
        var trip = create("제주 여행", a);
        create("빈 묶음");

        assertThat((List<Map<String, Object>>) get("/api/materials/" + a + "/bundles", token).getBody().get("bundles"))
                .singleElement().satisfies(b -> assertThat(b).containsEntry("id", trip).containsEntry("name", "제주 여행"));
    }

    @Test
    void deletingAMaterialTakesItOutOfEveryBundleAndThePreviewNamesThem() {
        var a = save(FakeClaudeGateway.defaultJson("메모"));
        var b = save(FakeClaudeGateway.defaultJson("메모"));
        var trip = create("제주 여행", a, b);
        var gifts = create("선물 후보", a);
        create("빈 묶음");

        var impacts = (List<Map<String, Object>>) send("POST", "/api/materials/delete-preview", Map.of("ids", List.of(a)))
                .getBody().get("impacts");
        assertThat(impacts).extracting(m -> m.get("kind"), m -> m.get("id"), m -> m.get("name"))
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple("bundle", trip, "제주 여행"),
                        org.assertj.core.groups.Tuple.tuple("bundle", gifts, "선물 후보"));

        assertThat(send("POST", "/api/materials/delete", Map.of("ids", List.of(a))).getStatusCode().value()).isEqualTo(204);

        assertThat(materialIds(trip)).containsExactly(b.toString());
        assertThat(materialIds(gifts)).isEmpty();
        assertThat(bundles()).hasSize(3);
    }
}
