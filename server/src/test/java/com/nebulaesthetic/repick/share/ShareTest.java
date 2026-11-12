package com.nebulaesthetic.repick.share;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.LinkedMultiValueMap;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.URI;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.UUID;
import java.util.regex.Pattern;

import static org.assertj.core.api.Assertions.assertThat;

/** 공유 페이지(#63): 앱 API와 받는 사람 웹을 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class ShareTest extends S1Test {

    @Autowired
    JdbcClient db;

    String token;
    String email;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        email = "share-" + UUID.randomUUID() + "@example.com";
        token = signInAs("google", "share-" + UUID.randomUUID(), email, "device-1");
    }

    /** 대상 항목 이름들로 정리 결과를 만든다. 첫 항목에 속성(검색 근거)과 요약이 있다. */
    static String mentions(String... names) {
        var items = new ArrayList<String>();
        for (int i = 0; i < names.length; i++) {
            items.add("""
                    {"mention_no": %d, "legible_clues": [{"text": "%s", "location": "상단"}],
                     "target_name": "%s", "identity_unit": "하이 OG", "target_type": "상품", "status": "식별",
                     "supplement_needed": "불필요",
                     "attributes": [{"name": "색상", "value": "시카고", "basis": "추정"}],
                     "classifications": [{"axis": "종류", "value": "신발", "basis": "추정"}], "reason": "이유"}
                    """.formatted(i + 1, names[i], names[i]));
        }
        return """
                {"material": {"page_kind": "상세/본문", "descriptive_title": "%s 소개", "summary": "흰·빨강 배색 요약",
                  "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [%s]}
                """.formatted(names[0], String.join(",", items));
    }

    UUID upload(String json, Map<String, Object> fields) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("savedAt", "2026-11-05T01:00:00Z");
        fields.forEach(form::add);
        var res = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        runAllPendingJobs();
        return id;
    }

    UUID saveText(String text, String... names) {
        return upload(mentions(names), Map.of("kind", "text", "inputPath", "text_input", "text", text));
    }

    static byte[] png() throws IOException {
        var out = new ByteArrayOutputStream();
        ImageIO.write(new BufferedImage(8, 8, BufferedImage.TYPE_INT_RGB), "png", out);
        return out.toByteArray();
    }

    UUID saveImage(byte[] bytes, String... names) {
        return upload(mentions(names), Map.of("kind", "image", "inputPath", "camera",
                "file", new ByteArrayResource(bytes) {
                    @Override
                    public String getFilename() {
                        return "photo.png";
                    }
                }));
    }

    String targetNamed(String name) {
        var targets = (List<Map<String, Object>>) get("/api/targets", token).getBody().get("targets");
        return (String) targets.stream().filter(t -> name.equals(t.get("name"))).findFirst().orElseThrow().get("id");
    }

    ResponseEntity<Map> send(String method, String path, Object body, String as) {
        var req = http.method(org.springframework.http.HttpMethod.valueOf(method)).uri(path)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + as);
        if (body != null) req = req.contentType(MediaType.APPLICATION_JSON).body(body);
        return req.retrieve().toEntity(Map.class);
    }

    static Map<String, Object> selection(List<UUID> ids, boolean ai, boolean memo) {
        return new HashMap<>(Map.of("materialIds", ids, "includeAi", ai, "includeMemo", memo, "includeMap", false));
    }

    Map<String, Object> preview(String target, Map<String, Object> selection) {
        var res = send("POST", "/api/targets/" + target + "/share/preview", selection, token);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return res.getBody();
    }

    /** 미리보기한 지문으로 링크를 만든다. */
    ResponseEntity<Map> create(String target, Map<String, Object> selection, String fingerprint) {
        var body = new HashMap<>(selection);
        body.put("fingerprint", fingerprint);
        return send("POST", "/api/targets/" + target + "/share", body, token);
    }

    Map<String, Object> share(String target, Map<String, Object> selection) {
        var res = create(target, selection, (String) preview(target, selection).get("fingerprint"));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return res.getBody();
    }

    /** 받는 사람: 로그인 없이 연다. */
    ResponseEntity<String> open(String url) {
        return http.get().uri(URI.create(url).getPath()).retrieve().toEntity(String.class);
    }

    ResponseEntity<byte[]> openBytes(String path) {
        return http.get().uri(path).retrieve().toEntity(byte[].class);
    }

    /** 미리본 공개 내용의 보이는 값(글·링크·출처·AI 설명·근거·근거 종류·지도 정보)이 모두 받는 사람 HTML에 있다. */
    static void assertShowsEverything(String html, Map<String, Object> content) {
        var shown = new ArrayList<String>();
        shown.add((String) content.get("targetName"));
        shown.add((String) content.get("memo"));
        shown.addAll((List<String>) content.get("kinds"));
        var map = (Map<String, Object>) content.get("map");
        if (map != null) {
            shown.addAll(Arrays.asList((String) map.get("placeName"), (String) map.get("address"), (String) map.get("url"),
                    (String) map.get("regionText")));
        }
        for (var e : (List<Map<String, Object>>) content.get("entries")) {
            shown.addAll(Arrays.asList((String) e.get("text"), (String) e.get("url"), (String) e.get("linkTitle")));
            var lines = new ArrayList<Map<String, Object>>();
            if (e.get("source") != null) lines.add((Map<String, Object>) e.get("source"));
            if (e.get("ai") != null) lines.addAll((List<Map<String, Object>>) e.get("ai"));
            for (var l : lines) {
                shown.addAll(List.of((String) l.get("label"), (String) l.get("value"),
                        ShareWebController.BASIS.get((String) l.get("basis"))));
                for (var ev : (List<Map<String, Object>>) l.get("evidence")) shown.add((String) ev.get("url"));
            }
        }
        shown.stream().filter(Objects::nonNull)
                .forEach(v -> assertThat(html).as("shows %s", v).contains(v.replace("&", "&amp;").replace("<", "&lt;")
                        .replace(">", "&gt;").replace("\"", "&quot;").replace("'", "&#39;")));
    }

    @Test
    void theRecipientSeesExactlyThePreviewedContentWithoutAnAccount() {
        var text = saveText("나이키 매장에서 본 조던 1 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "다음 달 세일 때 다시 보기"), token);

        var selection = selection(List.of(text), true, true);
        var preview = preview(target, selection);
        var content = (Map<String, Object>) preview.get("content");
        assertThat(content).containsEntry("targetName", "나이키 에어 조던 1")
                .containsEntry("memo", "다음 달 세일 때 다시 보기");
        var entry = ((List<Map<String, Object>>) content.get("entries")).get(0);
        assertThat(entry).containsEntry("kind", "text").containsEntry("text", "나이키 매장에서 본 조던 1 메모");
        var ai = (List<Map<String, Object>>) entry.get("ai");
        assertThat(ai).extracting(l -> l.get("value")).contains("흰·빨강 배색 요약", "시카고");
        assertThat(ai).allSatisfy(l -> assertThat(l.get("basis")).isEqualTo("inferred"));

        var res = create(target, selection, (String) preview.get("fingerprint"));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        var url = (String) res.getBody().get("url");
        assertThat(url).matches("http://localhost:\\d+/s/[A-Za-z0-9_-]{43}");
        // 만든 페이지는 미리보기한 내용 그대로다.
        assertThat(res.getBody().get("content")).isEqualTo(content);

        var page = open(url);
        assertThat(page.getStatusCode().value()).isEqualTo(200);
        assertThat(page.getHeaders().getContentType().toString()).startsWith("text/html");
        assertThat(page.getHeaders().getCacheControl()).contains("no-store");
        // 원문 링크로 나갈 때 공유 토큰이 담긴 주소를 넘기지 않는다.
        assertThat(page.getHeaders().getFirst("Referrer-Policy")).isEqualTo("no-referrer");
        assertThat(page.getBody()).contains("나이키 에어 조던 1", "나이키 매장에서 본 조던 1 메모",
                "다음 달 세일 때 다시 보기", "흰·빨강 배색 요약", "시카고", "AI 추정");
        assertShowsEverything(page.getBody(), content);
        // 공유자 계정 정보도, 서버 템플릿 주석도 받는 사람에게 가지 않는다.
        assertThat(page.getBody()).doesNotContain(email, "<!--");
    }

    @Test
    void aiDescriptionAndMemoStayOutUnlessChosen() {
        var text = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "비밀 메모"), token);

        var page = share(target, selection(List.of(text), false, false));

        var entry = ((List<Map<String, Object>>) ((Map<String, Object>) page.get("content")).get("entries")).get(0);
        assertThat(entry.get("ai")).isNull();
        var html = open((String) page.get("url")).getBody();
        assertThat(html).contains("조던 메모").doesNotContain("비밀 메모", "흰·빨강 배색 요약", "시카고");
    }

    @Test
    void contentChangedAfterThePreviewMustBePreviewedAgain() {
        var text = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var selection = selection(List.of(text), false, true);
        var fingerprint = (String) preview(target, selection).get("fingerprint");

        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "미리보기 뒤에 바꾼 메모"), token);

        var stale = create(target, selection, fingerprint);
        assertThat(stale.getStatusCode().value()).isEqualTo(409);
        assertThat(stale.getBody()).containsEntry("error", "share_preview_stale");
        assertThat(send("GET", "/api/targets/" + target + "/share", null, token).getBody().get("page")).isNull();
        // 다시 미리보면 만들 수 있다.
        assertThat(share(target, selection)).isNotNull();
    }

    @Test
    void aTargetHasOneActivePage() {
        var text = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var selection = selection(List.of(text), false, false);
        var page = share(target, selection);

        var again = create(target, selection, (String) preview(target, selection).get("fingerprint"));
        assertThat(again.getStatusCode().value()).isEqualTo(409);
        assertThat(again.getBody()).containsEntry("error", "share_active");
        var status = (Map<String, Object>) send("GET", "/api/targets/" + target + "/share", null, token)
                .getBody().get("page");
        assertThat(status).containsEntry("url", page.get("url"));
    }

    @Test
    void anEndedLinkNeverComesBackAndSharingAgainMakesANewLink() throws IOException {
        var image = saveImage(png(), "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var selection = selection(List.of(image), false, false);
        var first = share(target, selection);
        var firstUrl = (String) first.get("url");
        var firstImage = imagePath(open(firstUrl).getBody());

        assertThat(send("DELETE", "/api/targets/" + target + "/share", null, token).getStatusCode().value())
                .isEqualTo(204);

        var ended = open(firstUrl);
        assertThat(ended.getStatusCode().value()).isEqualTo(410);
        assertThat(ended.getBody()).contains("공유가 종료되었습니다").doesNotContain("나이키 에어 조던 1");
        assertThat(openBytes(firstImage).getStatusCode().value()).isEqualTo(404);
        assertThat(send("GET", "/api/targets/" + target + "/share", null, token).getBody().get("page")).isNull();
        assertThat(send("DELETE", "/api/targets/" + target + "/share", null, token).getStatusCode().value())
                .isEqualTo(404);

        var second = share(target, selection);
        assertThat(second.get("url")).isNotEqualTo(firstUrl);
        assertThat(open((String) second.get("url")).getStatusCode().value()).isEqualTo(200);
        // 새 링크가 생겨도 옛 링크는 종료된 채다.
        assertThat(open(firstUrl).getStatusCode().value()).isEqualTo(410);
        assertThat(openBytes(firstImage).getStatusCode().value()).isEqualTo(404);
    }

    static String imagePath(String html) {
        var m = Pattern.compile("<img[^>]+src=\"([^\"]+)\"").matcher(html);
        assertThat(m.find()).as("image in page").isTrue();
        return m.group(1);
    }

    @Test
    void attachmentsAreCheckedOnEveryRequestAndServedFromTheOriginalStore() throws IOException {
        var bytes = png();
        var image = saveImage(bytes, "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var page = share(target, selection(List.of(image), false, false));
        var html = open((String) page.get("url")).getBody();
        assertThat(html).contains("출처 정보 없음", "공유한 사람이 직접 촬영");
        var path = imagePath(html);

        var file = openBytes(path);
        assertThat(file.getStatusCode().value()).isEqualTo(200);
        assertThat(file.getBody()).isEqualTo(bytes);
        assertThat(file.getHeaders().getContentType()).hasToString("image/png");
        assertThat(file.getHeaders().getCacheControl()).contains("no-store");
        assertThat(file.getHeaders().getFirst("X-Content-Type-Options")).isEqualTo("nosniff");

        // 공개 항목이 아닌 ID, 다른 토큰은 열리지 않는다.
        assertThat(openBytes(path.replaceAll("/[^/]+$", "/e9")).getStatusCode().value()).isEqualTo(404);
        assertThat(openBytes(path.replaceAll("/s/[^/]+/", "/s/" + "A".repeat(43) + "/")).getStatusCode().value())
                .isEqualTo(404);
        // 지난 버전 주소로는 받지 않는다.
        assertThat(openBytes(path.replaceAll("/files/\\d+/", "/files/99/")).getStatusCode().value())
                .isEqualTo(404);

        // 공유자 계정을 쓸 수 없게 되면 페이지와 첨부 모두 닫힌다.
        var account = db.sql("select account_id from share_pages where token = :t")
                .param("t", path.split("/")[2]).query(UUID.class).single();
        db.sql("update accounts set status = 'deleting', blocked_at = now() where id = :id").param("id", account).update();
        assertThat(openBytes(path).getStatusCode().value()).isEqualTo(404);
        assertThat(open((String) page.get("url")).getStatusCode().value()).isEqualTo(410);
    }

    @Test
    void aLinkWhoseOriginalCouldNotBeOpenedSaysSo() {
        var link = upload(mentions("나이키 에어 조던 1"), Map.of("kind", "link", "inputPath", "link_input",
                "url", "http://127.0.0.1:9/shoes"));
        var target = targetNamed("나이키 에어 조던 1");
        var page = share(target, selection(List.of(link), true, false));
        var html = open((String) page.get("url")).getBody();
        assertShowsEverything(html, (Map<String, Object>) page.get("content"));

        assertThat(html).contains("href=\"http://127.0.0.1:9/shoes\"", "원문 사이트가 지금 열리지 않아요");
    }

    @Test
    void materialsUnderConfirmationOrNotLinkedCannotBeChosen() {
        var ok = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("모델명"));
        var checking = saveText("확인 중 메모", "나이키 에어 조던 1");
        // 연결 확인 필요를 만드는 경로는 #58에서 생긴다.
        db.sql("""
                        update item_links set needs_confirmation = true
                        where status = 'linked' and item_id in (select id from items where material_id = :m)
                        """).param("m", checking).update();
        var other = saveText("가방 메모", "루이비통 가방");

        var options = send("GET", "/api/targets/" + target + "/share/options", null, token).getBody();
        var materials = (List<Map<String, Object>>) options.get("materials");
        assertThat(materials).extracting(m -> ((Map<String, Object>) m.get("material")).get("id"), m -> m.get("selectable"))
                .containsExactlyInAnyOrder(
                        org.assertj.core.groups.Tuple.tuple(ok.toString(), true),
                        org.assertj.core.groups.Tuple.tuple(checking.toString(), false));

        for (var bad : List.of(List.of(checking), List.of(other), List.<UUID>of())) {
            var res = send("POST", "/api/targets/" + target + "/share/preview", selection(bad, false, false), token);
            assertThat(res.getStatusCode().value()).as("selection %s", bad).isEqualTo(400);
            assertThat(res.getBody()).containsEntry("error", "share_invalid");
        }
    }

    @Test
    void anOriginalThatAlsoShowsAnotherTargetIsFlagged() {
        var both = saveText("조던과 가방", "나이키 에어 조던 1", "루이비통 가방");
        var target = targetNamed("나이키 에어 조던 1");

        var options = send("GET", "/api/targets/" + target + "/share/options", null, token).getBody();
        assertThat(((List<Map<String, Object>>) options.get("materials")).get(0))
                .containsEntry("alsoShows", List.of("루이비통 가방"));
        var preview = preview(target, selection(List.of(both), false, false));
        assertThat((List<Map<String, Object>>) preview.get("warnings")).singleElement()
                .satisfies(w -> assertThat(w).containsEntry("materialId", both.toString())
                        .containsEntry("alsoShows", List.of("루이비통 가방")));
    }

    @Test
    void anotherAccountCannotSeeOrEndTheShare() {
        var text = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var page = share(target, selection(List.of(text), false, false));
        var stranger = signUp();

        assertThat(send("GET", "/api/targets/" + target + "/share", null, stranger).getStatusCode().value())
                .isEqualTo(404);
        assertThat(send("DELETE", "/api/targets/" + target + "/share", null, stranger).getStatusCode().value())
                .isEqualTo(404);
        assertThat(open((String) page.get("url")).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void deletingATargetEndsItsShareInTheSameStep() {
        var text = saveText("조던 메모", "나이키 에어 조던 1");
        var target = targetNamed("나이키 에어 조던 1");
        var selection = selection(List.of(text), false, false);
        // 예전에 끝낸 공유와 지금 활성인 공유가 함께 있어도 대상을 지울 수 있다.
        var earlier = (String) share(target, selection).get("url");
        send("DELETE", "/api/targets/" + target + "/share", null, token);
        var page = (String) share(target, selection).get("url");

        assertThat(send("DELETE", "/api/targets/" + target, null, token).getStatusCode().value()).isEqualTo(204);

        var ended = open(page);
        assertThat(ended.getStatusCode().value()).isEqualTo(410);
        assertThat(ended.getBody()).contains("공유가 종료되었습니다").doesNotContain("조던 메모");
        assertThat(open(earlier).getStatusCode().value()).isEqualTo(410);
        assertThat(db.sql("select end_reason from share_pages where token = :t")
                .param("t", page.substring(page.lastIndexOf('/') + 1)).query(String.class).single())
                .isEqualTo("target_deleted");
    }

    @Test
    void shareWebFontsAreServedPubliclyWithALongCache() {
        var font = openBytes("/fonts/NotoSansKR_400Regular.woff2");

        assertThat(font.getStatusCode().value()).isEqualTo(200);
        assertThat(font.getHeaders().getCacheControl()).contains("max-age=31536000").contains("public");
    }
}
