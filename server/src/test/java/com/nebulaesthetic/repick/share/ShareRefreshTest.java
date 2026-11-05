package com.nebulaesthetic.repick.share;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;

import java.net.URI;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 공유 갱신·즉시 숨김(#64): 일반 수정은 갱신해야 반영되고, 삭제·해제·확인 필요는 바로 숨는다. HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class ShareRefreshTest extends LinkFixture {

    ResponseEntity<Map> send(String method, String path, Object body) {
        var req = http.method(HttpMethod.valueOf(method)).uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
        if (body != null) req = req.contentType(MediaType.APPLICATION_JSON).body(body);
        return req.retrieve().toEntity(Map.class);
    }

    static Map<String, Object> selection(List<UUID> ids, boolean ai, boolean memo) {
        return new HashMap<>(Map.of("materialIds", ids, "includeAi", ai, "includeMemo", memo, "includeMap", false));
    }

    String fingerprint(String target, Map<String, Object> selection) {
        var res = send("POST", "/api/targets/" + target + "/share/preview", selection);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return (String) res.getBody().get("fingerprint");
    }

    ResponseEntity<Map> commit(String method, String target, Map<String, Object> selection, String fingerprint) {
        var body = new HashMap<>(selection);
        body.put("fingerprint", fingerprint);
        return send(method, "/api/targets/" + target + "/share", body);
    }

    /** 미리보고 새로 공유한다. 링크를 돌려준다. */
    String share(String target, Map<String, Object> selection) {
        var res = commit("POST", target, selection, fingerprint(target, selection));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return (String) res.getBody().get("url");
    }

    /** 갱신 미리보기 → 갱신 */
    ResponseEntity<Map> refresh(String target, Map<String, Object> selection) {
        return commit("PUT", target, selection, fingerprint(target, selection));
    }

    Map<String, Object> page(String target) {
        return (Map<String, Object>) send("GET", "/api/targets/" + target + "/share", null).getBody().get("page");
    }

    ResponseEntity<String> open(String url) {
        return http.get().uri(URI.create(url).getPath()).retrieve().toEntity(String.class);
    }

    String text(UUID material) {
        return (String) get("/api/materials/" + material, token).getBody().get("text");
    }

    String targetOf(UUID material) {
        return (String) link(material).get("targetId");
    }

    @Test
    void ordinaryEditsReachTheLinkOnlyThroughARefresh() {
        var first = save(mention("카페 봄날", "애월점", "식별"));
        var target = targetOf(first);
        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "처음 메모"));
        var url = share(target, selection(List.of(first), false, true));

        // 보관함에서 메모를 고치고 같은 대상에 자료를 더해도 받는 사람 페이지는 그대로다.
        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "고친 메모"));
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var second = save(mention("카페 봄날", "애월점", "식별"));
        assertThat(targetOf(second)).isEqualTo(target);
        assertThat(open(url).getBody()).contains("처음 메모", text(first)).doesNotContain("고친 메모", text(second));
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("kind"), c -> c.get("materialId"))
                .containsExactlyInAnyOrder(org.assertj.core.groups.Tuple.tuple("added", second.toString()),
                        org.assertj.core.groups.Tuple.tuple("memo", null));

        // 미리본 뒤 내용이 바뀐 갱신은 실패하고, 이전 버전이 그대로 보인다.
        var both = selection(List.of(first, second), false, true);
        var stale = fingerprint(target, both);
        send("PUT", "/api/targets/" + target + "/memo", Map.of("memo", "또 고친 메모"));
        var failed = commit("PUT", target, both, stale);
        assertThat(failed.getStatusCode().value()).isEqualTo(409);
        assertThat(failed.getBody()).containsEntry("error", "share_preview_stale");
        assertThat(open(url).getBody()).contains("처음 메모").doesNotContain(text(second));

        // 갱신 미리보기를 거쳐 갱신하면 같은 링크에 새 버전이 보인다.
        var res = refresh(target, both);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(res.getBody()).containsEntry("url", url);
        assertThat(open(url).getBody()).contains("또 고친 메모", text(first), text(second)).doesNotContain("처음 메모");
        assertThat((List<?>) page(target).get("changes")).isEmpty();
    }

    /** 같은 대상에 연결된 자료 둘(AI 설명 포함 공유) */
    List<UUID> twoOnOneTarget() {
        var first = save(mention("카페 봄날", "애월점", "식별"));
        claude.thenJudge(Map.of(targetOf(first), "같음"), "다름", List.of("지점명"));
        var second = save(mention("카페 봄날", "애월점", "식별"));
        assertThat(targetOf(second)).isEqualTo(targetOf(first));
        return List.of(first, second);
    }

    ResponseEntity<Map> deleteMaterials(List<UUID> ids) {
        return send("POST", "/api/materials/delete", Map.of("ids", ids));
    }

    String endReason(String url) {
        return db.sql("select end_reason from share_pages where token = :t")
                .param("t", url.substring(url.lastIndexOf('/') + 1)).query(String.class).single();
    }

    @Test
    void deletingASharedMaterialHidesItAtOnceAndTheLastOneEndsTheShare() {
        var ids = twoOnOneTarget();
        var target = targetOf(ids.get(0));
        var url = share(target, selection(ids, true, false));
        assertThat(open(url).getBody()).contains(text(ids.get(0)), text(ids.get(1)));
        var deletedText = text(ids.get(0));

        var preview = send("POST", "/api/materials/delete-preview", Map.of("ids", List.of(ids.get(0)))).getBody();
        assertThat((List<Map<String, Object>>) preview.get("impacts")).filteredOn(i -> i.get("kind").toString().startsWith("share"))
                .singleElement().satisfies(i -> assertThat(i).containsEntry("kind", "share").containsEntry("id", target)
                        .containsEntry("name", "카페 봄날"));
        assertThat(deleteMaterials(List.of(ids.get(0))).getStatusCode().value()).isEqualTo(204);

        // 그 자료와 그 자료에서 나온 설명이 바로 빠지고, 남은 자료는 그대로 보인다.
        var html = open(url).getBody();
        assertThat(html).doesNotContain(deletedText).contains(text(ids.get(1)), "공유한 자료 1");
        assertThat((List<?>) ((Map<String, Object>) page(target).get("content")).get("entries")).hasSize(1);

        var last = send("POST", "/api/materials/delete-preview", Map.of("ids", List.of(ids.get(1)))).getBody();
        assertThat((List<Map<String, Object>>) last.get("impacts")).extracting(i -> i.get("kind")).contains("share_end");
        deleteMaterials(List.of(ids.get(1)));

        // 남은 공개 자료가 없으면 공유가 끝난다.
        assertThat(open(url).getStatusCode().value()).isEqualTo(410);
        assertThat(endReason(url)).isEqualTo("no_public_materials");
        assertThat(page(target)).isNull();
    }

    ResponseEntity<Map> decide(UUID material, String decision, Object targetId) {
        var body = new HashMap<String, Object>();
        body.put("decision", decision);
        if (targetId != null) body.put("targetId", targetId);
        body.put("confirmed", true);
        return send("POST", "/api/items/" + item(material).get("id") + "/link", body);
    }

    @Test
    void unlinkingOrRelinkingASharedMaterialExcludesItForGood() {
        var ids = twoOnOneTarget();
        var target = targetOf(ids.get(0));
        var bookstore = save(mention("서점 무사", "성수점", "식별"));
        var other = targetOf(bookstore);
        var everything = selection(ids, true, false);
        var url = share(target, everything);
        // 해제 전에 미리본 갱신
        var before = fingerprint(target, everything);

        assertThat(decide(ids.get(0), "unlink", null).getStatusCode().value()).isEqualTo(200);
        assertThat(open(url).getBody()).doesNotContain(text(ids.get(0))).contains(text(ids.get(1)));
        // 이미 뺀 자료를 지워도 이 공유는 바뀌지 않으니 삭제 미리보기에 공유 줄이 없다.
        var preview = send("POST", "/api/materials/delete-preview", Map.of("ids", List.of(ids.get(0)))).getBody();
        assertThat((List<Map<String, Object>>) preview.get("impacts")).extracting(i -> i.get("kind"))
                .doesNotContain("share", "share_end");

        // 다시 이 대상에 연결해도 제외는 풀리지 않는다: 고를 수 없고, 해제 전 미리보기로도·새 미리보기로도 넣지 못한다.
        assertThat(decide(ids.get(0), "link", target).getStatusCode().value()).isEqualTo(200);
        var options = (List<Map<String, Object>>) send("GET", "/api/targets/" + target + "/share/options", null)
                .getBody().get("materials");
        assertThat(options).filteredOn(o -> ((Map<String, Object>) o.get("material")).get("id").equals(ids.get(0).toString()))
                .singleElement().satisfies(o -> assertThat(o).containsEntry("selectable", false).containsEntry("excluded", true));
        assertThat(commit("PUT", target, everything, before).getStatusCode().value()).isEqualTo(400);
        assertThat(send("POST", "/api/targets/" + target + "/share/preview", everything).getStatusCode().value()).isEqualTo(400);
        assertThat(open(url).getBody()).doesNotContain(text(ids.get(0)));
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("materialId"))
                .doesNotContain(ids.get(0).toString());

        // 다른 대상으로 옮긴 자료는 그 대상의 공유에 저절로 들어가지 않고, 이 공유는 공개할 자료가 없어 끝난다.
        var otherUrl = share(other, selection(List.of(bookstore), false, false));
        assertThat(decide(ids.get(1), "link", other).getStatusCode().value()).isEqualTo(200);
        assertThat(open(otherUrl).getBody()).doesNotContain(text(ids.get(1)));
        assertThat(open(url).getStatusCode().value()).isEqualTo(410);
        assertThat(endReason(url)).isEqualTo("no_public_materials");
    }

    /** 링크 자료(메모를 바꾸면 새 근거가 된다) */
    UUID saveLink(String json) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new org.springframework.util.LinkedMultiValueMap<String, Object>();
        form.add("kind", "link");
        form.add("inputPath", "link_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("url", "http://127.0.0.1:9/" + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    /** 새 근거로 다시 정리했더니 지금 대상과 다르다고 나와 연결 확인이 필요해진다(#58 경로). */
    void contraryEvidence(UUID link, String target, String json) {
        send("PUT", "/api/materials/" + link + "/memo", Map.of("memo", "다른 지점 " + UUID.randomUUID()));
        claude.thenJudge(Map.of(target, "다름"), "다름", List.of());
        claude.thenRespond(json);
        send("POST", "/api/materials/" + link + "/reanalyze", null);
        runAllPendingJobs();
        assertThat(link(link)).containsEntry("needsConfirmation", true);
    }

    boolean hiddenInReview(UUID material) {
        var materials = (List<Map<String, Object>>) get("/api/review", token).getBody().get("materials");
        return materials.stream().filter(m -> ((Map<String, Object>) m.get("material")).get("id").equals(material.toString()))
                .anyMatch(m -> Boolean.TRUE.equals(m.get("shareHidden")));
    }

    @Test
    void aLinkNeedingConfirmationIsHeldUntilConfirmedAndIncludedAgain() {
        var first = save(mention("카페 봄날", "애월점", "식별"));
        var target = targetOf(first);
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var link = saveLink(mention("카페 봄날", "애월점", "식별"));
        var both = selection(List.of(first, link), true, false);
        var url = share(target, both);
        assertThat(open(url).getBody()).contains("127.0.0.1:9/" + link);

        contraryEvidence(link, target, mention("카페 봄날", "애월점", "식별"));

        // 그 자료만 받는 사람에게서 숨고, 확인할 내용에 ‘공유에서 숨김 중’이 붙는다.
        assertThat(open(url).getBody()).doesNotContain("127.0.0.1:9/" + link).contains(text(first));
        assertThat((List<Map<String, Object>>) page(target).get("held")).extracting(e -> e.get("materialId"))
                .containsExactly(link.toString());
        assertThat(hiddenInReview(link)).isTrue();

        // 연결을 확인해도 갱신으로 다시 넣기 전까지는 숨긴 채다.
        assertThat(decide(link, "keep", null).getStatusCode().value()).isEqualTo(200);
        assertThat(open(url).getBody()).doesNotContain("127.0.0.1:9/" + link);
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("kind"), c -> c.get("materialId"))
                .contains(org.assertj.core.groups.Tuple.tuple("released", link.toString()));

        assertThat(refresh(target, both).getStatusCode().value()).isEqualTo(200);
        assertThat(open(url).getBody()).contains("127.0.0.1:9/" + link, text(first));
        assertThat((List<?>) page(target).get("held")).isEmpty();
    }

    @Test
    void whenEveryRemainingMaterialIsHeldThePageOnlySaysItIsBeingChecked() {
        var first = save(mention("카페 봄날", "애월점", "식별"));
        var target = targetOf(first);
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var link = saveLink(mention("카페 봄날", "애월점", "식별"));
        var url = share(target, selection(List.of(link), false, false));

        contraryEvidence(link, target, mention("카페 봄날", "애월점", "식별"));

        var res = open(url);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(res.getBody()).contains("공유 내용을 확인 중입니다").doesNotContain("카페 봄날", "127.0.0.1:9/");
        // 보류는 종료가 아니다.
        assertThat(page(target)).isNotNull();
    }

    @Test
    void unapprovedReanalysisProposalsAreNotPublished() {
        // 정리 전에 제목을 고쳐 두면 처음 온 AI 제목은 변경 제안이 된다(#56).
        var id = UUID.randomUUID();
        var form = new org.springframework.util.LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "메모 " + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        var edit = new HashMap<String, Object>();
        edit.put("itemId", null);
        edit.put("descriptiveTitle", "내가 붙인 제목");
        edit.put("keywords", List.of());
        edit.put("classifications", List.of());
        assertThat(send("PUT", "/api/materials/" + id + "/organization", edit).getStatusCode().value()).isEqualTo(200);
        claude.thenRespond(mention("카페 봄날", "애월점", "식별"));
        runAllPendingJobs();

        var url = share(targetOf(id), selection(List.of(id), true, false));

        assertThat(open(url).getBody()).contains("내가 붙인 제목").doesNotContain("카페 봄날 소개");
    }

    /** 항목 이름·종류를 사용자가 고친다. 바꾸지 않은 값은 원래 근거 종류를 그대로 둔다(#56). */
    void editItem(UUID material, String name, List<String> kinds) {
        var body = new HashMap<String, Object>();
        body.put("itemId", item(material).get("id"));
        body.put("name", name);
        body.put("classifications", kinds.stream().map(k -> Map.of("axis", "kind", "value", k)).toList());
        body.put("attributes", List.of());
        assertThat(send("PUT", "/api/materials/" + material + "/organization", body).getStatusCode().value())
                .isEqualTo(200);
    }

    /** 받는 사람 페이지의 제목(대상 이름)과 그 아래 줄(종류 · 공유한 자료 수) */
    static String heading(String html) {
        var m = java.util.regex.Pattern.compile("<h1>([^<]*)</h1>\\s*<p class=\"caption\">([^<]*)</p>").matcher(html);
        assertThat(m.find()).as("heading in page").isTrue();
        return m.group(1) + " | " + m.group(2);
    }

    @Test
    void aNameOrKindThatOnlyAnExcludedMaterialGaveIsHiddenAtOnce() {
        var bookstore = save(place("서점 무사", "성수점", "서점", "조용함"));
        var target = targetOf(bookstore);
        // 잘못 연결된 카페 자료가 대상 이름·종류에 값을 더한다. 그 자료에 공유한 사람이 직접 쓴 종류도 있다.
        var cafe = save(place("카페 봄날", "애월점", "카페", "바다"));
        assertThat(decide(cafe, "link", target).getStatusCode().value()).isEqualTo(200);
        editItem(cafe, "카페 봄날", List.of("카페", "브런치"));
        var url = share(target, selection(List.of(bookstore, cafe), false, false));
        assertThat(heading(open(url).getBody())).contains("카페", "브런치");

        assertThat(decide(cafe, "unlink", null).getStatusCode().value()).isEqualTo(200);

        // 그 자료에서만 나온 이름·종류는 바로 숨고, 남은 자료가 뒷받침하는 값과 직접 쓴 값은 남는다.
        var html = open(url).getBody();
        assertThat(html).doesNotContain("카페 봄날", "카페");
        assertThat(heading(html)).startsWith("서점 무사 | 서점 · 브런치 · 공유한 자료 1");
        var owner = (Map<String, Object>) page(target).get("content");
        assertThat(owner).containsEntry("targetName", "서점 무사").containsEntry("kinds", List.of("서점", "브런치"));
        // 직접 쓴 값은 남아 있지만 지금 대상에는 없으니, 갱신하면 바뀌는 내용이다.
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("kind"))
                .contains("target");
    }

    @Test
    void whenNoNameIsLeftThePageUsesTheNeutralName() {
        // 이름은 보류될 자료에서만 나온다. 남는 자료는 이름이 없다.
        var held = saveLink(mention("서점 무사", "성수점", "식별"));
        var target = targetOf(held);
        var nameless = save(mention("", "", "식별"));
        assertThat(decide(nameless, "link", target).getStatusCode().value()).isEqualTo(200);
        var url = share(target, selection(List.of(held, nameless), false, false));
        assertThat(heading(open(url).getBody())).startsWith("서점 무사 |");

        contraryEvidence(held, target, mention("서점 무사", "성수점", "식별"));

        var html = open(url).getBody();
        assertThat(heading(html)).startsWith("이름 없는 대상 | 신발 · 공유한 자료 1");
        assertThat(html).doesNotContain("서점 무사");
        // 받는 사람이 이미 보지 않는 이름은 ‘바뀐 내용’이 아니다.
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("kind"))
                .doesNotContain("target");

        // 아직 확인 중인 자료만 근거인 이름은 갱신해도(보류 목록이 비어도) 새 버전에 들어가지 않는다.
        assertThat(refresh(target, selection(List.of(nameless), false, false)).getStatusCode().value()).isEqualTo(200);
        html = open(url).getBody();
        assertThat(heading(html)).startsWith("이름 없는 대상 | 신발 · 공유한 자료 1");
        assertThat(html).doesNotContain("서점 무사");
        // 그래서 생긴 차이를 ‘바뀐 내용’으로 계속 세지 않는다.
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("kind"))
                .doesNotContain("target");
    }

    // --- #59(단서 보완·보완 사진)과 함께 ---

    static byte[] png() {
        try {
            return ShareTest.png();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    UUID uploadSupplementPhoto(Object itemId) {
        var id = UUID.randomUUID();
        var form = new org.springframework.util.LinkedMultiValueMap<String, Object>();
        form.add("kind", "image");
        form.add("inputPath", "camera");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("supplementForItemId", itemId);
        form.add("file", new org.springframework.core.io.ByteArrayResource(png()) {
            @Override
            public String getFilename() {
                return "photo.png";
            }
        });
        assertThat(http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity()
                .getStatusCode().value()).isEqualTo(200);
        return id;
    }

    @Test
    void anEnrichedClueThatContradictsTheLinkHoldsTheSharedMaterial() {
        var json = mention("카페 봄날", "애월점", "식별");
        var first = save(json);
        var target = targetOf(first);
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var second = save(json);
        var url = share(target, selection(List.of(first, second), false, false));

        // 단서 보완(#59)이 지금 연결과 다른 근거를 냈다: 같은 확인 필요 경로로 공개 보류된다.
        send("POST", "/api/materials/" + second + "/items/" + item(second).get("id") + "/clues",
                Map.of("text", "성수점이었어요"));
        claude.thenRespond(json);
        claude.thenJudge(Map.of(target, "다름"), "다름", List.of());
        runAllPendingJobs();

        assertThat(link(second)).containsEntry("needsConfirmation", true);
        assertThat(open(url).getBody()).doesNotContain(text(second)).contains(text(first));
        assertThat((List<Map<String, Object>>) page(target).get("held")).extracting(e -> e.get("materialId"))
                .containsExactly(second.toString());
    }

    @Test
    void aSupplementPhotoIsNeverOfferedOrIncludedInAShare() {
        var json = mention("카페 봄날", "애월점", "식별");
        var original = save(json);
        var target = targetOf(original);
        var url = share(target, selection(List.of(original), false, false));

        // 보완 사진은 별도 자료로 정리되며 같은 대상에 연결될 수 있다.
        var photo = uploadSupplementPhoto(item(original).get("id"));
        claude.thenRespond(json);
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        claude.thenRespond(json);
        runAllPendingJobs();
        assertThat((List<Map<String, Object>>) get("/api/targets/" + target, token).getBody().get("materials"))
                .extracting(m -> m.get("id")).contains(photo.toString());

        // 고를 수 없고, 바뀐 내용·갱신·새 공유에도 들어가지 않는다.
        var options = (List<Map<String, Object>>) send("GET", "/api/targets/" + target + "/share/options", null)
                .getBody().get("materials");
        assertThat(options).extracting(o -> ((Map<String, Object>) o.get("material")).get("id"))
                .doesNotContain(photo.toString());
        assertThat((List<Map<String, Object>>) page(target).get("changes")).extracting(c -> c.get("materialId"))
                .doesNotContain(photo.toString());
        assertThat(send("POST", "/api/targets/" + target + "/share/preview",
                selection(List.of(original, photo), false, false)).getStatusCode().value()).isEqualTo(400);
        assertThat(open(url).getBody()).doesNotContain("/files/");
    }

    @Test
    void deletingASharedMaterialWithASupplementPhotoShowsBothImpacts() {
        var json = mention("카페 봄날", "애월점", "식별");
        var original = save(json);
        var target = targetOf(original);
        share(target, selection(List.of(original), false, false));
        uploadSupplementPhoto(item(original).get("id"));
        runAllPendingJobs();

        var preview = send("POST", "/api/materials/delete-preview", Map.of("ids", List.of(original))).getBody();
        assertThat((List<Map<String, Object>>) preview.get("impacts")).extracting(i -> i.get("kind"))
                .contains("supplement_photo", "share_end");
    }
}
