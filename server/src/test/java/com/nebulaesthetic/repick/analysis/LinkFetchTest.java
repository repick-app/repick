package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.S1Test;
import com.sun.net.httpserver.HttpServer;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.util.LinkedMultiValueMap;

import javax.imageio.ImageIO;
import java.awt.image.BufferedImage;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.atomic.AtomicInteger;

import static org.assertj.core.api.Assertions.assertThat;

/** S1: 실제 링크 확보 구현을 로컬 HTTP 스텁에 붙여 성공과 실패 사유를 구분한다. */
class LinkFetchTest extends S1Test {

    static HttpServer stub;
    static final AtomicInteger hits = new AtomicInteger();
    static final AtomicInteger flaky = new AtomicInteger();

    @Autowired
    JdbcClient db;

    String token;

    @BeforeAll
    static void startStub() throws IOException {
        stub = HttpServer.create(new InetSocketAddress("127.0.0.1", 0), 0);
        stub.createContext("/cafe", exchange -> {
            hits.incrementAndGet();
            var html = """
                    <html><head><title>봄날 카페 - 블로그</title>
                    <meta property="og:title" content="애월 카페 봄날 후기">
                    <meta property="og:image" content="/cover.png"></head>
                    <body><nav>메뉴 메뉴 메뉴</nav><article><h1>애월 카페 봄날</h1>
                    <p>한라봉 에이드가 맛있는 바다 앞 카페.</p></article>
                    <script>var tracking = 1;</script></body></html>
                    """.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/html; charset=utf-8");
            exchange.sendResponseHeaders(200, html.length);
            exchange.getResponseBody().write(html);
            exchange.close();
        });
        stub.createContext("/cover.png", exchange -> {
            var out = new ByteArrayOutputStream();
            ImageIO.write(new BufferedImage(40, 20, BufferedImage.TYPE_INT_RGB), "png", out);
            exchange.getResponseHeaders().add("Content-Type", "image/png");
            exchange.sendResponseHeaders(200, out.size());
            exchange.getResponseBody().write(out.toByteArray());
            exchange.close();
        });
        stub.createContext("/slow", exchange -> {
            try {
                Thread.sleep(3000);
            } catch (InterruptedException ignored) {
                Thread.currentThread().interrupt();
            }
            exchange.sendResponseHeaders(200, -1);
            exchange.close();
        });
        stub.createContext("/private", exchange -> {
            exchange.sendResponseHeaders(403, -1);
            exchange.close();
        });
        stub.createContext("/huge", exchange -> {
            var body = "<html><body>" + "가".repeat(LINK_MAX_PAGE_BYTES) + "</body></html>";
            var bytes = body.getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/html");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        stub.createContext("/odd-charset", exchange -> {
            var html = "<html><head><title>문자셋 이상</title></head><body><p>본문</p></body></html>"
                    .getBytes(StandardCharsets.UTF_8);
            exchange.getResponseHeaders().add("Content-Type", "text/html; charset=utf-8'");
            exchange.sendResponseHeaders(200, html.length);
            exchange.getResponseBody().write(html);
            exchange.close();
        });
        stub.createContext("/flaky", exchange -> {
            if (flaky.getAndIncrement() == 0) {
                exchange.sendResponseHeaders(503, -1);
            } else {
                var html = "<html><head><title>다시 열림</title></head><body><p>복구</p></body></html>"
                        .getBytes(StandardCharsets.UTF_8);
                exchange.getResponseHeaders().add("Content-Type", "text/html; charset=utf-8");
                exchange.sendResponseHeaders(200, html.length);
                exchange.getResponseBody().write(html);
            }
            exchange.close();
        });
        stub.createContext("/file.pdf", exchange -> {
            var bytes = "%PDF-1.7".getBytes(StandardCharsets.US_ASCII);
            exchange.getResponseHeaders().add("Content-Type", "application/pdf");
            exchange.sendResponseHeaders(200, bytes.length);
            exchange.getResponseBody().write(bytes);
            exchange.close();
        });
        // 느린 응답이 다음 요청을 막지 않게 요청마다 스레드를 쓴다.
        stub.setExecutor(java.util.concurrent.Executors.newCachedThreadPool());
        stub.start();
    }

    @AfterAll
    static void stopStub() {
        stub.stop(0);
    }

    static String url(String path) {
        return "http://127.0.0.1:" + stub.getAddress().getPort() + path;
    }

    @BeforeEach
    void setUp() {
        runAllPendingJobs();
        hits.set(0);
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    UUID upload(Map<String, String> fields) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("savedAt", "2026-11-03T01:00:00Z");
        fields.forEach(form::add);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        return id;
    }

    UUID saveLink(String url) {
        return upload(Map.of("kind", "link", "inputPath", "link_input", "url", url));
    }

