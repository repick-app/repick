package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;
import org.springframework.core.io.ByteArrayResource;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.io.IOException;
import java.nio.file.Files;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

class MaterialTest extends S1Test {

    String login() {
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    ResponseEntity<Map> upload(String token, UUID id, String savedAt, String text) {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", savedAt);
        form.add("text", text);
        return http.put().uri("/api/materials/{id}", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(form).retrieve().toEntity(Map.class);
    }

    ResponseEntity<Map> uploadForm(String token, UUID id, Map<String, Object> fields) {
        var form = new LinkedMultiValueMap<String, Object>();
        fields.forEach(form::add);
        return http.put().uri("/api/materials/{id}", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(form).retrieve().toEntity(Map.class);
    }

    static ByteArrayResource file(byte[] bytes, String name) {
        return new ByteArrayResource(bytes) {
            @Override
            public String getFilename() {
                return name;
            }
        };
    }

    ResponseEntity<Map> uploadImage(String token, UUID id, byte[] bytes, Map<String, Object> extra) {
        var fields = new java.util.HashMap<String, Object>(Map.of(
                "kind", "image", "inputPath", "camera", "savedAt", "2026-11-03T01:00:00Z",
                "file", file(bytes, "photo.png")));
        fields.putAll(extra);
        return uploadForm(token, id, fields);
    }

    ResponseEntity<byte[]> download(String token, String path) {
        return http.get().uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toEntity(byte[].class);
    }

    @SuppressWarnings("unchecked")
    List<Map<String, Object>> list(String token) {
        return (List<Map<String, Object>>) get("/api/materials", token).getBody().get("materials");
    }

    long storedOriginals(String token) throws IOException {
        var dir = ORIGINALS_DIR.resolve((String) get("/api/me", token).getBody().get("accountId"));
        if (!Files.exists(dir)) return 0;
        try (var files = Files.list(dir)) {
            return files.count();
        }
    }

    @Test
    void uploadedTextIsServerSavedAndShownInDetail() throws IOException {
        var token = login();
        var id = UUID.randomUUID();

        var res = upload(token, id, "2026-11-03T01:00:00Z", "제주 애월 카페 메모");

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(res.getBody()).containsEntry("transferState", "server_saved");
        var detail = get("/api/materials/" + id, token).getBody();
        assertThat(detail).containsEntry("kind", "text").containsEntry("text", "제주 애월 카페 메모")
                .containsEntry("processing", "processing");
        assertThat(storedOriginals(token)).isEqualTo(1);
    }

    @Test
    void resendingTheSameIdDoesNotDuplicateOrLeaveExtraOriginals() throws IOException {
        var token = login();
        var id = UUID.randomUUID();
        upload(token, id, "2026-11-03T01:00:00Z", "한 번만");

        var again = upload(token, id, "2026-11-03T01:00:00Z", "한 번만");

        assertThat(again.getStatusCode().value()).isEqualTo(200);
        assertThat(again.getBody()).containsEntry("transferState", "server_saved");
        assertThat(list(token)).hasSize(1);
        assertThat(storedOriginals(token)).isEqualTo(1);
    }

    @Test
    void anotherAccountCannotUseOrSeeTheSameId() throws IOException {
        var owner = login();
        var other = login();
        var id = UUID.randomUUID();
        upload(owner, id, "2026-11-03T01:00:00Z", "내 메모");

        var res = upload(other, id, "2026-11-03T01:00:00Z", "가로채기");

        assertThat(res.getStatusCode().value()).isEqualTo(409);
        assertThat(res.getBody()).containsEntry("error", "material_id_taken");
        assertThat(storedOriginals(other)).isZero();
        assertThat(list(other)).isEmpty();
        assertThat(get("/api/materials/" + id, other).getStatusCode().value()).isEqualTo(404);
        assertThat(get("/api/materials/" + id, owner).getBody()).containsEntry("text", "내 메모");
    }

    ResponseEntity<Map> saveMemo(String token, UUID id, String memo) {
        return http.put().uri("/api/materials/{id}/memo", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", memo)).retrieve().toEntity(Map.class);
    }

    @Test
    void aMaterialMemoIsLimitedClearedWhenBlankAndOnlyForTheOwner() {
        var owner = login();
        var id = UUID.randomUUID();
        upload(owner, id, "2026-11-03T01:00:00Z", "메모 시험");

        assertThat(saveMemo(owner, id, "선물 후보").getBody()).containsEntry("memo", "선물 후보");
        assertThat(saveMemo(owner, id, "가".repeat(2001)).getBody()).containsEntry("error", "material_invalid");
        assertThat(saveMemo(owner, id, "  ").getBody()).containsEntry("memo", null);
        assertThat(saveMemo(login(), id, "x").getStatusCode().value()).isEqualTo(404);
        // 저장할 때 붙인 메모(링크)도 같은 길이 상한이다.
        var link = uploadForm(owner, UUID.randomUUID(), Map.of("kind", "link", "inputPath", "link_input",
                "savedAt", "2026-11-03T01:00:00Z", "url", "https://example.com", "memo", "가".repeat(2001)));
        assertThat(link.getBody()).containsEntry("error", "material_invalid");
    }

    @Test
    void listIsMostRecentlySavedFirstAndScopedToAccount() {
        var token = login();
        var older = UUID.randomUUID();
        var newer = UUID.randomUUID();
        upload(token, newer, "2026-11-03T02:00:00Z", "나중에 저장");
        upload(token, older, "2026-11-03T01:00:00Z", "먼저 저장");
        upload(login(), UUID.randomUUID(), "2026-11-03T03:00:00Z", "다른 계정");

        var items = list(token);

        assertThat(items).extracting(m -> m.get("id")).containsExactly(newer.toString(), older.toString());
        assertThat(items.get(0)).containsEntry("preview", "나중에 저장").containsEntry("processing", "processing");
    }

    @Test
    void failedCommitLeavesNoOriginalBehind() throws IOException {
        var token = login();
        var id = UUID.randomUUID();

        // PostgreSQL text는 NUL 문자를 거절하므로 원본을 쓴 뒤 커밋이 실패한다.
        var res = upload(token, id, "2026-11-03T01:00:00Z", "a\u0000b");

        assertThat(res.getStatusCode().is5xxServerError()).isTrue();
        assertThat(storedOriginals(token)).isZero();
        assertThat(list(token)).isEmpty();
    }

    @Test
    void missingFieldIsRejectedWithContractError() {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        var res = http.put().uri("/api/materials/{id}", UUID.randomUUID())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + login())
                .contentType(MediaType.MULTIPART_FORM_DATA)
                .body(form).retrieve().toEntity(Map.class);

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "material_invalid");
    }

    @Test
    void uploadOverTheQuotaIsRejectedAndExistingMaterialsStay() throws IOException {
        var token = login();
        var half = "가".repeat(ACCOUNT_QUOTA_BYTES / 3 / 2); // 한글 한 글자 = UTF-8 3바이트
        var first = UUID.randomUUID();
        assertThat(upload(token, first, "2026-11-03T01:00:00Z", half).getStatusCode().value()).isEqualTo(200);
        assertThat(upload(token, UUID.randomUUID(), "2026-11-03T02:00:00Z", half).getStatusCode().value())
                .isEqualTo(200);

        var res = upload(token, UUID.randomUUID(), "2026-11-03T03:00:00Z", "넘치는 메모");

        assertThat(res.getStatusCode().value()).isEqualTo(507);
        assertThat(res.getBody()).containsEntry("error", "server_storage_full");
        assertThat(list(token)).hasSize(2);
        assertThat(storedOriginals(token)).isEqualTo(2);
        assertThat(upload(token, first, "2026-11-03T01:00:00Z", half).getStatusCode().value())
                .as("이미 보관된 자료의 재전송은 거절하지 않는다").isEqualTo(200);
    }

    @Test
    void anotherAccountsIdIsRejectedAsTakenEvenWhenThisAccountIsFull() {
        var owner = login();
        var full = login();
        var id = UUID.randomUUID();
        upload(owner, id, "2026-11-03T01:00:00Z", "내 메모");
        var half = "가".repeat(ACCOUNT_QUOTA_BYTES / 3 / 2);
        upload(full, UUID.randomUUID(), "2026-11-03T01:00:00Z", half);
        upload(full, UUID.randomUUID(), "2026-11-03T02:00:00Z", half);

        var res = upload(full, id, "2026-11-03T03:00:00Z", "가로채기");

        assertThat(res.getStatusCode().value()).isEqualTo(409);
        assertThat(res.getBody()).containsEntry("error", "material_id_taken");
    }

    @Test
    void imageIsKeptAsReceivedWithAThumbnailAndCaptureInfo() throws IOException {
        var token = login();
        var id = UUID.randomUUID();
        var png = ImagesTest.png(800, 400);

        var res = uploadImage(token, id, png, Map.of("capturedAt", "2026-11-02T09:30:00Z",
                "captureLat", "33.46", "captureLng", "126.31", "locationEnabled", "true"));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var detail = get("/api/materials/" + id, token).getBody();
        assertThat(detail).containsEntry("kind", "image").containsEntry("contentType", "image/png")
                .containsEntry("hasThumbnail", true).containsEntry("locationEnabled", true)
                .containsEntry("capturedAt", "2026-11-02T09:30:00Z");
        assertThat(list(token).get(0)).containsEntry("hasThumbnail", true);
        var original = download(token, "/api/materials/" + id + "/original");
        assertThat(original.getBody()).isEqualTo(png);
        assertThat(original.getHeaders().getContentType()).hasToString("image/png");
        var thumb = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(
                download(token, "/api/materials/" + id + "/thumbnail").getBody()));
        assertThat(thumb.getWidth()).isEqualTo(480);
    }

    @Test
    void originalsAndThumbnailsDownloadOnlyWithinTheAccount() throws IOException {
        var owner = login();
        var id = UUID.randomUUID();
        uploadImage(owner, id, ImagesTest.png(10, 10), Map.of());

        var other = login();

        assertThat(download(other, "/api/materials/" + id + "/original").getStatusCode().value()).isEqualTo(404);
        assertThat(download(other, "/api/materials/" + id + "/thumbnail").getStatusCode().value()).isEqualTo(404);
        assertThat(download("not-a-token", "/api/materials/" + id + "/original").getStatusCode().value())
                .isEqualTo(401);
    }

    @Test
    void videosAndArbitraryFilesAreRejected() throws IOException {
        var token = login();
        var mp4 = "\0\0\0\u0018ftypisom\0\0\0\0moov".getBytes(java.nio.charset.StandardCharsets.US_ASCII);

        var res = uploadImage(token, UUID.randomUUID(), mp4, Map.of());

        assertThat(res.getStatusCode().value()).isEqualTo(415);
        assertThat(res.getBody()).containsEntry("error", "material_unsupported_type");
        assertThat(storedOriginals(token)).isZero();
    }

    @Test
    void filesOverTheSizeLimitAreRejected() throws IOException {
        var token = login();
        var big = new byte[MAX_ORIGINAL_BYTES + 1];
        big[0] = (byte) 0xFF;
        big[1] = (byte) 0xD8;
        big[2] = (byte) 0xFF;

        var res = uploadImage(token, UUID.randomUUID(), big, Map.of());

        assertThat(res.getStatusCode().value()).isEqualTo(413);
        assertThat(res.getBody()).containsEntry("error", "material_too_large");
        assertThat(storedOriginals(token)).isZero();
    }

    @Test
    void locationCannotBeEnabledWithoutCoordinates() throws IOException {
        var res = uploadImage(login(), UUID.randomUUID(), ImagesTest.png(4, 4), Map.of("locationEnabled", "true"));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void linkIsSavedWithItsOptionalMemo() {
        var token = login();
        var id = UUID.randomUUID();

        var res = uploadForm(token, id, Map.of("kind", "link", "inputPath", "link_input",
                "savedAt", "2026-11-03T01:00:00Z", "url", "https://example.com/cafe", "memo", "주말에 가 보기"));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(get("/api/materials/" + id, token).getBody()).containsEntry("url", "https://example.com/cafe")
                .containsEntry("memo", "주말에 가 보기").containsEntry("hasThumbnail", false);
        assertThat(list(token).get(0)).containsEntry("preview", "https://example.com/cafe");
        assertThat(download(token, "/api/materials/" + id + "/original").getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void heicGetsItsThumbnailFromTheAppsJpegPreview() throws IOException {
        var token = login();
        var id = UUID.randomUUID();
        var heic = "\0\0\0\u0018ftypheic\0\0\0\0mdat".getBytes(java.nio.charset.StandardCharsets.US_ASCII);
        var out = new java.io.ByteArrayOutputStream();
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(600, 300,
                java.awt.image.BufferedImage.TYPE_INT_RGB), "jpeg", out);

        var res = uploadImage(token, id, heic, Map.of("preview", file(out.toByteArray(), "preview.jpg")));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(get("/api/materials/" + id, token).getBody()).containsEntry("contentType", "image/heic")
                .containsEntry("hasThumbnail", true);
        assertThat(download(token, "/api/materials/" + id + "/original").getBody()).isEqualTo(heic);
    }

    @Test
    void linksWithNonAsciiPathsAreAccepted() {
        var res = uploadForm(login(), UUID.randomUUID(), Map.of("kind", "link", "inputPath", "link_input",
                "savedAt", "2026-11-03T01:00:00Z", "url", "https://ko.wikipedia.org/wiki/제주"));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void appCanReadTheOriginalSizeLimit() {
        assertThat(get("/api/storage/limits", login()).getBody())
                .containsEntry("maxOriginalBytes", MAX_ORIGINAL_BYTES);
    }

    @Test
    void nonWebLinksAreRejected() {
        var res = uploadForm(login(), UUID.randomUUID(), Map.of("kind", "link", "inputPath", "link_input",
                "savedAt", "2026-11-03T01:00:00Z", "url", "javascript:alert(1)"));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void twoAccountsRacingForTheSameNewIdGetSavedAndTakenNeverAServerError() throws Exception {
        var a = login();
        var b = login();
        var statuses = ConcurrentHashMap.<Integer>newKeySet();
        try (var pool = Executors.newFixedThreadPool(2)) {
            for (int i = 0; i < 20; i++) {
                var id = UUID.randomUUID();
                var start = new CountDownLatch(1);
                var first = pool.submit(() -> { start.await(); return upload(a, id, "2026-11-03T01:00:00Z", "a"); });
                var second = pool.submit(() -> { start.await(); return upload(b, id, "2026-11-03T01:00:00Z", "b"); });
                start.countDown();
                var codes = List.of(first.get().getStatusCode().value(), second.get().getStatusCode().value());
                statuses.addAll(codes);
                assertThat(codes).as("한쪽만 보관되고 다른 쪽은 409").containsExactlyInAnyOrder(200, 409);
            }
        }
        assertThat(statuses).doesNotContain(500);
    }

    @Test
    void captureInfoIsOnlyAcceptedForPhotos() {
        var token = login();
        var link = Map.<String, Object>of("kind", "link", "inputPath", "link_input",
                "savedAt", "2026-11-03T01:00:00Z", "url", "https://example.com");
        for (var extra : List.of(Map.of("capturedAt", "2026-11-02T09:30:00Z"), Map.of("captureLat", "33.4"),
                Map.of("captureLng", "126.3"), Map.of("locationEnabled", "false"))) {
            var fields = new HashMap<String, Object>(link);
            fields.putAll(extra);

            var res = uploadForm(token, UUID.randomUUID(), fields);

            assertThat(res.getStatusCode().value()).as(extra.toString()).isEqualTo(400);
            assertThat(res.getBody()).containsEntry("error", "material_invalid");
        }
        var res = uploadForm(token, UUID.randomUUID(), Map.of("kind", "text", "inputPath", "text_input",
                "savedAt", "2026-11-03T01:00:00Z", "text", "메모", "captureLat", "33.4", "captureLng", "126.3"));
        assertThat(res.getStatusCode().value()).isEqualTo(400);
    }

    @Test
    void locationEnabledMustBeTrueOrFalse() throws IOException {
        var res = uploadImage(login(), UUID.randomUUID(), ImagesTest.png(4, 4), Map.of("locationEnabled", "yes"));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "material_invalid");
    }

    @Test
    void downloadsTellBrowsersNotToSniffTheContentType() throws IOException {
        var token = login();
        var id = UUID.randomUUID();
        uploadImage(token, id, ImagesTest.png(10, 10), Map.of());

        for (var path : List.of("/original", "/thumbnail")) {
            assertThat(download(token, "/api/materials/" + id + path).getHeaders().getFirst("X-Content-Type-Options"))
                    .as(path).isEqualTo("nosniff");
        }
    }

    @Test
    void sharedMaterialsComeInThroughShareInAndAnImageKeepsTheLinkThatCameWithIt() throws IOException {
        var token = login();
        var image = UUID.randomUUID();
        var res = uploadImage(token, image, ImagesTest.png(8, 8), Map.of("inputPath", "share_in",
                "sharedUrl", "https://cafe.example/bomnal", "sharedText", "애월 카페"));
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(get("/api/materials/" + image, token).getBody()).containsEntry("inputPath", "share_in")
                .containsEntry("sharedUrl", "https://cafe.example/bomnal").containsEntry("sharedText", "애월 카페");

        for (var kind : List.of(Map.<String, Object>of("kind", "text", "text", "공유한 글"),
                Map.<String, Object>of("kind", "link", "url", "https://x.example/a"))) {
            var fields = new HashMap<String, Object>(kind);
            fields.putAll(Map.of("inputPath", "share_in", "savedAt", "2026-11-03T01:00:00Z"));
            assertThat(uploadForm(token, UUID.randomUUID(), fields).getStatusCode().value()).as(kind.toString())
                    .isEqualTo(200);
        }
    }

    @Test
    void onlyImagesCarryALinkThatCameWithThem() {
        var res = uploadForm(login(), UUID.randomUUID(), Map.of("kind", "text", "inputPath", "share_in",
                "savedAt", "2026-11-03T01:00:00Z", "text", "글", "sharedUrl", "https://x.example/a"));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "material_invalid");
    }

    @Test
    void blankTextIsRejected() {
        var res = upload(login(), UUID.randomUUID(), "2026-11-03T01:00:00Z", "  ");

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "material_invalid");
    }

    @Test
    void uploadRequiresSession() {
        var res = upload("not-a-token", UUID.randomUUID(), "2026-11-03T01:00:00Z", "x");

        assertThat(res.getStatusCode().value()).isEqualTo(401);
    }
}
