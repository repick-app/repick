package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.io.IOException;
import java.nio.file.Files;
import java.util.List;
import java.util.Map;
import java.util.UUID;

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
                .containsEntry("processing", "organizing");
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
        assertThat(items.get(0)).containsEntry("preview", "나중에 저장").containsEntry("processing", "organizing");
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
