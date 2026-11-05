package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.LinkedMultiValueMap;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;

import static org.assertj.core.api.Assertions.assertThat;

class AnalysisTest extends S1Test {

    @Autowired
    JdbcClient db;

    @Autowired
    JobQueue queue;

    @Autowired
    ResultApplier applier;

    @Autowired
    AiBudget budget;

    String token;

    @BeforeEach
    void setUp() {
        runAllPendingJobs(); // 다른 테스트가 남긴 작업을 먼저 비운다
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    @AfterEach
    void releaseWaitingJobs() {
        // 예산 대기는 모든 작업을 멈추므로 다음 테스트 전에 풀어 둔다.
        budget.checkAndResume();
        runAllPendingJobs();
    }

    /** 요청 본문의 마지막 줄 = 저장한 텍스트 */
    static String lastLine(ClaudeGateway.ExtractRequest request) {
        return request.text().lines().reduce((a, b) -> b).orElse("");
    }

    UUID uploadText(String text) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-03T01:00:00Z");
        form.add("text", text);
        var res = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return id;
    }

    Map<String, Object> detail(UUID id) {
        return get("/api/materials/" + id, token).getBody();
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> organization(UUID id) {
        return (Map<String, Object>) detail(id).get("organization");
    }

    List<Map<String, Object>> runs(UUID materialId) {
        return db.sql("""
                        select r.attempt, r.stage, r.model, r.prompt_version, r.schema_version, r.input_tokens,
                               r.output_tokens, r.cost_usd, r.outcome, r.canned_response, r.input_transform::text as transform
                        from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :material order by r.id
                        """)
                .param("material", materialId).query().listOfRows();
    }

    static final String CAFE = """
            {"material": {"page_kind": "상세/본문", "descriptive_title": "제주 애월 바다가 보이는 카페 소개",
              "summary": "애월 해안 카페의 메뉴와 분위기를 소개한다.", "keywords": ["제주", "카페", "애월", "카페"],
              "source": {"title": "", "author_or_channel": "여행채널", "url": ""}, "unreadable_regions": []},
             "mentions": [{"mention_no": 1, "legible_clues": [{"text": "카페 봄날 애월점", "location": "상단 간판"}],
               "target_name": "카페 봄날", "identity_unit": "애월점", "target_type": "장소", "status": "식별",
               "supplement_needed": "불필요",
               "attributes": [{"name": "대표 메뉴", "value": "한라봉 에이드", "basis": "원본에서 읽음"},
                              {"name": "분위기", "value": "바다 전망", "basis": "추정"}],
               "classifications": [{"axis": "종류", "value": "카페", "basis": "추정"},
                                   {"axis": "지역", "value": "제주 애월", "basis": "원본에서 읽음"}],
               "reason": "간판에 상호와 지점명이 보인다."}]}
            """;

    @Test
    @SuppressWarnings("unchecked")
    void organizeResultIsAppliedWithItemsStatusesAndBasis() {
        claude.thenRespond(CAFE);
        var id = uploadText("애월 카페 메모");
        assertThat(detail(id)).containsEntry("processing", "processing");

        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "done");
        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle"))
                .containsEntry("value", "제주 애월 바다가 보이는 카페 소개").containsEntry("basis", "inferred");
        assertThat((List<Map<String, Object>>) org.get("keywords")).extracting(k -> k.get("value"))
                .containsExactlyInAnyOrder("제주", "카페", "애월");
        var item = ((List<Map<String, Object>>) org.get("items")).get(0);
        assertThat(item).containsEntry("status", "identified").containsEntry("targetType", "place")
                .containsEntry("reason", "간판에 상호와 지점명이 보인다.");
        assertThat((Map<String, Object>) item.get("name")).containsEntry("value", "카페 봄날")
                .containsEntry("basis", "original");
        assertThat((List<Map<String, Object>>) item.get("attributes"))
                .extracting(a -> a.get("key") + "=" + a.get("value") + "/" + a.get("basis"))
                .containsExactlyInAnyOrder("대표 메뉴=한라봉 에이드/original", "분위기=바다 전망/inferred");
        assertThat((List<Map<String, Object>>) item.get("classifications"))
                .extracting(c -> c.get("key") + "=" + c.get("value"))
                .containsExactlyInAnyOrder("kind=카페", "region=제주 애월");
        var list = (List<Map<String, Object>>) get("/api/materials", token).getBody().get("materials");
        assertThat(list.get(0)).containsEntry("title", "제주 애월 바다가 보이는 카페 소개")
                .containsEntry("processing", "done");
    }

