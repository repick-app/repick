package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 단서 보완·사진 위치(#59)를 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class EnrichTest extends LinkFixture {

    /** 알아보지 못한 와인과 알아본 치즈 */
    static final String WINE_AND_CHEESE = """
            {"material": {"page_kind": "상세/본문", "descriptive_title": "와인과 치즈", "summary": "요약",
              "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
             "mentions": [{"mention_no": 1, "legible_clues": [{"text": "Château", "location": "라벨"}],
               "target_name": "와인", "identity_unit": "", "target_type": "상품", "status": "판단 불가",
               "supplement_needed": "단서 부족", "attributes": [], "classifications": [], "reason": "라벨이 흐림"},
              {"mention_no": 2, "legible_clues": [{"text": "콩테 치즈", "location": "접시"}],
               "target_name": "콩테 치즈", "identity_unit": "", "target_type": "상품", "status": "식별",
               "supplement_needed": "불필요", "attributes": [], "classifications": [], "reason": "글자"}]}
            """;

    /** 단서를 더한 뒤의 응답: 와인을 알아보고, 치즈·자료 제목도 다르게 답한다(반영되면 안 된다). */
    static final String ENRICHED = """
            {"material": {"page_kind": "상세/본문", "descriptive_title": "바뀐 제목", "summary": "바뀐 요약",
              "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
             "mentions": [{"mention_no": 1, "legible_clues": [{"text": "Château", "location": "라벨"}],
               "target_name": "샤토 벨몽", "identity_unit": "2015", "target_type": "상품", "status": "식별",
               "supplement_needed": "불필요", "attributes": [], "classifications": [], "reason": "사용자 단서"},
              {"mention_no": 2, "legible_clues": [{"text": "콩테 치즈", "location": "접시"}],
               "target_name": "다른 치즈", "identity_unit": "", "target_type": "상품", "status": "식별",
               "supplement_needed": "불필요", "attributes": [], "classifications": [], "reason": "글자"}]}
            """;

    Map<String, Object> detail(UUID material) {
        return get("/api/materials/" + material, token).getBody();
    }

    List<Map<String, Object>> items(UUID material) {
        return (List<Map<String, Object>>) ((Map<String, Object>) detail(material).get("organization")).get("items");
    }

    static Object name(Map<String, Object> item) {
        var name = (Map<String, Object>) item.get("name");
        return name == null ? null : name.get("value");
    }

    ResponseEntity<Map> addClue(UUID material, Object item, String text) {
        return http.post().uri("/api/materials/{id}/items/{item}/clues", material, item)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(Map.of("text", text))
                .retrieve().toEntity(Map.class);
    }

    static byte[] png() {
        try {
            var out = new java.io.ByteArrayOutputStream();
            javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(8, 8, java.awt.image.BufferedImage.TYPE_INT_RGB),
                    "png", out);
            return out.toByteArray();
        } catch (java.io.IOException e) {
            throw new java.io.UncheckedIOException(e);
        }
    }

    UUID uploadPhoto(Map<String, Object> extra) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "image");
        form.add("inputPath", "camera");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("file", new ByteArrayResource(png()) {
            @Override
            public String getFilename() {
                return "photo.png";
            }
        });
        extra.forEach(form::add);
        var res = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return id;
    }

    static final Map<String, Object> WITH_LOCATION = Map.of("captureLat", "37.5446", "captureLng", "127.0559",
            "locationEnabled", "true");

    ResponseEntity<Map> setLocation(UUID material, boolean enabled, boolean reanalyze) {
        return http.put().uri("/api/materials/{id}/location", material)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("enabled", enabled, "reanalyze", reanalyze)).retrieve().toEntity(Map.class);
    }

    Object title(UUID material) {
        var org = (Map<String, Object>) detail(material).get("organization");
        return org == null ? null : ((Map<String, Object>) org.get("descriptiveTitle")).get("value");
    }

    @Test
    void resultArrivingAfterLocationIsTurnedOffIsNotAppliedAndIsCheckedAgainWithoutLocation() {
        var id = uploadPhoto(WITH_LOCATION);
        claude.thenRespondAfter(() -> assertThat(setLocation(id, false, false).getStatusCode().value()).isEqualTo(200),
                WINE_AND_CHEESE.replace("와인과 치즈", "위치로 정리"));

        runAllPendingJobs();

        assertThat(claude.requests).hasSize(2);
        assertThat(claude.requests.get(0).text()).contains("촬영 위치");
        assertThat(claude.requests.get(1).text()).doesNotContain("촬영 위치");
        // 위치를 쓴 결과는 적용되지 않았고, 위치 없이 다시 확인한 결과만 남는다.
        assertThat(title(id)).isNotEqualTo("위치로 정리").isNotNull();
        assertThat(detail(id)).containsEntry("locationEnabled", false).containsEntry("processing", "done");
    }

    @Test
    void writtenClueEnrichesOnlyThatItem() {
        var id = save(WINE_AND_CHEESE);
        var wine = items(id).get(0).get("id");

        assertThat(addClue(id, wine, "샤토 벨몽 2015").getStatusCode().value()).isEqualTo(202);

        // 적은 이름은 단서로 붙을 뿐 곧바로 대상명이 되지 않는다.
        var before = items(id).get(0);
        assertThat(name(before)).isEqualTo("와인");
        assertThat((List<Map<String, Object>>) before.get("clues"))
                .anySatisfy(c -> assertThat(c).containsEntry("text", "샤토 벨몽 2015").containsEntry("basis", "user"));
        assertThat(detail(id)).containsEntry("processing", "processing").containsEntry("enrichItemId", wine);

        claude.thenRespond(ENRICHED);
        runAllPendingJobs();

        assertThat(claude.requests.getLast().text()).contains("샤토 벨몽 2015");
        var after = items(id);
        assertThat(name(after.get(0))).isEqualTo("샤토 벨몽");
        assertThat(after.get(0)).containsEntry("status", "identified");
        // 다른 항목과 자료 전체 값은 그대로다.
        assertThat(name(after.get(1))).isEqualTo("콩테 치즈");
        assertThat(((Map<String, Object>) ((Map<String, Object>) detail(id).get("organization"))
                .get("descriptiveTitle")).get("value")).isEqualTo("와인과 치즈");
        // 사용자 단서는 결과를 적용해도 남는다.
        assertThat((List<Map<String, Object>>) after.get(0).get("clues"))
                .anySatisfy(c -> assertThat(c).containsEntry("text", "샤토 벨몽 2015").containsEntry("basis", "user"));
    }

    @Test
    void supplementPhotoIsItsOwnMaterialAndEnrichesTheOriginalItem() {
        var original = save(WINE_AND_CHEESE);
        var wine = items(original).get(0).get("id");

        var photo = uploadPhoto(Map.of("supplementForItemId", wine));

        assertThat(detail(original)).containsEntry("processing", "processing").containsEntry("enrichItemId", wine);
        claude.thenRespond(FakeClaudeGateway.defaultJson("보완 사진"));
        claude.thenRespond(ENRICHED);
        runAllPendingJobs();

        // 보완 사진은 별도 자료로 정리되고, 원래 항목을 다시 알아볼 때 원본과 함께 들어간다.
        var enrich = claude.requests.getLast();
        assertThat(enrich.images()).hasSize(1); // 원래 자료는 글이라 보완 사진만 이미지다.
        assertThat(enrich.text()).contains("보완 사진");
        assertThat(name(items(original).get(0))).isEqualTo("샤토 벨몽");
        assertThat(name(items(original).get(1))).isEqualTo("콩테 치즈");
        // 서로를 가리킨다.
        assertThat((Map<String, Object>) detail(photo).get("supplementFor"))
                .containsEntry("materialId", original.toString()).containsEntry("itemId", wine)
                .containsEntry("itemName", "샤토 벨몽").containsEntry("title", "와인과 치즈");
        assertThat((List<Map<String, Object>>) detail(original).get("supplements")).singleElement()
                .satisfies(s -> assertThat(s).containsEntry("materialId", photo.toString()).containsEntry("itemId", wine));
    }

    @Test
    void supplementPhotoDoesNotJoinTheOriginalsBundles() {
        var original = save(WINE_AND_CHEESE);
        var wine = items(original).get(0).get("id");
        var bundle = (String) http.post().uri("/api/bundles").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("name", "와인", "materialIds", List.of(original))).retrieve().toEntity(Map.class)
                .getBody().get("id");

        var photo = uploadPhoto(Map.of("supplementForItemId", wine));
        runAllPendingJobs();

        assertThat((List<Map<String, Object>>) get("/api/bundles/" + bundle, token).getBody().get("materials"))
                .extracting(m -> m.get("id")).containsExactly(original.toString());
        assertThat((List<Object>) get("/api/materials/" + photo + "/bundles", token).getBody().get("bundles")).isEmpty();
    }

    @Test
    void deletingEitherSideOnlyDropsTheReference() {
        var original = save(WINE_AND_CHEESE);
        var wine = items(original).get(0).get("id");
        var photo = uploadPhoto(Map.of("supplementForItemId", wine));
        runAllPendingJobs();

        assertThat((List<Map<String, Object>>) http.post().uri("/api/materials/delete-preview")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(Map.of("ids", List.of(photo)))
                .retrieve().toEntity(Map.class).getBody().get("impacts"))
                .anySatisfy(i -> assertThat(i).containsEntry("kind", "supplement_clue")
                        .containsEntry("id", original.toString()));
        assertThat((List<Map<String, Object>>) http.post().uri("/api/materials/delete-preview")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(Map.of("ids", List.of(original)))
                .retrieve().toEntity(Map.class).getBody().get("impacts"))
                .anySatisfy(i -> assertThat(i).containsEntry("kind", "supplement_photo")
                        .containsEntry("id", photo.toString()));

        http.post().uri("/api/materials/delete").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("ids", List.of(original))).retrieve().toBodilessEntity();

        assertThat(detail(photo)).containsEntry("supplementFor", null);
    }

    @Test
    void enrichFailureIsAProblemOfThatItemAndRetryEnrichesItAgain() {
        var id = save(WINE_AND_CHEESE);
        var wine = items(id).get(0).get("id");
        addClue(id, wine, "보르도");
        claude.thenFail(ClaudeGateway.ErrorClass.PERMANENT);
        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "problem").containsEntry("enrichItemId", wine);
        assertThat(name(items(id).get(0))).isEqualTo("와인");

        assertThat(http.post().uri("/api/materials/{id}/organize", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity().getStatusCode().value()).isEqualTo(202);
        assertThat(detail(id)).containsEntry("enrichItemId", wine);
        // 보완 후에도 정하지 못함: 문제가 아니라 끝난 상태로, 항목은 여전히 판단 불가다.
        claude.thenRespond(WINE_AND_CHEESE);
        runAllPendingJobs();
        assertThat(detail(id)).containsEntry("processing", "done").containsEntry("enrichItemId", wine);
        assertThat(items(id).get(0)).containsEntry("status", "undeterminable");
    }

    @Test
    void enrichThatFindsNoMatchingItemLeavesTheItemAsItWas() {
        var id = save(WINE_AND_CHEESE);
        var wine = items(id).get(0).get("id");
        addClue(id, wine, "보르도");

        claude.thenRespond(FakeClaudeGateway.defaultJson("항목 없음"));
        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "done").containsEntry("enrichItemId", wine);
        assertThat(name(items(id).get(0))).isEqualTo("와인");
        assertThat(items(id).get(0)).containsEntry("status", "undeterminable");
    }

    @Test
    void enrichedValueThatDiffersFromAUserEditBecomesAProposal() {
        var id = save(WINE_AND_CHEESE);
        var wine = items(id).get(0).get("id");
        var edit = new java.util.HashMap<String, Object>();
        edit.put("itemId", wine);
        edit.put("name", "내 와인");
        edit.put("classifications", List.of());
        edit.put("attributes", List.of());
        http.put().uri("/api/materials/{id}/organization", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(edit).retrieve().toBodilessEntity();

        addClue(id, wine, "샤토 벨몽 2015");
        claude.thenRespond(ENRICHED);
        runAllPendingJobs();

        var item = items(id).get(0);
        assertThat(name(item)).isEqualTo("내 와인");
        assertThat((List<Map<String, Object>>) item.get("proposals"))
                .anySatisfy(p -> assertThat(p).containsEntry("field", "target_name").containsEntry("value", "샤토 벨몽"));
    }

    @Test
    void enrichContradictingTheExistingLinkGoesToLinkConfirmation() {
        var json = mention("카페 봄날", "애월점", "식별");
        save(json);
        var target = (String) targets().get(0).get("id");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        var material = save(json);
        var itemId = item(material).get("id");
        assertThat(link(material)).containsEntry("targetId", target).containsEntry("needsConfirmation", false);

        addClue(material, itemId, "성수점이었어요");
        claude.thenRespond(json);
        claude.thenJudge(Map.of(target, "다름"), "다름", List.of());
        runAllPendingJobs();

        assertThat(link(material)).containsEntry("state", "linked").containsEntry("targetId", target)
                .containsEntry("needsConfirmation", true);
    }

    @Test
    void locationBasedValuesAreMarkedAndStayWhenOnlyLocationIsTurnedOff() {
        var id = uploadPhoto(WITH_LOCATION);
        claude.thenRespond(WINE_AND_CHEESE.replace("\"attributes\": [], \"classifications\": [], \"reason\": \"라벨이 흐림\"",
                "\"attributes\": [{\"name\": \"산 곳 후보\", \"value\": \"성수동 와인숍\", \"basis\": \"위치 추정\"},"
                        + " {\"name\": \"색\", \"value\": \"레드\", \"basis\": \"추정\"}],"
                        + " \"classifications\": [], \"reason\": \"라벨이 흐림\""));
        runAllPendingJobs();

        var attributes = (List<Map<String, Object>>) items(id).get(0).get("attributes");
        assertThat(attributes).anySatisfy(a -> assertThat(a).containsEntry("value", "성수동 와인숍")
                .containsEntry("locationBased", true));
        assertThat(attributes).anySatisfy(a -> assertThat(a).containsEntry("value", "레드")
                .containsEntry("locationBased", false));

        // 위치만 빼기: 지금 값은 그대로 두고 앞으로만 뺀다.
        assertThat(setLocation(id, false, false).getBody()).containsEntry("locationEnabled", false)
                .containsEntry("hasLocation", true).containsEntry("processing", "done");
        assertThat((List<Map<String, Object>>) items(id).get(0).get("attributes"))
                .anySatisfy(a -> assertThat(a).containsEntry("value", "성수동 와인숍").containsEntry("locationBased", true));

        // 빼고 위치 없이 다시 분석: 위치로 낸 값은 새 결과에 없으면 빠진다.
        assertThat(setLocation(id, false, true).getBody()).containsEntry("processing", "processing");
        claude.thenRespond(WINE_AND_CHEESE);
        runAllPendingJobs();
        assertThat(claude.requests.getLast().text()).doesNotContain("촬영 위치");
        assertThat((List<Map<String, Object>>) items(id).get(0).get("attributes")).isEmpty();
    }

    @Test
    void turningLocationOffWithReanalysisWhileOneItemIsBeingEnrichedStillReanalysesTheWholeMaterial() {
        var id = uploadPhoto(WITH_LOCATION);
        claude.thenRespond(WINE_AND_CHEESE);
        runAllPendingJobs();
        addClue(id, items(id).get(0).get("id"), "보르도");
        claude.requests.clear();

        setLocation(id, false, true);
        runAllPendingJobs();

        // 보완 작업과 자료 전체 재분석이 모두 위치 없이 돈다.
        assertThat(claude.requests).hasSize(2).allSatisfy(r -> assertThat(r.text()).doesNotContain("촬영 위치"));
    }

    @Test
    void locationCannotBeTurnedOnWithoutACapturedLocation() {
        var id = uploadPhoto(Map.of());
        assertThat(setLocation(id, true, false).getStatusCode().value()).isEqualTo(400);
        var text = save(WINE_AND_CHEESE);
        assertThat(setLocation(text, false, false).getStatusCode().value()).isEqualTo(400);
    }
}
