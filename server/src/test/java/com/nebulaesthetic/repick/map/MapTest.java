package com.nebulaesthetic.repick.map;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 장소 대상의 지도 정보(#65): 근거 수준별 종류, 사용자 값 보호, 위치 정보 충돌을 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class MapTest extends S1Test {

    static final String LINK = "https://map.naver.com/p/entry/place/1234567";

    String token;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        var email = "map-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    /** 장소 항목 하나. address가 있으면 원본에서 읽은 ‘주소’ 속성을 붙인다. */
    static String place(String name, String address) {
        var attributes = address == null ? "[]"
                : "[{\"name\": \"주소\", \"value\": \"" + address + "\", \"basis\": \"원본에서 읽음\"}]";
        return """
                {"material": {"page_kind": "상세/본문", "descriptive_title": "%1$s 소개", "summary": "요약",
                  "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [{"mention_no": 1, "legible_clues": [{"text": "%1$s 애월점", "location": "상단"}],
                   "target_name": "%1$s", "identity_unit": "애월점", "target_type": "장소", "status": "식별",
                   "supplement_needed": "불필요", "attributes": %2$s,
                   "classifications": [{"axis": "지역", "value": "제주", "basis": "원본에서 읽음"}], "reason": "이유"}]}
                """.formatted(name, attributes);
    }

    UUID save(String json, String text) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", text + "\n" + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    String onlyTarget() {
        var targets = (List<Map<String, Object>>) get("/api/targets", token).getBody().get("targets");
        assertThat(targets).hasSize(1);
        return (String) targets.get(0).get("id");
    }

    Map<String, Object> map(String target) {
        var res = get("/api/targets/" + target + "/map", token);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    Map<String, Object> current(String target) {
        return (Map<String, Object>) map(target).get("current");
    }

    List<Map<String, Object>> conflicts(String target) {
        return (List<Map<String, Object>>) map(target).get("conflicts");
    }

    ResponseEntity<Map> put(String target, Map<String, Object> body) {
        return http.put().uri("/api/targets/{id}/map", target).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(body).retrieve().toEntity(Map.class);
    }

    @Test
    void aNaverMapLinkInTheOriginalBecomesAConfirmedMapLink() {
        save(place("오름결 카페", null), "애월 바다 카페 " + LINK);
        var target = onlyTarget();

        assertThat(current(target)).containsEntry("kind", "map_link").containsEntry("url", LINK)
                .containsEntry("origin", "auto").containsEntry("placeName", "오름결 카페");
        assertThat(conflicts(target)).isEmpty();
    }

    @Test
    void aNameAloneOrAnUnrelatedLinkOnlyGivesASearchClue() {
        // 네이버 단축 주소·블로그 링크는 지도 링크로 보지 않는다(원본 자동 추가는 map.naver.com만).
        save(place("오름결 카페", null), "오름결 카페 후기 https://blog.naver.com/x/1 https://naver.me/abc");
        var target = onlyTarget();

        assertThat(current(target)).containsEntry("kind", "search_clue").containsEntry("url", null)
                .containsEntry("placeName", "오름결 카페").containsEntry("regionText", "제주")
                .containsEntry("evidence", "name").containsEntry("origin", "auto");
    }

    @Test
    void aMapLinkInAMaterialWithSeveralPlacesIsNotPinnedToAnyOfThem() {
        var two = place("오름결 카페", null).replace("\"reason\": \"이유\"}]",
                "\"reason\": \"이유\"}, {\"mention_no\": 2, \"legible_clues\": [{\"text\": \"한라 식당\", \"location\": \"하단\"}],"
                + " \"target_name\": \"한라 식당\", \"identity_unit\": \"\", \"target_type\": \"장소\", \"status\": \"식별\","
                + " \"supplement_needed\": \"불필요\", \"attributes\": [], \"classifications\": [], \"reason\": \"이유\"}]");
        save(two, "제주 맛집 두 곳 " + LINK);

        var targets = (List<Map<String, Object>>) get("/api/targets", token).getBody().get("targets");
        assertThat(targets).hasSize(2);
        for (var t : targets) {
            assertThat(current((String) t.get("id"))).containsEntry("kind", "search_clue");
        }
    }

    @Test
    void aNonPlaceTargetHasNoMapInfo() {
        save(place("오름결 텀블러", null).replace("\"장소\"", "\"상품\""), "텀블러 " + LINK);
        var target = onlyTarget();

        assertThat(map(target)).containsEntry("targetType", "product").containsEntry("current", null);
    }

    /** 같은 대상(이름·지점이 같음)으로 자동 연결되는 자료를 하나 더 저장한다. */
    UUID saveSame(String target, String json, String text) {
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점"));
        return save(json, text);
    }

    List<Map<String, Object>> reviewTasks(UUID material) {
        var materials = (List<Map<String, Object>>) get("/api/review", token).getBody().get("materials");
        return materials.stream()
                .filter(m -> ((Map<String, Object>) m.get("material")).get("id").equals(material.toString()))
                .findFirst().map(m -> (List<Map<String, Object>>) m.get("tasks")).orElse(List.of());
    }

    ResponseEntity<Map> decide(String target, Object mapId, String decision) {
        return http.post().uri("/api/targets/{id}/map/conflicts/{map}", target, mapId)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(Map.of("decision", decision))
                .retrieve().toEntity(Map.class);
    }

    @Test
    void aUserAddressIsNotOverwrittenAndADifferentNewAddressBecomesALocationConflict() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        assertThat(put(target, Map.of("address", "제주 제주시 애월읍 애월해안로 1")).getStatusCode().value()).isEqualTo(200);
        assertThat(current(target)).containsEntry("kind", "search_clue").containsEntry("origin", "user")
                .containsEntry("address", "제주 제주시 애월읍 애월해안로 1");

        var blog = saveSame(target, place("오름결 카페", "제주 서귀포시 안덕면 2"), "블로그 글");

        // 사용자 값은 그대로이고, 다른 주소는 충돌로 남아 ‘위치 정보 충돌’ 할 일이 된다.
        assertThat(onlyTarget()).isEqualTo(target);
        assertThat(current(target)).containsEntry("origin", "user").containsEntry("address", "제주 제주시 애월읍 애월해안로 1");
        assertThat(conflicts(target)).singleElement().satisfies(c -> assertThat(c)
                .containsEntry("address", "제주 서귀포시 안덕면 2").containsEntry("sourceMaterialId", blog.toString()));
        assertThat(reviewTasks(blog)).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("category", "confirm").containsEntry("kind", "map_conflict")
                .containsEntry("targetId", target));
    }

    @Test
    void keepingTheCurrentLocationIsNotAskedAgainForTheSameEvidence() {
        save(place("오름결 카페", null), "오름결 카페 " + LINK);
        var target = onlyTarget();
        var other = "https://map.naver.com/p/entry/place/7654321";
        var second = saveSame(target, place("오름결 카페", null), "다른 지도 " + other);
        var conflict = conflicts(target).get(0);
        assertThat(conflict).containsEntry("kind", "map_link").containsEntry("url", other);

        assertThat(decide(target, conflict.get("id"), "keep").getStatusCode().value()).isEqualTo(200);
        assertThat(current(target)).containsEntry("url", LINK);
        assertThat(conflicts(target)).isEmpty();
        assertThat(reviewTasks(second)).isEmpty();

        // 같은 근거가 다시 나와도(같은 링크의 새 자료) 다시 묻지 않는다.
        saveSame(target, place("오름결 카페", null), "또 그 지도 " + other);
        assertThat(conflicts(target)).isEmpty();
    }

    @Test
    void applyingTheNewLocationReplacesTheCurrentOneAndKeepsTheLinks() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        put(target, Map.of("address", "제주 제주시 애월읍 애월해안로 1"));
        saveSame(target, place("오름결 카페", null), "지도 " + LINK);
        var conflict = conflicts(target).get(0);

        assertThat(decide(target, conflict.get("id"), "apply").getBody().get("current"))
                .satisfies(c -> assertThat((Map<String, Object>) c).containsEntry("kind", "map_link")
                        .containsEntry("url", LINK).containsEntry("origin", "auto"));
        assertThat(conflicts(target)).isEmpty();
        // 지도 정보만 바뀌고 같은 대상 연결은 그대로다.
        assertThat((List<Map<String, Object>>) get("/api/targets", token).getBody().get("targets"))
                .singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 2));
        assertThat(decide(target, conflict.get("id"), "apply").getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void aStrongerAutomaticLinkReplacesAnAutomaticSearchClue() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        assertThat(current(target)).containsEntry("kind", "search_clue");

        saveSame(target, place("오름결 카페", null), "지도 " + LINK);

        assertThat(current(target)).containsEntry("kind", "map_link").containsEntry("url", LINK);
        assertThat(conflicts(target)).isEmpty();
    }

    @Test
    void reanalysisDoesNotOverwriteAUserLink() {
        var id = save(place("오름결 카페", null), "오름결 카페 " + LINK);
        var target = onlyTarget();
        var mine = "https://naver.me/xYz123";
        assertThat(put(target, Map.of("link", mine)).getBody().get("current"))
                .satisfies(c -> assertThat((Map<String, Object>) c).containsEntry("kind", "map_link")
                        .containsEntry("url", mine).containsEntry("origin", "user"));

        claude.thenRespond(place("오름결 카페", null));
        http.post().uri("/api/materials/{id}/reanalyze", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();
        runAllPendingJobs();

        // 견줄 수 없는 링크(사용자 단축 주소 vs 원본 링크)는 사용자 값을 지키고 충돌로 묻는다.
        assertThat(current(target)).containsEntry("url", mine).containsEntry("origin", "user");
        assertThat(conflicts(target)).singleElement().satisfies(c -> assertThat(c).containsEntry("url", LINK));
    }

    @Test
    void directInputAcceptsOnlyNaverMapLinksAndReadsCoordinates() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();

        assertThat(put(target, Map.of("link", "https://example.com/place/1")).getStatusCode().value()).isEqualTo(400);
        assertThat(put(target, Map.of("link", "nmap://place?lat=1&lng=2")).getStatusCode().value()).isEqualTo(400);
        assertThat(put(target, Map.of()).getStatusCode().value()).isEqualTo(400);
        assertThat(put(target, Map.of("address", "33.4625, 126.3093")).getBody().get("current"))
                .satisfies(c -> assertThat((Map<String, Object>) c).containsEntry("kind", "coordinate")
                        .containsEntry("lat", 33.4625).containsEntry("lng", 126.3093));
    }

    @Test
    void openingSearchingAndCopyingAreRecordedButNeverAsALocationCheck() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        for (var action : List.of("open_app", "open_web", "search", "copy")) {
            var res = http.post().uri("/api/map/events").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                    .body(Map.of("targetId", target, "action", action, "kind", "search_clue"))
                    .retrieve().toBodilessEntity();
            assertThat(res.getStatusCode().value()).isEqualTo(204);
        }
        var bad = http.post().uri("/api/map/events").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("targetId", target, "action", "location_confirmed")).retrieve().toBodilessEntity();
        assertThat(bad.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void theMaterialItemRowKnowsItsTargetHasMapInfo() {
        var id = save(place("오름결 카페", null), "오름결 카페 " + LINK);
        var product = save(place("오름결 텀블러", null).replace("\"장소\"", "\"상품\""), "텀블러");

        assertThat(link(id)).containsEntry("mapKind", "map_link");
        assertThat(link(product)).containsEntry("mapKind", null);
    }

    Map<String, Object> link(UUID material) {
        var org = (Map<String, Object>) get("/api/materials/" + material, token).getBody().get("organization");
        return (Map<String, Object>) ((List<Map<String, Object>>) org.get("items")).get(0).get("link");
    }

    @Test
    void aWeakerClueThatCannotBeComparedDoesNotQuestionAUserLink() {
        save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        put(target, Map.of("link", "https://naver.me/xYz123"));

        // 주소만 있는 새 근거는 링크와 견줄 수 없고 더 약하다: 묻지 않는다.
        saveSame(target, place("오름결 카페", "제주 서귀포시 안덕면 2"), "블로그 글");

        assertThat(current(target)).containsEntry("url", "https://naver.me/xYz123").containsEntry("origin", "user");
        assertThat(conflicts(target)).isEmpty();
    }

    @Test
    void deletingTheSourceMaterialDropsItsAutomaticLocationAndConflicts() {
        save(place("오름결 카페", null), "오름결 카페 " + LINK);
        var target = onlyTarget();
        var other = "https://map.naver.com/p/entry/place/7654321";
        var second = saveSame(target, place("오름결 카페", null), "다른 지도 " + other);
        var third = saveSame(target, place("오름결 카페", null), "그냥 후기");
        var first = UUID.fromString((String) current(target).get("sourceMaterialId"));
        assertThat(conflicts(target)).hasSize(1);

        // 미리보기: 지울 자료에서 나온 지도 정보가 빠진다.
        var preview = http.post().uri("/api/materials/delete-preview").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("ids", List.of(first, second))).retrieve().toEntity(Map.class).getBody();
        assertThat((List<Map<String, Object>>) preview.get("impacts")).singleElement().satisfies(i -> assertThat(i)
                .containsEntry("kind", "target_info")
                .satisfies(m -> assertThat((List<String>) m.get("fields")).contains("지도 정보")));

        http.post().uri("/api/materials/delete").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("ids", List.of(first, second))).retrieve().toBodilessEntity();

        // 근거가 사라진 자동 위치·충돌은 빠지고, 남은 자료로는 다시 만들지 않는다(이름만 있는 단서는 다음 정리 때).
        assertThat(current(target)).isNull();
        assertThat(conflicts(target)).isEmpty();
        assertThat(third).isNotNull();
    }

    @Test
    void deletingAMaterialKeepsAUserLocation() {
        var id = save(place("오름결 카페", null), "오름결 카페");
        var target = onlyTarget();
        saveSame(target, place("오름결 카페", null), "다른 후기");
        put(target, Map.of("address", "제주 제주시 애월읍 애월해안로 1"));

        http.post().uri("/api/materials/delete").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("ids", List.of(id))).retrieve().toBodilessEntity();

        assertThat(current(target)).containsEntry("origin", "user");
    }

    @Test
    void deletingTheCurrentSourceLetsTheRemainingConflictBecomeTheLocation() {
        save(place("오름결 카페", null), "오름결 카페 " + LINK);
        var target = onlyTarget();
        var other = "https://map.naver.com/p/entry/place/7654321";
        var second = saveSame(target, place("오름결 카페", null), "다른 지도 " + other);
        var first = UUID.fromString((String) current(target).get("sourceMaterialId"));

        http.post().uri("/api/materials/delete").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("ids", List.of(first))).retrieve().toBodilessEntity();

        // 견줄 지금 위치가 없으면 충돌이 아니다: 남은 근거가 지금 위치가 되고 할 일은 사라진다.
        assertThat(current(target)).containsEntry("url", other)
                .containsEntry("sourceMaterialId", second.toString());
        assertThat(conflicts(target)).isEmpty();
        assertThat(reviewTasks(second)).isEmpty();
    }
}
