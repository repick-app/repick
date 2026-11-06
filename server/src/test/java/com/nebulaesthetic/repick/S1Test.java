package com.nebulaesthetic.repick;

import com.nebulaesthetic.repick.analysis.AnalysisWorker;
import com.nebulaesthetic.repick.analysis.ClaudeGateway;
import com.nebulaesthetic.repick.auth.SocialIdentityVerifier;
import com.nebulaesthetic.repick.auth.SocialProvider;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.web.client.RestClient;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

/**
 * S1 경계: 실제 PostgreSQL과 함께 앱을 띄우고 HTTP로만 호출한다.
 * 가짜로 바꾸는 것은 포트(소셜 신원 검증·모델 게이트웨이 등)와 시계뿐이다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(S1Test.Fakes.class)
public abstract class S1Test {

    /** 계정당 보관 상한. 테스트에서 넘기기 쉽게 작게 둔다. */
    protected static final int ACCOUNT_QUOTA_BYTES = 64 * 1024;

    /** 링크 페이지 크기 상한 */
    protected static final int LINK_MAX_PAGE_BYTES = 50 * 1024;

    /** 원본 파일 크기 상한 */
    protected static final int MAX_ORIGINAL_BYTES = 40 * 1024;

    /** 원본 저장소(로컬 디스크) 위치. 테스트 실행마다 새 폴더다. */
    protected static final Path ORIGINALS_DIR;

    static {
        try {
            ORIGINALS_DIR = Files.createTempDirectory("repick-originals-");
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    @DynamicPropertySource
    static void storage(DynamicPropertyRegistry registry) {
        registry.add("repick.storage.originals-dir", ORIGINALS_DIR::toString);
        registry.add("repick.storage.account-quota", () -> ACCOUNT_QUOTA_BYTES + "B");
        registry.add("repick.storage.min-free-disk", () -> "0B");
        registry.add("repick.storage.max-original-size", () -> MAX_ORIGINAL_BYTES + "B");
        // 작업 스레드를 띄우지 않고 테스트가 runAllPendingJobs()로 직접 돌린다.
        registry.add("repick.analysis.threads", () -> "0");
        // 묶음 제안 주기 점검도 띄우지 않고 테스트가 직접 부른다.
        registry.add("repick.suggestions.check-interval", () -> "0s");
        // S1 링크 스텁은 이 컴퓨터(루프백)에서 뜬다. 운영 기본값은 사설·루프백 주소를 막는다.
        registry.add("repick.link.allow-private-addresses", () -> "true");
        registry.add("repick.link.timeout", () -> "1s");
        registry.add("repick.link.max-page-bytes", () -> LINK_MAX_PAGE_BYTES + "B");
    }

    @LocalServerPort
    int port;

    @Autowired
    protected MutableClock clock;

    @Autowired
    protected FakeSocialIdentity social;

    @Autowired
    protected FakeClaudeGateway claude;

    @Autowired
    protected AnalysisWorker worker;

    protected RestClient http;

    @Autowired
    protected MutableEvaluation evaluation;

    @BeforeEach
    void resetClaude() {
        claude.reset();
        evaluation.condition = null; // 평가 조건은 그 시험만 바꾼다
    }

    @BeforeEach
    void setUpHttp() {
        http = RestClient.builder()
                .baseUrl("http://localhost:" + port)
                .defaultStatusHandler(status -> true, (req, res) -> { })
                .build();
    }

    protected ResponseEntity<Map> post(String path, Object body) {
        return http.post().uri(path).body(body).retrieve().toEntity(Map.class);
    }

    protected ResponseEntity<Map> get(String path, String token) {
        return http.get().uri(path)
                .headers(h -> { if (token != null) h.set(HttpHeaders.AUTHORIZATION, "Bearer " + token); })
                .retrieve().toEntity(Map.class);
    }

    /** 공급자의 가짜 신원으로 로그인하고 세션 토큰을 돌려준다. 같은 (공급자, 주체 ID)면 같은 계정이다. */
    protected String signInAs(String provider, String subject, String email, String deviceInstallId) {
        var nonce = (String) post("/api/auth/nonce", Map.of()).getBody().get("nonce");
        var idToken = social.idToken(provider, subject, email, nonce);
        return (String) post("/api/auth/" + provider + "/session",
                Map.of("idToken", idToken, "nonce", nonce, "deviceInstallId", deviceInstallId))
                .getBody().get("token");
    }

    /** 처음 보는 Google 신원으로 로그인해 새 계정을 만든다. */
    protected String signUp() {
        return signInAs("google", "user-" + UUID.randomUUID(), null, "device-1");
    }

    /** 지금 실행할 수 있는 작업이 없을 때까지 실행한다(백오프 대기 중인 작업은 시계를 움직여야 한다). */
    protected void runAllPendingJobs() {
        while (worker.runOnce("test-worker")) {
            // 다음 작업
        }
    }

    /** Claude 게이트웨이 가짜: 차례로 준비한 응답·오류를 돌려주고, 준비한 것이 없으면 입력 글로 기본 응답을 만든다. */
    public static class FakeClaudeGateway implements ClaudeGateway {
        private final java.util.Deque<java.util.function.Function<ExtractRequest, Extraction>> script =
                new java.util.concurrent.ConcurrentLinkedDeque<>();
        public final java.util.List<ExtractRequest> requests = new java.util.concurrent.CopyOnWriteArrayList<>();
        private final java.util.Deque<java.util.function.Function<SearchRequest, Evidence>> searchScript =
                new java.util.concurrent.ConcurrentLinkedDeque<>();
        public final java.util.List<SearchRequest> searches = new java.util.concurrent.CopyOnWriteArrayList<>();

        public void reset() {
            script.clear();
            requests.clear();
            searchScript.clear();
            searches.clear();
            linkScript.clear();
            linkRequests.clear();
        }

        private final java.util.Deque<java.util.function.Function<ExtractRequest, Extraction>> linkScript =
                new java.util.concurrent.ConcurrentLinkedDeque<>();
        public final java.util.List<ExtractRequest> linkRequests = new java.util.concurrent.CopyOnWriteArrayList<>();

        /** 다음 연결 판단에서 후보 키별 판단을 정한다. 정하지 않은 후보는 `otherwise`로 판단한다. */
        public void thenJudge(java.util.Map<String, String> byKey, String otherwise, java.util.List<String> clues) {
            linkScript.add(request -> canned(judgments(request.text(), byKey, otherwise, clues)));
        }

        public void thenJudgeFails(ErrorClass errorClass) {
            linkScript.add(request -> {
                throw new GatewayException(errorClass, "scripted link " + errorClass);
            });
        }

        @Override
        public Extraction judgeLinks(ExtractRequest request) {
            linkRequests.add(request);
            var step = linkScript.poll();
            // 준비한 판단이 없으면 모두 ‘다름’이다.
            return step != null ? step.apply(request)
                    : canned(judgments(request.text(), java.util.Map.of(), "다름", java.util.List.of("다른 대상")));
        }

        /** 요청 글의 후보 키 */
        public static java.util.List<String> candidateKeys(String text) {
            var keys = new java.util.ArrayList<String>();
            var m = java.util.regex.Pattern.compile("\"candidate_key\"\\s*:\\s*\"([^\"]+)\"").matcher(text);
            while (m.find()) keys.add(m.group(1));
            return keys;
        }

        private static String judgments(String text, java.util.Map<String, String> byKey, String otherwise,
                                        java.util.List<String> clues) {
            var items = candidateKeys(text).stream().map(key -> {
                var judgment = byKey.getOrDefault(key, otherwise);
                var cluesJson = clues.stream().map(c -> "\"" + c + "\"").collect(java.util.stream.Collectors.joining(","));
                return "{\"candidate_key\": \"%s\", \"judgment\": \"%s\", \"deciding_clues\": [%s], \"reason\": \"판단\"}"
                        .formatted(key, judgment, judgment.equals("같음") ? cluesJson : "\"구분 단서\"");
            }).collect(java.util.stream.Collectors.joining(","));
            return "{\"judgments\": [" + items + "]}";
        }

        /** B1 웹 검색 결과를 준비한다. 근거는 1번부터 차례로 번호가 붙는다. */
        public void thenEvidence(int searchCount, String cost, String... urls) {
            searchScript.add(request -> {
                var items = new java.util.ArrayList<EvidenceItem>();
                for (int i = 0; i < urls.length; i++) items.add(new EvidenceItem(i + 1, urls[i], "근거 " + (i + 1)));
                return new Evidence(items, "검색 요약", new Extraction("", 2000, 400, searchCount,
                        new java.math.BigDecimal(cost), true));
            });
        }

        public void thenSearchFails(ErrorClass errorClass) {
            searchScript.add(request -> {
                throw new GatewayException(errorClass, "scripted search " + errorClass);
            });
        }

        @Override
        public Evidence gatherEvidence(SearchRequest request) {
            searches.add(request);
            var step = searchScript.poll();
            return step != null ? step.apply(request)
                    : new Evidence(java.util.List.of(), "", new Extraction("", 0, 0, 0, java.math.BigDecimal.ZERO, true));
        }

        public void thenRespond(String json) {
            script.add(request -> canned(json));
        }

        /** 비용을 정해 응답한다(작업 한도 시험용). */
        public void thenRespondCosting(String json, String cost) {
            script.add(request -> new Extraction(json, 1200, 300, 0, new java.math.BigDecimal(cost), true));
        }

        /** 모델이 답하는 사이에 일이 일어나게 한다(응답이 오기 전에 자료 삭제 등). */
        public void thenRespondAfter(Runnable meanwhile, String json) {
            script.add(request -> {
                meanwhile.run();
                return canned(json);
            });
        }

        public void thenThrow(RuntimeException error) {
            script.add(request -> {
                throw error;
            });
        }

        public void thenFail(ErrorClass errorClass) {
            script.add(request -> {
                throw new GatewayException(errorClass, "scripted " + errorClass);
            });
        }

        @Override
        public Extraction extract(ExtractRequest request) {
            requests.add(request);
            var step = script.poll();
            return step != null ? step.apply(request) : canned(defaultJson(request.text()));
        }

        private static Extraction canned(String json) {
            return new Extraction(json, 1200, 300, 0, new java.math.BigDecimal("0.005400"), true);
        }

        public static String defaultJson(String text) {
            var line = text.lines().reduce((a, b) -> b).orElse("").replace("\"", "'");
            return """
                    {"material": {"page_kind": "기타", "descriptive_title": "정리: %s", "summary": "요약",
                      "keywords": ["메모"], "source": {"title": "", "author_or_channel": "", "url": ""},
                      "unreadable_regions": []},
                     "mentions": []}
                    """.formatted(line);
        }
    }

    /** 소셜 신원 검증 가짜: 시험이 공급자 신원을 정해 토큰을 받고, 그 토큰만 그 공급자의 신원으로 통과시킨다. */
    public static class FakeSocialIdentity implements SocialIdentityVerifier {
        // provider는 아직 지원하지 않는 공급자의 토큰도 만들 수 있게 문자열로 둔다.
        private record Issued(String provider, VerifiedIdentity identity) {
        }

        private final Map<String, Issued> tokens = new ConcurrentHashMap<>();

        public String idToken(String provider, String subject, String email, String nonce) {
            var token = "fake-" + UUID.randomUUID();
            tokens.put(token, new Issued(provider, new VerifiedIdentity(subject, email, nonce)));
            return token;
        }

        @Override
        public VerifiedIdentity verify(SocialProvider provider, String idToken) {
            var issued = idToken == null ? null : tokens.get(idToken);
            if (issued == null || !issued.provider().equals(provider.id)) {
                throw new InvalidIdentity("fake token rejected");
            }
            return issued.identity();
        }
    }

    /** 자료 삭제에 붙는 모듈 자리. 켜 두면 삭제 트랜잭션 안에서 실패한다(원자성 시험용). */
    public static class FailingDeletionHook implements MaterialDeletionHook {
        public volatile boolean fail;

        @Override
        public void beforeDelete(com.nebulaesthetic.repick.auth.CurrentAccount account,
                                 java.util.Set<java.util.UUID> materialIds) {
            if (fail) throw new IllegalStateException("scripted deletion failure");
        }
    }

    /** 평가 조건을 시험 안에서 바꾼다(운영은 시작할 때 설정 하나로 정한다). */
    public static class MutableEvaluation extends Evaluation {
        public volatile Condition condition;

        MutableEvaluation() {
            super("");
        }

        @Override
        public Condition condition() {
            return condition;
        }
    }

    public static class MutableClock extends Clock {
        private Instant now = Instant.parse("2026-11-03T00:00:00Z");

        public synchronized void advance(Duration d) {
            now = now.plus(d);
        }

        @Override
        public synchronized Instant instant() {
            return now;
        }

        @Override
        public ZoneId getZone() {
            return ZoneOffset.UTC;
        }

        @Override
        public Clock withZone(ZoneId zone) {
            return this;
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class Fakes {
        @Bean
        @ServiceConnection
        PostgreSQLContainer postgres() {
            return new PostgreSQLContainer("postgres:18");
        }

        @Bean
        @Primary
        FakeSocialIdentity fakeSocialIdentity() {
            return new FakeSocialIdentity();
        }

        @Bean
        @Primary
        FakeClaudeGateway fakeClaudeGateway() {
            return new FakeClaudeGateway();
        }

        @Bean
        FailingDeletionHook failingDeletionHook() {
            return new FailingDeletionHook();
        }

        @Bean
        @Primary
        MutableEvaluation mutableEvaluation() {
            return new MutableEvaluation();
        }

        @Bean
        @Primary
        MutableClock mutableClock() {
            return new MutableClock();
        }
    }
}
