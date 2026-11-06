package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.analysis.AiBudget;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.linking.LinkFixture;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.io.IOException;
import java.net.URI;
import java.nio.file.Files;
import java.time.Instant;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 계정 삭제(#72): 접근 차단(한 트랜잭션) → 자료 삭제 작업. 다른 계정의 자료는 그대로 남는지 함께 본다.
 * HTTP로만 확인하고, 지워졌는지는 DB에 남은 행이 없는지로 본다(삭제된 계정은 API로 읽을 수 없다).
 */
@SuppressWarnings("unchecked")
class AccountDeletionTest extends LinkFixture {

    @Autowired
    AiBudget budget;

    @Autowired
    MaterialService materials;

    ResponseEntity<Map> deleteAccount(String as) {
        return http.delete().uri("/api/me").header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .retrieve().toEntity(Map.class);
    }

    String emailLogin(String email, String device) {
        clock.advance(java.time.Duration.ofMinutes(2)); // 같은 이메일의 재발송 간격
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", device))
                .getBody().get("token");
    }

    String accountOf(String as) {
        return (String) get("/api/me", as).getBody().get("accountId");
    }

    long rows(String table, String account) {
        return db.sql("select count(*) from " + table + " where account_id = cast(:a as uuid)").param("a", account)
                .query(Long.class).single();
    }

    String originalKey(UUID material) {
        return db.sql("select original_key from materials where id = :id").param("id", material)
                .query(String.class).single();
    }

    ResponseEntity<Map> upload(String as, String text) {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", text);
        return http.put().uri("/api/materials/{id}", UUID.randomUUID()).header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
    }

    static void assertAccountDeleted(ResponseEntity<?> res) {
        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat((Map<String, Object>) res.getBody()).containsEntry("error", "account_deleted");
    }

    /** 대상 하나에 공유 페이지를 만들고 받는 사람 주소를 돌려준다. */
    String shareOf(UUID material, String as) {
        var org = (Map<String, Object>) get("/api/materials/" + material, as).getBody().get("organization");
        var item = ((List<Map<String, Object>>) org.get("items")).getFirst();
        var target = (String) ((Map<String, Object>) item.get("link")).get("targetId");
        var selection = new HashMap<String, Object>(Map.of("materialIds", List.of(material), "includeAi", false,
                "includeMemo", false, "includeMap", false));
        var preview = http.post().uri("/api/targets/{t}/share/preview", target)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + as).body(selection).retrieve().toEntity(Map.class);
        selection.put("fingerprint", preview.getBody().get("fingerprint"));
        var created = http.post().uri("/api/targets/{t}/share", target)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + as).body(selection).retrieve().toEntity(Map.class);
        assertThat(created.getStatusCode().value()).isEqualTo(201);
        return URI.create((String) created.getBody().get("url")).getPath();
    }

    int openShare(String path) {
        return http.get().uri(path).retrieve().toEntity(String.class).getStatusCode().value();
    }

    @Test
    void deletingBlocksEverySessionTheShareWebAndUploadsBeforeAnyDataIsDeleted() {
        var account = accountOf(token);
        var otherDevice = emailLogin((String) get("/api/me", token).getBody().get("email"), "device-2");
        var material = save(mention("책방 무사", "", "식별"));
        var share = shareOf(material, token);
        assertThat(openShare(share)).isEqualTo(200);

        assertThat(deleteAccount(token).getStatusCode().value()).isEqualTo(204);

        assertAccountDeleted(get("/api/me", token));
        assertAccountDeleted(get("/api/me", otherDevice));
        assertAccountDeleted(get("/api/materials", otherDevice));
        assertAccountDeleted(upload(otherDevice, "삭제 뒤 업로드"));
        assertAccountDeleted(http.post().uri("/api/materials/{id}/reanalyze", material)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + otherDevice).retrieve().toEntity(Map.class));
        // 응답을 못 받은 앱이 다시 보내도 같은 결과(이미 삭제됨)를 받는다.
        assertAccountDeleted(deleteAccount(token));
        assertThat(openShare(share)).isEqualTo(410);
        assertThat(db.sql("select end_reason from share_pages where account_id = cast(:a as uuid)")
                .param("a", account).query(String.class).list()).containsOnly("account_deleted");
        assertThat(db.sql("select count(*) from sessions where account_id = cast(:a as uuid) and revoked_at is null")
                .param("a", account).query(Long.class).single()).isZero();
        // 접근은 막혔지만 자료는 아직 작업을 기다린다.
        assertThat(db.sql("select status from accounts where id = cast(:a as uuid)").param("a", account)
                .query(String.class).single()).isEqualTo("deleting");
        assertThat(rows("materials", account)).isEqualTo(1);
    }

    @Test
    void theDataJobDeletesOnlyThatAccountsOriginalsMaterialsAndResultsAndRecordsBothTimes() {
        var account = accountOf(token);
        var material = save(place("책방 무사", "", "서점", "조용함"));
        http.put().uri("/api/targets/{id}/memo", link(material).get("targetId"))
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(Map.of("memo", "주말에")).retrieve()
                .toBodilessEntity();
        shareOf(material, token);
        var original = ORIGINALS_DIR.resolve(originalKey(material));

        var other = signUp();
        var kept = save(place("책방 무사", "", "서점", "조용함"), other);
        var keptOriginal = ORIGINALS_DIR.resolve(originalKey(kept));
        var keptShare = shareOf(kept, other);

        assertThat(deleteAccount(token).getStatusCode().value()).isEqualTo(204);
        clock.advance(java.time.Duration.ofMinutes(1));
        runAllPendingJobs();

        for (var table : List.of("materials", "items", "info_values", "item_links", "targets", "class_values",
                "map_infos", "bundles", "suggestions", "share_pages")) {
            assertThat(rows(table, account)).as(table).isZero();
        }
        assertThat(original).doesNotExist();
        var times = db.sql("select status, blocked_at, deleted_at from accounts where id = cast(:a as uuid)")
                .param("a", account).query().singleRow();
        assertThat(times.get("status")).isEqualTo("deleted");
        assertThat(((java.sql.Timestamp) times.get("deleted_at")).toInstant())
                .isAfter(((java.sql.Timestamp) times.get("blocked_at")).toInstant());
        assertThat(db.sql("select status from jobs where account_id = cast(:a as uuid) and kind = 'delete_account_data'")
                .param("a", account).query(String.class).single()).isEqualTo("succeeded");

        // 다른 계정은 그대로다.
        assertThat(get("/api/materials/" + kept, other).getStatusCode().value()).isEqualTo(200);
        assertThat(keptOriginal).exists();
        assertThat(targets(other)).hasSize(1);
        assertThat(openShare(keptShare)).isEqualTo(200);
    }

    @Test
    void theSameIdentityLogsInAgainIntoANewEmptyAccountWhileDeletingAndAfterDeleted() {
        var email = "again-" + UUID.randomUUID() + "@example.com";
        var first = emailLogin(email, "device-1");
        var firstAccount = accountOf(first);
        save(mention("책방 무사", "", "식별"), first);
        assertThat(deleteAccount(first).getStatusCode().value()).isEqualTo(204);

        // 삭제 작업 전(deleting)에도 새 빈 계정이다.
        var second = emailLogin(email, "device-1");
        var secondAccount = accountOf(second);
        assertThat(secondAccount).isNotEqualTo(firstAccount);
        assertThat((List<?>) get("/api/materials", second).getBody().get("materials")).isEmpty();
        assertThat(targets(second)).isEmpty();

        runAllPendingJobs();
        assertThat(deleteAccount(second).getStatusCode().value()).isEqualTo(204);
        runAllPendingJobs();
        var third = emailLogin(email, "device-1");
        assertThat(accountOf(third)).isNotIn(firstAccount, secondAccount);
        assertThat(get("/api/me", third).getBody()).containsEntry("email", email);
    }

    @ParameterizedTest
    @ValueSource(strings = {"google", "kakao"})
    void aSocialIdentityAlsoComesBackAsANewEmptyAccount(String provider) {
        var subject = provider + "-sub-" + UUID.randomUUID();
        var first = social(provider, subject);
        var firstAccount = accountOf(first);
        save(mention("책방 무사", "", "식별"), first);
        assertThat(deleteAccount(first).getStatusCode().value()).isEqualTo(204);

        var second = social(provider, subject);
        assertThat(accountOf(second)).isNotEqualTo(firstAccount);
        assertThat((List<?>) get("/api/materials", second).getBody().get("materials")).isEmpty();
        // 다시 로그인해도 삭제 중인 이전 계정은 되살아나지 않는다.
        assertAccountDeleted(get("/api/me", first));
    }

    String social(String provider, String subject) {
        var nonce = (String) post("/api/auth/nonce", Map.of()).getBody().get("nonce");
        return (String) post("/api/auth/" + provider + "/session", Map.of("idToken",
                social.idToken(provider, subject, "s@example.com", nonce), "nonce", nonce, "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    @Test
    void waitingJobsAreCancelledAndBudgetResumeDoesNotRunThem() {
        var account = accountOf(token);
        var waiting = save(FakeClaudeGateway.defaultJson("메모"));
        assertThat(upload(token, "아직 정리 전").getStatusCode().value()).isEqualTo(200);
        http.post().uri("/api/materials/{id}/reanalyze", waiting).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();
        // 예산을 기다리는 작업(대기 상태 자체는 AnalysisTest가 만든다)
        db.sql("update jobs set status = 'waiting_budget' where material_id = :m and status = 'queued'")
                .param("m", waiting).update();
        claude.reset();

        assertThat(deleteAccount(token).getStatusCode().value()).isEqualTo(204);

        assertThat(db.sql("""
                        select status from jobs where account_id = cast(:a as uuid) and kind <> 'delete_account_data'
                        and status <> 'succeeded'""")
                .param("a", account).query(String.class).list()).hasSize(2).containsOnly("cancelled");
        budget.checkAndResume();
        runAllPendingJobs();
        assertThat(claude.requests).isEmpty();
    }

    @Test
    void aResultThatArrivesAfterDeletionStartedIsNotApplied() {
        var account = accountOf(token);
        var material = save(FakeClaudeGateway.defaultJson("메모"));
        http.post().uri("/api/materials/{id}/reanalyze", material).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();

        claude.reset();
        // 모델이 답하는 사이에 계정 삭제가 시작된다.
        claude.thenRespondAfter(() -> assertThat(deleteAccount(token).getStatusCode().value()).isEqualTo(204),
                mention("책방 무사", "", "식별"));
        assertThat(worker.runOnce("test-worker")).isTrue();

        assertThat(claude.requests).hasSize(1);
        assertThat(rows("items", account)).isZero();
        assertThat(rows("targets", account)).isZero();
        assertThat(db.sql("select status from jobs where material_id = :m order by id desc limit 1")
                .param("m", material).query(String.class).single()).isEqualTo("cancelled");
    }

    @Test
    void anUploadThatReachesTheDatabaseAfterDeletionStartedIsRolledBack() throws Exception {
        var account = UUID.fromString(accountOf(token));
        assertThat(deleteAccount(token).getStatusCode().value()).isEqualTo(204);
        var before = countFiles();

        // 요청 확인을 삭제 전에 통과한 업로드가 삭제 시작 뒤에 기록에 닿는 경우. HTTP로는 그 틈을 만들 수 없어
        // 확인을 통과한 뒤의 서비스를 직접 부른다(동시 실행 순서는 계정 행 잠금이 정한다: JobQueue.enqueue).
        var late = new MaterialService.NewMaterial(UUID.randomUUID(), "text", "text_input",
                Instant.parse("2026-11-05T01:00:00Z"), "늦은 업로드", null, null, null, null, null, null, null, null,
                null, null, null);
        assertThatThrownBy(() -> materials.upload(new CurrentAccount(account), late))
                .isInstanceOfSatisfying(ApiException.class, e -> assertThat(e.code).isEqualTo("account_deleted"));

        assertThat(rows("materials", account.toString())).isZero();
        assertThat(rows("jobs", account.toString())).isEqualTo(
                db.sql("select count(*) from jobs where account_id = :a and kind = 'delete_account_data'")
                        .param("a", account).query(Long.class).single());
        assertThat(countFiles()).isEqualTo(before);
    }

    long countFiles() throws IOException {
        try (var files = Files.walk(ORIGINALS_DIR)) {
            return files.filter(Files::isRegularFile).count();
        }
    }
}