    @Test
    void everyModelCallLeavesARunRecord() {
        var id = uploadText("기록 확인");

        runAllPendingJobs();

        assertThat(runs(id)).singleElement().satisfies(run -> {
            assertThat(run).containsEntry("attempt", 1).containsEntry("stage", "A")
                    .containsEntry("model", "claude-sonnet-5-5").containsEntry("prompt_version", OrganizeMaterial.PROMPT_VERSION)
                    .containsEntry("schema_version", OrganizeOutput.SCHEMA_VERSION).containsEntry("input_tokens", 1200)
                    .containsEntry("output_tokens", 300).containsEntry("outcome", "ok")
                    .containsEntry("canned_response", true);
            assertThat(run.get("cost_usd")).hasToString("0.005400");
        });
        assertThat(claude.requests).singleElement().satisfies(request -> {
            assertThat(request.model()).isEqualTo("claude-sonnet-5-5");
            assertThat(request.text()).contains("기록 확인");
            assertThat(request.schemaJson()).contains("descriptive_title");
        });
    }

    @Test
    void aTipWithoutTargetsIsOrganizedAndNotAProblem() {
        var id = uploadText("니트는 접어서 보관하면 늘어나지 않는다");

        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "done").containsEntry("problem", null);
        assertThat(organization(id)).containsEntry("items", List.of());
    }

    @Test
    void transientErrorsAreRetriedWithBackoffAndRecorded() {
        claude.thenFail(ClaudeGateway.ErrorClass.TRANSIENT);
        claude.thenFail(ClaudeGateway.ErrorClass.TRANSIENT);
        var id = uploadText("재시도 메모");

        runAllPendingJobs();
        assertThat(detail(id)).containsEntry("processing", "processing");
        clock.advance(Duration.ofSeconds(9));
        runAllPendingJobs();
        assertThat(runs(id)).hasSize(1);
        clock.advance(Duration.ofSeconds(1)); // 첫 재시도 10초 뒤
        runAllPendingJobs();
        clock.advance(Duration.ofSeconds(20)); // 두 번째 재시도 20초 뒤
        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "done");
        assertThat(runs(id)).extracting(r -> r.get("attempt") + ":" + r.get("outcome"))
                .containsExactly("1:transient_error", "2:transient_error", "3:ok");
    }

    @Test
    @SuppressWarnings("unchecked")
    void exceedingRetriesBecomesAProblemAndKeepsThePreviousResult() {
        claude.thenRespond(CAFE);
        var id = uploadText("다시 정리할 메모");
        runAllPendingJobs();
        for (int i = 0; i < 4; i++) claude.thenFail(ClaudeGateway.ErrorClass.TRANSIENT);

        assertThat(post("/api/materials/" + id + "/organize", token).getStatusCode().value()).isEqualTo(202);
        assertThat(post("/api/materials/" + id + "/organize", token).getStatusCode().value()).isEqualTo(409);
        runAllPendingJobs();
        for (var wait : List.of(10, 20, 40)) {
            clock.advance(Duration.ofSeconds(wait));
            runAllPendingJobs();
        }

        var detail = detail(id);
        assertThat(detail).containsEntry("processing", "problem");
        assertThat((Map<String, Object>) detail.get("problem")).containsEntry("stage", "A")
                .containsEntry("errorClass", "transient");
        assertThat((Map<String, Object>) organization(id).get("descriptiveTitle"))
                .containsEntry("value", "제주 애월 바다가 보이는 카페 소개");
        var list = (List<Map<String, Object>>) get("/api/materials", token).getBody().get("materials");
        assertThat(list.get(0)).containsEntry("processing", "problem");
    }

    @Test
    void permanentErrorsBecomeAProblemWithoutRetry() {
        claude.thenFail(ClaudeGateway.ErrorClass.PERMANENT);
        var permanent = uploadText("영구 오류");

        runAllPendingJobs();

        assertThat(detail(permanent)).containsEntry("processing", "problem");
        assertThat(runs(permanent)).extracting(r -> r.get("outcome")).containsExactly("permanent_error");
    }

    @Test
    void aRepeatedSchemaViolationBecomesAProblemAfterOneRetry() {
        claude.thenRespond("{\"material\": {\"page_kind\": \"엉뚱한 값\"}}");
        claude.thenRespond("not json");
        var invalid = uploadText("스키마 위반");

        runAllPendingJobs();
        assertThat(detail(invalid)).containsEntry("processing", "processing");
        clock.advance(Duration.ofSeconds(10));
        runAllPendingJobs();

        assertThat(detail(invalid).get("problem")).isEqualTo(Map.of("stage", "A", "errorClass", "schema_violation"));
        assertThat(runs(invalid)).extracting(r -> r.get("outcome")).containsExactly("schema_violation", "schema_violation");
        assertThat(detail(invalid).get("organization")).isNull();
    }

    @Test
    void anExhaustedBudgetMakesThatJobAndTheNextOnesWaitInsteadOfFailing() {
        claude.thenFail(ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED);
        var first = uploadText("예산 소진 메모");
        var second = uploadText("뒤에 온 메모");

        runAllPendingJobs();

        assertThat(detail(first)).containsEntry("processing", "waiting_budget").containsEntry("problem", null);
        assertThat(detail(second)).containsEntry("processing", "waiting_budget").containsEntry("problem", null);
        assertThat(runs(first)).extracting(r -> r.get("outcome")).containsExactly("budget_exhausted");
        assertThat(runs(second)).isEmpty(); // 기다리는 동안 새 작업은 모델을 부르지 않는다
    }

    ResponseEntity<Map> putJson(String path, Object body, String as) {
        return http.put().uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + as).body(body).retrieve()
                .toEntity(Map.class);
    }

    @Test
    @SuppressWarnings("unchecked")
    void whileWaitingForBudgetTheUserCanAddAMemoAndAClassificationToTheMaterial() {
        claude.thenFail(ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED);
        var id = uploadText("카페 메뉴판 사진 메모");
        runAllPendingJobs();
        assertThat(detail(id)).containsEntry("processing", "waiting_budget");

        // 자료 자체에 메모를 붙인다(대상 메모가 아니다).
        var memo = putJson("/api/materials/" + id + "/memo", Map.of("memo", "엄마 생일 선물 후보"), token);
        assertThat(memo.getStatusCode().value()).isEqualTo(200);
        assertThat(memo.getBody()).containsEntry("memo", "엄마 생일 선물 후보").containsEntry("processing", "waiting_budget");
        var classification = new java.util.HashMap<String, Object>();
        classification.put("itemId", null);
        classification.put("descriptiveTitle", null);
        classification.put("keywords", List.of());
        classification.put("classifications", List.of(Map.of("axis", "topic", "value", "선물")));
        assertThat(putJson("/api/materials/" + id + "/organization", classification, token).getStatusCode().value())
                .isEqualTo(200);

        assertThat(detail(id)).containsEntry("processing", "waiting_budget").containsEntry("memo", "엄마 생일 선물 후보");
        assertThat((List<Map<String, Object>>) organization(id).get("classifications"))
                .extracting(c -> c.get("key") + "=" + c.get("value") + "/" + c.get("basis"))
                .containsExactly("topic=선물/user");
        // 메모는 다시 찾기에 쓰인다.
        var hits = (List<Map<String, Object>>) get("/api/search?q=" + "생일", token).getBody().get("materials");
        assertThat(hits).extracting(h -> h.get("id")).contains(id.toString());

        // 예산이 돌아와 정리돼도 직접 더한 메모·분류는 그대로다.
        clock.advance(Duration.ofDays(31));
        budget.checkAndResume();
        runAllPendingJobs();
        assertThat(detail(id)).containsEntry("processing", "done").containsEntry("memo", "엄마 생일 선물 후보");
        assertThat((List<Map<String, Object>>) organization(id).get("classifications"))
                .extracting(c -> c.get("key") + "=" + c.get("value")).containsExactly("topic=선물");
    }

    @Test
    void aMaterialMemoIsLimitedClearedWhenBlankAndOnlyForTheOwner() {
        var id = uploadText("메모 시험");
        runAllPendingJobs();

        assertThat(putJson("/api/materials/" + id + "/memo", Map.of("memo", "가".repeat(2001)), token)
                .getBody()).containsEntry("error", "material_invalid");
        assertThat(putJson("/api/materials/" + id + "/memo", Map.of("memo", "  "), token).getBody())
                .containsEntry("memo", null);
        var email = "other-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        var other = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-2"))
                .getBody().get("token");
        assertThat(putJson("/api/materials/" + id + "/memo", Map.of("memo", "x"), other).getStatusCode().value())
                .isEqualTo(404);
    }

    @Test
    void thePeriodicCheckResumesWaitingJobsInTheOrderTheyWereSaved() {
        claude.thenFail(ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED);
        var first = uploadText("첫 번째");
        var second = uploadText("두 번째");
        var third = uploadText("세 번째");
        runAllPendingJobs();
        var before = claude.requests.size();

        budget.checkAndResume();
        assertThat(detail(first)).containsEntry("processing", "processing");
        runAllPendingJobs();

        assertThat(claude.requests.subList(before, claude.requests.size()))
                .extracting(AnalysisTest::lastLine)
                .containsExactly("첫 번째", "두 번째", "세 번째");
        for (var id : List.of(first, second, third)) assertThat(detail(id)).containsEntry("processing", "done");
    }

    @Test
    void resumingSkipsMaterialsDeletedWhileWaiting() {
        claude.thenFail(ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED);
        var kept = uploadText("남은 메모");
        var deleted = uploadText("지운 메모");
        runAllPendingJobs();
        // 자료 삭제 기능(#60) 전이라 행을 직접 지운다.
        db.sql("delete from materials where id = :id").param("id", deleted).update();
        var before = claude.requests.size();

        budget.checkAndResume();
        runAllPendingJobs();

        assertThat(claude.requests.subList(before, claude.requests.size()))
                .extracting(AnalysisTest::lastLine)
                .containsExactly("남은 메모");
        assertThat(detail(kept)).containsEntry("processing", "done");
        assertThat(db.sql("select status from jobs where material_id = :id").param("id", deleted)
                .query(String.class).single()).isEqualTo("cancelled");
    }

    @Test
    void reachingThePeriodCostCapMakesNewJobsWaitUntilThePeriodPasses() {
        claude.thenRespondCosting(CAFE, "25"); // 기간 상한 $20을 넘긴다
        var spent = uploadText("비싼 메모");
        runAllPendingJobs();
        var next = uploadText("상한 뒤 메모");
        try {
            runAllPendingJobs();

            assertThat(detail(spent)).containsEntry("processing", "done");
            assertThat(detail(next)).containsEntry("processing", "waiting_budget").containsEntry("problem", null);

            budget.checkAndResume(); // 아직 같은 기간이면 이어 가지 않는다
            runAllPendingJobs();
            assertThat(detail(next)).containsEntry("processing", "waiting_budget");
        } finally {
            // 실패해도 비용이 기간 밖으로 나가야 다음 테스트가 상한에 막히지 않는다.
            clock.advance(Duration.ofDays(31));
        }
        budget.checkAndResume();
        runAllPendingJobs();
        assertThat(detail(next)).containsEntry("processing", "done");
    }

    @Test
    void resumingSkipsAccountsThatAreNoLongerActive() {
        claude.thenFail(ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED);
        var waiting = uploadText("탈퇴 중 계정 메모");
        runAllPendingJobs();
        var account = db.sql("select account_id from materials where id = :id").param("id", waiting)
                .query(UUID.class).single();
        // 계정 삭제 기능 전이라 상태를 직접 바꾼다.
        db.sql("update accounts set status = 'deleting' where id = :id").param("id", account).update();
        var before = claude.requests.size();

        budget.checkAndResume();
        runAllPendingJobs();

        assertThat(claude.requests).hasSize(before);
        assertThat(db.sql("select status from jobs where material_id = :id").param("id", waiting)
                .query(String.class).single()).isEqualTo("cancelled");
    }

    @Test
    void anUnexpectedErrorEndsTheJobAsAProblemInsteadOfLeavingItRunning() {
        claude.thenThrow(new IllegalStateException("boom"));
        var id = uploadText("예상 못 한 오류");

        runAllPendingJobs();
        clock.advance(Duration.ofMinutes(10));
        runAllPendingJobs();

        assertThat(detail(id)).containsEntry("processing", "problem");
        assertThat(claude.requests).hasSize(1);
    }

    @Test
    void aJobTakenOverTooManyTimesIsStoppedWithoutAnotherModelCall() {
        var id = uploadText("계속 멈추는 작업");
        for (int i = 0; i < 4; i++) {
            assertThat(queue.claim("crashing-" + i)).isPresent(); // 가져간 뒤 끝내지 못함
            clock.advance(Duration.ofMinutes(6));
        }

        assertThat(worker.runOnce("last-worker")).isTrue();

        assertThat(detail(id)).containsEntry("processing", "problem");
        assertThat(claude.requests).isEmpty();
    }

    @Test
    void twoWorkersClaimingAtOnceApplyTheResultOnce() throws Exception {
        var id = uploadText("동시 획득");
        var start = new CountDownLatch(1);
        try (var pool = Executors.newFixedThreadPool(2)) {
            var a = pool.submit(() -> { start.await(); return worker.runOnce("worker-a"); });
            var b = pool.submit(() -> { start.await(); return worker.runOnce("worker-b"); });
            start.countDown();
            assertThat(List.of(a.get(), b.get())).containsExactlyInAnyOrder(true, false);
        }

        assertThat(runs(id)).hasSize(1);
        assertThat(db.sql("select count(*) from info_values where material_id = :m and field = 'descriptive_title'")
                .param("m", id).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void aJobWhoseLeaseExpiredIsTakenOverAndTheOldOwnerCannotApply() {
        var id = uploadText("임대 만료");
        var crashed = queue.claim("crashed-worker").orElseThrow();
        assertThat(worker.runOnce("second-worker")).isFalse(); // 임대 중에는 가져가지 못한다

        clock.advance(Duration.ofMinutes(6));
        assertThat(worker.runOnce("second-worker")).isTrue();

        assertThat(detail(id)).containsEntry("processing", "done");
        assertThat(runs(id)).extracting(r -> r.get("attempt")).containsExactly(2);
        var late = applier.apply(crashed, "crashed-worker",
                assertDoesNotThrowParse(FakeClaudeGateway.defaultJson("늦은 결과")), Map.of(), "fp");
        assertThat(late).isEqualTo(ResultApplier.Outcome.LOST_LEASE);
        assertThat(db.sql("select value_text from info_values where material_id = :m and field = 'descriptive_title' and state = 'current'")
                .param("m", id).query(String.class).single()).isEqualTo("정리: 임대 만료");
    }

    @Test
    void heicIsConvertedToFullResolutionJpegForAnalysisOnlyAndTheOriginalStays() throws Exception {
        var heic = heicSample(300, 200);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "image");
        form.add("inputPath", "camera");
        form.add("savedAt", "2026-11-03T01:00:00Z");
        form.add("file", new org.springframework.core.io.ByteArrayResource(heic) {
            @Override
            public String getFilename() {
                return "photo.heic";
            }
        });
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();

        runAllPendingJobs();

        var image = claude.requests.getLast().images().getFirst();
        assertThat(image.mediaType()).isEqualTo("image/jpeg");
        var decoded = javax.imageio.ImageIO.read(new java.io.ByteArrayInputStream(image.bytes()));
        assertThat(decoded.getWidth()).isEqualTo(300);
        assertThat(decoded.getHeight()).isEqualTo(200);
        assertThat(runs(id).getFirst().get("transform").toString()).contains("image/heic -> image/jpeg");
        assertThat(http.get().uri("/api/materials/" + id + "/original")
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().body(byte[].class)).isEqualTo(heic);
    }

    /** HEIC 표본은 시스템 변환 도구로 만든다. 도구가 없으면 이 테스트를 건너뛴다. */
    private static byte[] heicSample(int width, int height) throws Exception {
        var dir = java.nio.file.Files.createTempDirectory("repick-heic-sample-");
        var png = dir.resolve("in.png");
        javax.imageio.ImageIO.write(new java.awt.image.BufferedImage(width, height,
                java.awt.image.BufferedImage.TYPE_INT_RGB), "png", png.toFile());
        var heic = dir.resolve("out.heic");
        var made = false;
        for (var args : List.of(List.of("sips", "-s", "format", "heic", png.toString(), "--out", heic.toString()),
                List.of("magick", png.toString(), heic.toString()))) {
            try {
                made = new ProcessBuilder(args).redirectErrorStream(true)
                        .redirectOutput(ProcessBuilder.Redirect.DISCARD).start().waitFor() == 0
                        && java.nio.file.Files.exists(heic);
            } catch (java.io.IOException ignored) {
                // 도구 없음
            }
            if (made) break;
        }
        org.junit.jupiter.api.Assumptions.assumeTrue(made, "no tool to create a HEIC sample");
        var bytes = java.nio.file.Files.readAllBytes(heic);
        try (var files = java.nio.file.Files.list(dir)) {
            for (var f : files.toList()) java.nio.file.Files.delete(f);
        }
        java.nio.file.Files.delete(dir);
        return bytes;
    }

    private static OrganizeOutput assertDoesNotThrowParse(String json) {
        try {
            return OrganizeOutput.parse(json);
        } catch (OrganizeOutput.Invalid e) {
            throw new AssertionError(e);
        }
    }

    ResponseEntity<Map> post(String path, String token) {
        return http.post().uri(path).header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().toEntity(Map.class);
    }
}
