package com.nebulaesthetic.repick.share;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 공유 페이지의 지도 정보(#66): 토글 반영, 오류 확정 시 즉시 숨김, 갱신 실패 뒤에도 숨김 유지. HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class ShareMapTest extends LinkFixture {

    static final String LINK = "https://map.naver.com/p/entry/place/1234567";
    /** 지도 블록의 링크(자료 본문에도 같은 주소가 글로 있어 링크로 찾는다) */
    static final String HREF = "href=\"" + LINK + "\"";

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

    UUID saveText(String json, String text) {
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

    ResponseEntity<Map> send(String method, String path, Object body) {
        var req = http.method(HttpMethod.valueOf(method)).uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (body != null) req = req.contentType(MediaType.APPLICATION_JSON).body(body);
        return req.retrieve().toEntity(Map.class);
    }

    static Map<String, Object> selection(List<UUID> ids, boolean map) {
        return new HashMap<>(Map.of("materialIds", ids, "includeAi", false, "includeMemo", false, "includeMap", map));
    }

    Map<String, Object> preview(String target, Map<String, Object> selection) {
        var res = send("POST", "/api/targets/" + target + "/share/preview", selection);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    ResponseEntity<Map> commit(String method, String target, Map<String, Object> selection, String fingerprint) {
        var body = new HashMap<>(selection);
        body.put("fingerprint", fingerprint);
        return send(method, "/api/targets/" + target + "/share", body);
    }

    String share(String target, Map<String, Object> selection) {
        var res = commit("POST", target, selection, (String) preview(target, selection).get("fingerprint"));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return (String) res.getBody().get("url");
    }

    ResponseEntity<Map> refresh(String target, Map<String, Object> selection) {
        return commit("PUT", target, selection, (String) preview(target, selection).get("fingerprint"));
    }

    Map<String, Object> page(String target) {
        return (Map<String, Object>) send("GET", "/api/targets/" + target + "/share", null).getBody().get("page");
    }

    String open(String url) {
        var res = http.get().uri(URI.create(url).getPath()).retrieve().toEntity(String.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    String targetOf(UUID material) {
        return (String) link(material).get("targetId");
    }

    ResponseEntity<Map> editMap(String target, Map<String, Object> body) {
        return send("PUT", "/api/targets/" + target + "/map", body);
    }

    List<Object> changeKinds(String target) {
        return ((List<Map<String, Object>>) page(target).get("changes")).stream().map(c -> c.get("kind")).toList();
    }

    @Test
    void theMapToggleIsOffByDefaultAndShowsTheSameMapInThePreviewAndOnTheWeb() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페 " + LINK);
        var target = targetOf(cafe);

        // 고르는 화면에서 공개될 지도 정보를 미리 본다.
        var options = send("GET", "/api/targets/" + target + "/share/options", null).getBody();
        assertThat((Map<String, Object>) options.get("map")).containsEntry("kind", "map_link").containsEntry("url", LINK);

        // 토글을 켜지 않으면(#66 전 앱처럼 필드를 보내지 않아도) 지도 정보는 공개되지 않는다.
        var off = new HashMap<String, Object>(Map.of("materialIds", List.of(cafe), "includeAi", false, "includeMemo", false));
        var offContent = (Map<String, Object>) preview(target, off).get("content");
        assertThat(offContent).containsEntry("includeMap", false).containsEntry("map", null);
        var url = share(target, off);
        assertThat(open(url)).doesNotContain(HREF, "네이버 지도에서 보기");
        send("DELETE", "/api/targets/" + target + "/share", null);

        // 켜면 미리보기와 받는 사람 페이지에 같은 지도 정보와 근거 구분, 열기·웹 지도·복사가 있다.
        var on = selection(List.of(cafe), true);
        var content = (Map<String, Object>) preview(target, on).get("content");
        var map = (Map<String, Object>) content.get("map");
        assertThat(map).containsEntry("kind", "map_link").containsEntry("url", LINK)
                .containsEntry("placeName", "오름결 카페");
        var html = open(share(target, on));
        ShareTest.assertShowsEverything(html, content);
        assertThat(html).contains("오름결 카페", "공유한 사람이 확인한 지도 링크", "네이버 지도에서 보기", "웹 지도", "이름·주소 복사",
                HREF);
        assertThat((Map<String, Object>) ((Map<String, Object>) page(target).get("content")).get("map"))
                .isEqualTo(map);
    }

    @Test
    void aSearchClueIsSharedAsASearchNotAsAConfirmedPlace() {
        var cafe = saveText(place("오름결 카페", "제주 제주시 애월읍 애월해안로 1"), "애월 바다 카페");
        var target = targetOf(cafe);

        var html = open(share(target, selection(List.of(cafe), true)));

        assertThat(html).contains("제주 제주시 애월읍 애월해안로 1", "지도에서 검색", "정확한 지점 모름")
                .doesNotContain("네이버 지도에서 보기", "확인한 지도 링크");
        // 앱 열기는 공식 검색 Scheme이고, 공유 토큰이 든 주소를 appname으로 넘기지 않는다.
        assertThat(html).contains("nmap://search?query=").doesNotContain("%2Fs%2F");
    }

    @Test
    void editingTheSharedMapHidesItAtOnceAndOnlyARefreshShowsTheFixedOne() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페 " + LINK);
        var target = targetOf(cafe);
        var url = share(target, selection(List.of(cafe), true));
        assertThat(open(url)).contains(HREF);

        // 다른 지점의 지도였다고 고친다: 같은 트랜잭션에서 받는 사람 화면의 지도 정보만 숨고, 자료는 그대로다.
        assertThat(editMap(target, Map.of("address", "제주 제주시 한림읍 협재리 2")).getStatusCode().value()).isEqualTo(200);
        var html = open(url);
        assertThat(html).doesNotContain(HREF, "협재리", "네이버 지도에서 보기").contains("애월 바다 카페", "공유한 자료 1");
        var owner = page(target);
        assertThat(owner).containsEntry("mapHidden", true);
        assertThat((Map<String, Object>) owner.get("content")).containsEntry("map", null);
        assertThat(changeKinds(target)).contains("map");

        // 갱신 미리보기를 거쳐 고친 지도 정보가 다시 공개된다.
        assertThat(refresh(target, selection(List.of(cafe), true)).getStatusCode().value()).isEqualTo(200);
        assertThat(open(url)).contains("협재리", "지도에서 검색").doesNotContain(HREF);
        assertThat(page(target)).containsEntry("mapHidden", false);
        assertThat(changeKinds(target)).doesNotContain("map");
    }

    @Test
    void correctingTheLocationAlsoHidesAnOlderLocationTheShareStillShows() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페");
        var target = targetOf(cafe);
        var url = share(target, selection(List.of(cafe), true));
        assertThat(open(url)).contains("지도에서 검색");
        // 새 자료의 지도 링크가 이름뿐인 위치를 자동으로 바꾼다. 공유는 갱신 전까지 이전 위치를 보인다.
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var second = saveText(place("오름결 카페", null), "지도 " + LINK);
        assertThat(targetOf(second)).isEqualTo(target);
        assertThat(open(url)).contains("지도에서 검색");

        // 위치를 고치면 공개 중인 이전 위치도 믿을 수 없으니 함께 숨는다.
        editMap(target, Map.of("address", "제주 제주시 한림읍 협재리 2"));
        assertThat(open(url)).doesNotContain("지도에서 검색", "협재리").contains("애월 바다 카페");
        assertThat(page(target)).containsEntry("mapHidden", true);
    }

    @Test
    void applyingALocationConflictHidesTheSharedMapButKeepingItDoesNot() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페");
        var target = targetOf(cafe);
        editMap(target, Map.of("address", "제주 제주시 애월읍 애월해안로 1"));
        // 같은 대상의 새 자료가 다른 주소를 가리켜 위치 정보 충돌이 둘 생긴다.
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var second = saveText(place("오름결 카페", "제주 서귀포시 중문 3"), "중문 카페");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var third = saveText(place("오름결 카페", "제주 제주시 조천읍 4"), "조천 카페");
        assertThat(targetOf(second)).isEqualTo(target);
        assertThat(targetOf(third)).isEqualTo(target);
        var conflicts = (List<Map<String, Object>>) get("/api/targets/" + target + "/map", token).getBody().get("conflicts");
        assertThat(conflicts).hasSize(2);
        var url = share(target, selection(List.of(cafe), true));
        assertThat(open(url)).contains("애월해안로 1");

        // ‘지금 위치 유지’는 오류 확정이 아니다.
        send("POST", "/api/targets/" + target + "/map/conflicts/" + conflicts.get(0).get("id"), Map.of("decision", "keep"));
        assertThat(open(url)).contains("애월해안로 1");

        // ‘새 위치로 바꾸기’는 지금 공개 중인 위치가 잘못됐다는 확정이다.
        send("POST", "/api/targets/" + target + "/map/conflicts/" + conflicts.get(1).get("id"), Map.of("decision", "apply"));
        assertThat(open(url)).doesNotContain("애월해안로 1").contains("애월 바다 카페");
        assertThat(page(target)).containsEntry("mapHidden", true);
    }

    @Test
    void aHiddenMapStaysHiddenWhenTheRefreshFailsOrUsesAnOldPreview() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페 " + LINK);
        var target = targetOf(cafe);
        var on = selection(List.of(cafe), true);
        var url = share(target, on);
        // 고치기 전에 만든 갱신 미리보기(옛 지도 정보를 담고 있다)
        var stale = (String) preview(target, on).get("fingerprint");

        editMap(target, Map.of("address", "제주 제주시 한림읍 협재리 2"));

        // 옛 미리보기로 갱신하면 실패하고, 숨긴 지도 정보는 다시 나오지 않는다.
        assertThat(commit("PUT", target, on, stale).getStatusCode().value()).isEqualTo(409);
        assertThat(open(url)).doesNotContain(HREF);
        assertThat(page(target)).containsEntry("mapHidden", true);

        // 지도 정보를 빼고 갱신해도 숨김은 남는다(다시 켜도 옛 지도 정보는 돌아오지 않는다).
        assertThat(refresh(target, selection(List.of(cafe), false)).getStatusCode().value()).isEqualTo(200);
        assertThat(open(url)).doesNotContain(HREF, "협재리");
        assertThat(db.sql("select array_length(hidden_map_ids, 1) from share_pages where token = :t")
                .param("t", url.substring(url.lastIndexOf('/') + 1)).query(Integer.class).single()).isEqualTo(1);
    }

    @Test
    void aMapThatOnlyAnExcludedMaterialGaveIsHiddenWithIt() {
        var cafe = saveText(place("오름결 카페", null), "애월 바다 카페 " + LINK);
        var target = targetOf(cafe);
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var other = saveText(place("오름결 카페", null), "다른 후기");
        assertThat(targetOf(other)).isEqualTo(target);
        var url = share(target, selection(List.of(cafe, other), true));
        assertThat(open(url)).contains(HREF);

        // 지도 링크가 나온 자료를 공유에서 빼면 그 자료에서 나온 지도 정보도 함께 숨는다.
        var body = new HashMap<String, Object>(Map.of("decision", "unlink", "confirmed", true));
        assertThat(send("POST", "/api/items/" + item(cafe).get("id") + "/link", body).getStatusCode().value())
                .isEqualTo(200);
        assertThat(open(url)).doesNotContain(HREF).contains("다른 후기");
    }
}
