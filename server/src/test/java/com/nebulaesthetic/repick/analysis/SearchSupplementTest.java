package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** S1: 분석 B — 단서가 부족하거나 충돌하는 항목만 웹 검색으로 보완한다. */
class SearchSupplementTest extends S1Test {

    @Autowired
    JdbcClient db;

    String token;

    @BeforeEach
    void setUp() {
        runAllPendingJobs();
        claude.reset();
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    UUID uploadText(String text) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-03T01:00:00Z");
        form.add("text", text);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        return id;
    }

    @SuppressWarnings("unchecked")
    List<Map<String, Object>> items(UUID id) {
        var org = (Map<String, Object>) get("/api/materials/" + id, token).getBody().get("organization");
        return (List<Map<String, Object>>) org.get("items");
    }

    List<String> stages(UUID id) {
        return db.sql("""
                        select r.stage || ':' || r.outcome from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :m order by r.id
                        """)
                .param("m", id).query(String.class).list();
    }

    static String mention(int no, String name, String status, String supplement, String clue, String refs) {
        return """
                {"mention_no": %d, "legible_clues": [{"text": "%s", "location": "본문"}], "target_name": "%s",
                 "identity_unit": "", "target_type": "장소", "status": "%s", "supplement_needed": "%s",
                 "attributes": [], "classifications": [], "reason": "이유 %d"%s}
                """.formatted(no, clue, name, status, supplement, no, refs == null ? "" : ", \"evidence_refs\": " + refs);
    }

    static String output(String... mentions) {
        return """
                {"material": {"page_kind": "상세/본문", "descriptive_title": "카페 소개", "summary": "요약",
                  "keywords": ["카페"], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [%s]}
                """.formatted(String.join(",", mentions));
    }

    @Test
    void onlyCandidateOrUndeterminableItemsThatNeedSupplementAreSearched() {
        claude.thenRespond(output(
                mention(1, "확정 카페", "식별", "불필요", "확정 카페", null),
                mention(2, "", "후보", "단서 부족", "봄날", null),
                mention(3, "", "해당 없음", "불필요", "", null),
                mention(4, "", "판단 불가", "불필요", "", null)));
        var id = uploadText("카페 메모");

        runAllPendingJobs();

        assertThat(claude.searches).singleElement().satisfies(search -> {
            assertThat(search.mentionNos()).containsExactly(2);
            assertThat(search.maxSearches()).isEqualTo(3);
        });
        assertThat(items(id)).extracting(i -> i.get("mentionNo") + ":" + i.get("searchOutcome"))
                .containsExactly("1:null", "2:search_no_candidates", "3:null", "4:null");
        assertThat(stages(id)).containsExactly("A:ok", "B1:ok");
    }

    @Test
    @SuppressWarnings("unchecked")
    void evidenceBackedResultIsAppliedAsSearchedWithLinksAndKeepsTheReadClues() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날 애월", null)));
        claude.thenEvidence(2, "0.020000", "https://a.example/bomnal", "https://b.example/aewol");
        // B2가 검색 결과 글자를 단서에 넣어도 A가 읽은 단서만 남아야 한다.
        claude.thenRespond(output(mention(1, "카페 봄날", "식별", "불필요", "검색에서 본 글자", "[1]")));
        var id = uploadText("애월 봄날");

        runAllPendingJobs();

