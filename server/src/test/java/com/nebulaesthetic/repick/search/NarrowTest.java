package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.LinkedMultiValueMap;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class NarrowTest extends S1Test {

    @Autowired
    JdbcClient db;

    String token;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        var email = "narrow-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    /** 항목 하나: 이름과 [종류, 지역] 분류 */
    static String mention(int no, String name, String kind, String region) {
        return """
                {"mention_no": %d, "legible_clues": [], "target_name": "%s", "identity_unit": "", "target_type": "장소",
                 "status": "식별", "supplement_needed": "불필요", "attributes": [],
                 "classifications": [{"axis": "종류", "value": "%s", "basis": "추정"},
                                     {"axis": "지역", "value": "%s", "basis": "추정"}],
                 "reason": ""}
                """.formatted(no, name, kind, region);
    }

    static String organized(String... mentions) {
        return """
                {"material": {"page_kind": "기타", "descriptive_title": "정리", "summary": "요약", "keywords": [],
                  "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [%s]}
                """.formatted(String.join(",", mentions));
    }

    UUID organizedText(String text, String json) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-03T01:00:00Z");
        form.add("text", text);
        var res = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        runAllPendingJobs();
        return id;
    }

    @SuppressWarnings("unchecked")
    List<Map<String, Object>> classes() {
        return (List<Map<String, Object>>) get("/api/search/conditions", token).getBody().get("classes");
    }

    /** 이름으로 분류값 조건을 만든다 */
    Map<String, Object> cls(String name) {
        var found = classes().stream().filter(c -> name.equals(c.get("name"))).toList();
        assertThat(found).as("분류값 %s", name).hasSize(1);
        return Map.of("type", "class", "id", found.getFirst().get("id"));
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> narrow(Map<String, Object> body) {
        var res = http.post().uri("/api/search/narrow").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).body(body).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    @SuppressWarnings("unchecked")
    static List<Object> ids(Object hits) {
        return new ArrayList<>(((List<Map<String, Object>>) hits).stream().map(h -> h.get("id")).toList());
    }

    @Test
    @SuppressWarnings("unchecked")
    void contentConditionsMustAllHoldOnOneItemAndSplitMatchesAreSetAside() {
        var cafeOnly = organizedText("애월 카페", organized(mention(1, "카페 봄날", "카페", "제주")));
        var mixed = organizedText("여행 메모", organized(
                mention(1, "카페 바다", "카페", "제주"), mention(2, "책방 골목", "서점", "서울")));

        var jejuBookstore = narrow(Map.of("conditions", List.of(cls("제주특별자치도"), cls("서점"))));
        assertThat(ids(jejuBookstore.get("materials"))).isEmpty();
        assertThat(ids(jejuBookstore.get("excluded"))).containsExactly(mixed.toString());

        var jejuCafe = narrow(Map.of("conditions", List.of(cls("제주특별자치도"), cls("카페"))));
        assertThat(ids(jejuCafe.get("materials"))).containsExactlyInAnyOrder(cafeOnly.toString(), mixed.toString());
        var mixedHit = ((List<Map<String, Object>>) jejuCafe.get("materials")).stream()
                .filter(h -> h.get("id").equals(mixed.toString())).findFirst().orElseThrow();
        assertThat(mixedHit.get("conditionMatch")).isEqualTo(
                Map.of("item", "카페 바다", "values", List.of("제주특별자치도", "카페")));
        assertThat(ids(jejuCafe.get("excluded"))).isEmpty();
    }

    @Test
    void anUpperRegionFindsLowerRegionsAndNoLevelBelowWhatWasReadIsMade() {
        var aewol = organizedText("애월", organized(mention(1, "카페 봄날", "카페", "제주 애월")));
        var seogwipo = organizedText("서귀포", organized(mention(1, "카페 섬", "카페", "제주 서귀포")));
        var noRegion = organizedText("지역 없음", organized("""
                {"mention_no": 1, "legible_clues": [], "target_name": "카페 무명", "identity_unit": "",
                 "target_type": "장소", "status": "식별", "supplement_needed": "불필요", "attributes": [],
                 "classifications": [{"axis": "종류", "value": "카페", "basis": "추정"}], "reason": ""}
                """));

        var byName = new HashMap<Object, Map<String, Object>>();
        for (var c : classes()) byName.put(c.get("name"), c);
        assertThat(byName).doesNotContainKey("애월").doesNotContainKey("제주 애월");
        assertThat(byName.get("서귀포시")).containsEntry("parentId", byName.get("제주특별자치도").get("id"));
        assertThat(byName.get("제주특별자치도")).containsEntry("axis", "region").containsEntry("materials", 2);
        assertThat(byName.get("카페")).containsEntry("axis", "kind").containsEntry("materials", 3);

        var jeju = narrow(Map.of("conditions", List.of(cls("제주특별자치도"))));
        assertThat(ids(jeju.get("materials"))).containsExactlyInAnyOrder(aewol.toString(), seogwipo.toString());
        // 근거에는 실제로 맞은 값(하위 지역)을 보인다.
        @SuppressWarnings("unchecked")
        var seogwipoHit = ((List<Map<String, Object>>) jeju.get("materials")).stream()
                .filter(h -> h.get("id").equals(seogwipo.toString())).findFirst().orElseThrow();
        assertThat(seogwipoHit.get("conditionMatch"))
                .isEqualTo(Map.of("item", "카페 섬", "values", List.of("제주특별자치도 › 서귀포시")));
        assertThat(ids(narrow(Map.of("conditions", List.of(cls("서귀포시")))).get("materials")))
                .containsExactly(seogwipo.toString());
        // 지역을 고르지 않으면 지역 없는 자료도 빠지지 않는다.
        assertThat(ids(narrow(Map.of("conditions", List.of(cls("카페")))).get("materials")))
                .containsExactlyInAnyOrder(aewol.toString(), seogwipo.toString(), noRegion.toString());
    }

    @Test
    void attributeFormatAndSavedTimeConditionsCombineWithTheSearchTerm() {
        var menu = organizedText("한라봉 메모", organized("""
                {"mention_no": 1, "legible_clues": [], "target_name": "카페 봄날", "identity_unit": "",
                 "target_type": "장소", "status": "식별", "supplement_needed": "불필요",
                 "attributes": [{"name": "대표 메뉴", "value": "한라봉 에이드", "basis": "원본에서 읽음"}],
                 "classifications": [], "reason": ""}
                """));
        organizedText("다른 메모", organized(mention(1, "책방", "서점", "서울")));

        @SuppressWarnings("unchecked")
        var attributes = (List<Map<String, Object>>) get("/api/search/conditions", token).getBody().get("attributes");
        assertThat(attributes).contains(Map.of("name", "대표 메뉴", "value", "한라봉 에이드", "materials", 1));

        var attribute = Map.<String, Object>of("type", "attribute", "name", "대표 메뉴", "value", "한라봉 에이드");
        var both = narrow(Map.of("query", "봄날", "kinds", List.of("text"), "conditions", List.of(attribute)));
        assertThat(ids(both.get("materials"))).containsExactly(menu.toString());
        @SuppressWarnings("unchecked")
        var hit = ((List<Map<String, Object>>) both.get("materials")).getFirst();
        assertThat(hit.get("conditionMatch")).isEqualTo(Map.of("item", "카페 봄날", "values", List.of("대표 메뉴: 한라봉 에이드")));
        assertThat(hit.get("match")).isNotNull(); // 일반 검색어 근거도 함께

        assertThat(ids(narrow(Map.of("kinds", List.of("link"), "conditions", List.of(attribute))).get("materials")))
                .isEmpty();
        assertThat(ids(narrow(Map.of("savedFrom", "2026-11-04T00:00:00Z", "conditions", List.of(attribute)))
                .get("materials"))).isEmpty();
        assertThat(ids(narrow(Map.of("savedTo", "2026-11-04T00:00:00Z", "conditions", List.of(attribute)))
                .get("materials"))).containsExactly(menu.toString());
    }

    @Test
    void anAmbiguousDistrictNameIsNotPinnedToOneProvince() {
        organizedText("고성", organized(mention(1, "바다 횟집", "식당", "고성")));
        organizedText("서울 중구", organized(mention(1, "골목 식당", "식당", "서울 중구")));

        var byName = new HashMap<Object, Map<String, Object>>();
        for (var c : classes()) byName.put(c.get("name"), c);
        // 고성군은 강원·경남에 다 있어 시·도를 모르면 정하지 않는다.
        assertThat(byName).containsKey("고성").doesNotContainKey("고성군");
        assertThat(byName.get("고성")).containsEntry("parentId", null);
        // 시·도를 알면 그 안의 중구로 정한다.
        assertThat(byName.get("중구")).containsEntry("parentId", byName.get("서울특별시").get("id"));
    }

    @Test
    void aValueForTheWholeMaterialAppliesToEveryItem() {
        var mixed = organizedText("여행 메모", organized(
                mention(1, "카페 바다", "카페", "제주"), mention(2, "책방 골목", "서점", "서울")));
        // 자료 전체 범위 값은 정리 수정(#56)에서 생긴다. 여기서는 직접 넣는다.
        var topic = UUID.randomUUID();
        var account = db.sql("select account_id from materials where id = :id").param("id", mixed).query(UUID.class)
                .single();
        db.sql("""
                        insert into class_values (id, account_id, axis, name, name_norm, created_by, created_at)
                        values (:id, :account, 'topic', '여행', '여행', 'user', now())
                        """).param("id", topic).param("account", account).update();
        db.sql("""
                        insert into info_values (id, account_id, material_id, field, key, value_text, value_norm,
                                                 class_value_id, basis, state, created_at)
                        values (gen_random_uuid(), :account, :material, 'classification', 'topic', '여행', '여행',
                                :class, 'user', 'current', now())
                        """).param("account", account).param("material", mixed).param("class", topic).update();

        var result = narrow(Map.of("conditions", List.of(cls("여행"), cls("서점"))));

        assertThat(ids(result.get("materials"))).containsExactly(mixed.toString());
        assertThat(ids(result.get("excluded"))).isEmpty();
    }

    @Test
    void anInvalidConditionIsRejected() {
        var res = http.post().uri("/api/search/narrow").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.APPLICATION_JSON).body(Map.of("conditions", List.of(Map.of("type", "class"))))
                .retrieve().toEntity(Map.class);

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "narrow_invalid");
    }
}