    @SuppressWarnings("unchecked")
    Map<String, Object> link(UUID id) {
        return (Map<String, Object>) get("/api/materials/" + id, token).getBody().get("link");
    }

    List<String> stages(UUID id) {
        return db.sql("""
                        select r.stage || ':' || r.outcome from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :m order by r.id
                        """)
                .param("m", id).query(String.class).list();
    }

    @Test
    void pageTextTitleAndCoverImageAreFetchedStoredApartAndUsedForOrganizing() {
        var page = url("/cafe");
        var id = saveLink(page);

        runAllPendingJobs();

        assertThat(link(id)).containsEntry("status", "fetched").containsEntry("title", "애월 카페 봄날 후기")
                .containsEntry("error", null);
        var detail = get("/api/materials/" + id, token).getBody();
        assertThat(detail).containsEntry("url", page).containsEntry("processing", "done");
        var request = claude.requests.getLast();
        assertThat(request.text()).contains(page).contains("애월 카페 봄날 후기").contains("한라봉 에이드가 맛있는")
                .doesNotContain("tracking").doesNotContain("메뉴 메뉴");
        assertThat(request.images()).singleElement().satisfies(image -> assertThat(image.mediaType()).isEqualTo("image/png"));
        assertThat(stages(id)).containsExactly("LINK_FETCH:ok", "A:ok");
    }

    String fingerprintAfterReanalysisWithBody(UUID id, String body) {
        db.sql("update materials set link_body = :body where id = :id").param("body", body).param("id", id).update();
        http.post().uri("/api/materials/{id}/reanalyze", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();
        runAllPendingJobs();
        return db.sql("""
                        select input_fingerprint from info_values
                        where material_id = :id and field = 'descriptive_title' and state = 'current'
                        """)
                .param("id", id).query(String.class).single();
    }

    @Test
    void onlyTheStartOfTheLinkBodyCountsAsNewEvidence() {
        var id = saveLink(url("/cafe"));
        runAllPendingJobs();
        var head = "가".repeat(AnalysisInput.LINK_BODY_BASIS);

        var first = fingerprintAfterReanalysisWithBody(id, head + "끝 문단 1");
        // 본문 끝만 바뀌면 같은 근거(설계 Q1: 제목 + 앞부분), 앞부분이 바뀌면 새 근거다.
        assertThat(fingerprintAfterReanalysisWithBody(id, head + "끝 문단 2")).isEqualTo(first);
        assertThat(fingerprintAfterReanalysisWithBody(id, "나" + head + "끝 문단 2")).isNotEqualTo(first);
    }

    @Test
    void eachFailureReasonIsRecordedAndTheLinkIsStillOrganizedFromTheUrl() {
        var cases = Map.of("/slow", "timeout", "/private", "access_denied", "/huge", "too_large",
                "/file.pdf", "unsupported_format");
        cases.forEach((path, reason) -> {
            var id = saveLink(url(path));

            runAllPendingJobs();

            assertThat(link(id)).as(path).containsEntry("status", "failed").containsEntry("error", reason);
            var detail = get("/api/materials/" + id, token).getBody();
            assertThat(detail).as(path).containsEntry("url", url(path)).containsEntry("processing", "done");
            assertThat(stages(id)).as(path).containsExactly("LINK_FETCH:fetch_failed", "A:ok");
            assertThat(claude.requests.getLast().text()).as(path).contains(url(path)).contains("내용을 읽지 못함");
        });
    }

    @Test
    void aMalformedCharsetNameStillReadsThePage() {
        var id = saveLink(url("/odd-charset"));

        runAllPendingJobs();

        assertThat(link(id)).containsEntry("status", "fetched").containsEntry("title", "문자셋 이상");
    }

    @Test
    void retryingAfterAFailedFetchTriesThePageAgain() {
        flaky.set(0);
        var id = saveLink(url("/flaky"));
        claude.thenFail(ClaudeGateway.ErrorClass.PERMANENT);
        runAllPendingJobs();
        assertThat(link(id)).containsEntry("status", "failed");

        http.post().uri("/api/materials/" + id + "/organize").header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();
        runAllPendingJobs();

        assertThat(link(id)).containsEntry("status", "fetched").containsEntry("title", "다시 열림");
        assertThat(stages(id)).containsExactly("LINK_FETCH:fetch_failed", "A:permanent_error", "LINK_FETCH:ok", "A:ok");
    }

    @Test
    void urlsInsideTextAreOnlyCluesAndAreNotFetched() {
        var id = upload(Map.of("kind", "text", "inputPath", "text_input", "text", "여기 가 보기 " + url("/cafe")));

        runAllPendingJobs();

        assertThat(hits.get()).isZero();
        assertThat(link(id)).isNull();
        assertThat(stages(id)).containsExactly("A:ok");
    }
}