        var item = items(id).getFirst();
        assertThat(item).containsEntry("status", "identified").containsEntry("searchOutcome", "search_resolved");
        assertThat((Map<String, Object>) item.get("name")).containsEntry("value", "카페 봄날")
                .containsEntry("basis", "searched")
                .containsEntry("evidence", List.of(Map.of("refNo", 1, "url", "https://a.example/bomnal", "title", "근거 1")));
        assertThat((List<Map<String, Object>>) item.get("clues")).extracting(c -> c.get("text")).containsExactly("봄날 애월");
        assertThat(stages(id)).containsExactly("A:ok", "B1:ok", "B2:ok");
        var evidence = db.sql("""
                        select r.output::text from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :m and r.stage = 'B1'
                        """).param("m", id).query(String.class).single();
        assertThat(evidence).contains("https://a.example/bomnal").contains("\"refNo\": 2");
        assertThat(claude.requests.getLast().text()).contains("[1] 근거 1 https://a.example/bomnal");
    }

    @Test
    void aConfirmedItemCitingAMissingOrNoEvidenceIsRejectedAndTheAResultStays() {
        for (var refs : List.of("[9]", "[]")) {
            claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
            claude.thenEvidence(1, "0.010000", "https://a.example/bomnal");
            claude.thenRespond(output(mention(1, "카페 봄날", "식별", "불필요", "봄날", refs)));
            var id = uploadText("근거 번호 " + refs);

            runAllPendingJobs();

            assertThat(items(id).getFirst()).as(refs).containsEntry("status", "candidate")
                    .containsEntry("searchOutcome", "search_failed");
            assertThat(stages(id)).as(refs).containsExactly("A:ok", "B1:ok", "B2:schema_violation");
            assertThat(get("/api/materials/" + id, token).getBody()).containsEntry("processing", "done");
        }
    }

    @Test
    void aConflictBetweenReadCluesAndSearchStaysACandidate() {
        claude.thenRespond(output(mention(1, "", "판단 불가", "단서 충돌", "봄날", null)));
        claude.thenEvidence(1, "0.010000", "https://a.example/other");
        claude.thenRespond(output(mention(1, "다른 카페", "식별", "단서 충돌", "봄날", "[1]")));
        var id = uploadText("충돌");

        runAllPendingJobs();

        assertThat(items(id).getFirst()).containsEntry("status", "candidate")
                .containsEntry("supplementNeeded", "conflicting_clues").containsEntry("searchOutcome", "search_ambiguous");
    }

    @Test
    void reachingTheJobBudgetStopsTheSearchAndAppliesTheAResult() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
        claude.thenEvidence(3, "0.050000", "https://a.example/bomnal");
        var id = uploadText("한도");

        runAllPendingJobs();

        assertThat(items(id).getFirst()).containsEntry("status", "candidate").containsEntry("searchOutcome", "search_failed");
        assertThat(stages(id)).containsExactly("A:ok", "B1:ok");
        var usage = db.sql("""
                        select usage_search_count || '/' || usage_cost_usd from jobs where material_id = :m
                        """).param("m", id).query(String.class).single();
        assertThat(usage).isEqualTo("3/0.055400");
    }

    @Test
    void goingOverTheBudgetInB2DiscardsTheRewriteAndAppliesTheAResult() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
        claude.thenEvidence(1, "0.040000", "https://a.example/bomnal");
        claude.thenRespond(output(mention(1, "카페 봄날", "식별", "불필요", "봄날", "[1]")));
        var id = uploadText("B2에서 한도");

        runAllPendingJobs();

        assertThat(items(id).getFirst()).containsEntry("status", "candidate").containsEntry("searchOutcome", "search_failed");
        assertThat(stages(id)).containsExactly("A:ok", "B1:ok", "B2:ok");
    }

    @Test
    void usingAllSearchesInB1StillLetsB2WriteTheResult() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
        claude.thenEvidence(3, "0.030000", "https://a.example/bomnal");
        claude.thenRespond(output(mention(1, "카페 봄날", "식별", "불필요", "봄날", "[1]")));
        var id = uploadText("검색 3회");

        runAllPendingJobs();

        assertThat(items(id).getFirst()).containsEntry("status", "identified").containsEntry("searchOutcome", "search_resolved");
        assertThat(stages(id)).containsExactly("A:ok", "B1:ok", "B2:ok");
    }

    @Test
    void anyConflictBetweenCluesAndSearchIsACandidate() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
        claude.thenEvidence(1, "0.010000", "https://a.example/other");
        claude.thenRespond(output(mention(1, "", "판단 불가", "단서 충돌", "봄날", "[1]")));
        var id = uploadText("판단 불가 충돌");

        runAllPendingJobs();

        assertThat(items(id).getFirst()).containsEntry("status", "candidate").containsEntry("supplementNeeded", "conflicting_clues");
    }

    @Test
    void whenAAlreadyUsedTheBudgetTheItemsSayTheSearchDidNotRun() {
        claude.thenRespondCosting(output(mention(1, "", "후보", "단서 부족", "봄날", null)), "0.060000");
        var id = uploadText("A에서 한도");

        runAllPendingJobs();

        assertThat(claude.searches).isEmpty();
        assertThat(items(id).getFirst()).containsEntry("searchOutcome", "search_failed");
    }

    @Test
    @SuppressWarnings("unchecked")
    void aNameTheSearchStepDidNotChangeKeepsItsBasis() {
        claude.thenRespond(output(mention(1, "봄날 추정", "후보", "단서 부족", "애월", null)));
        claude.thenEvidence(1, "0.010000", "https://a.example/bomnal");
        claude.thenRespond(output(mention(1, "봄날 추정", "후보", "단서 부족", "애월", "[1]")));
        var id = uploadText("이름 그대로");

        runAllPendingJobs();

        assertThat((Map<String, Object>) items(id).getFirst().get("name")).containsEntry("basis", "inferred")
                .containsEntry("evidence", List.of());
    }

    @Test
    void aFailedSearchKeepsTheAResultAndIsNotAProblem() {
        claude.thenRespond(output(mention(1, "", "후보", "단서 부족", "봄날", null)));
        claude.thenSearchFails(ClaudeGateway.ErrorClass.PERMANENT);
        var id = uploadText("검색 실패");

        runAllPendingJobs();

        assertThat(get("/api/materials/" + id, token).getBody()).containsEntry("processing", "done");
        assertThat(items(id).getFirst()).containsEntry("searchOutcome", "search_failed");
        assertThat(stages(id)).containsExactly("A:ok", "B1:permanent_error");
    }
}
