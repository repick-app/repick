package com.nebulaesthetic.repick.load;

import com.nebulaesthetic.repick.S1Test;
import com.nebulaesthetic.repick.analysis.AnalysisWorker;
import com.nebulaesthetic.repick.auth.AuthMailSender;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.test.context.DynamicPropertyRegistry;
import org.springframework.test.context.DynamicPropertySource;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.web.client.RestClient;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import java.util.concurrent.atomic.AtomicReference;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 부하 시험: S1 구성(실제 PostgreSQL·HTTP)에 준비된 응답 모드를 켜고, 자료 수 × 동시 작업 수 시나리오마다
 * 정해진 시간 동안 정리를 거듭 요청한다. 작업 테이블이 동시 작업에서도 중복 적용·유실 없이 처리하는지 본다.
 *
 * 기본값은 짧은 확인용이다. 평가 계획(#8)의 전체 시나리오는 `./gradlew loadTest`로 돌린다
 * (load.materials=120,1000 · load.workers=1,5,10 · load.seconds=300). 보고서는 loadTest가 주는 load.report 경로
 * (build/reports/load/load-report.md)에 쓴다.
 */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@Import(LoadTest.Infra.class)
class LoadTest {

    static final int FEEDERS = 8;

    @DynamicPropertySource
    static void props(DynamicPropertyRegistry registry) throws IOException {
        var originals = Files.createTempDirectory("repick-load-originals-");
        registry.add("repick.storage.originals-dir", originals::toString);
        registry.add("repick.storage.min-free-disk", () -> "0B");
        registry.add("repick.analysis.threads", () -> "0"); // 시험이 동시 작업 수를 직접 정한다
        registry.add("repick.analysis.canned-responses", () -> "true");
    }

    /** S1Test.Fakes는 시계와 게이트웨이까지 가짜로 바꾸므로, 지연을 재려면 실제 시계와 준비된 응답 게이트웨이가 필요한 여기서는 DB·메일만 둔다. */
    @TestConfiguration(proxyBeanMethods = false)
    static class Infra {
        @Bean
        @ServiceConnection
        PostgreSQLContainer postgres() {
            return new PostgreSQLContainer("postgres:18");
        }

        @Bean
        @Primary
        S1Test.FakeAuthMailSender fakeAuthMailSender() {
            return new S1Test.FakeAuthMailSender();
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    S1Test.FakeAuthMailSender mail;

    @Autowired
    AnalysisWorker worker;

    @Autowired
    JdbcClient db;

    RestClient http;

    record Scenario(int materials, int workers, Duration duration) {
    }

    /** 재정리 요청 응답 수: 202(접수)·409(이미 진행 중)·그 밖 */
    record Requests(long accepted, long conflict, long other) {
    }

    record Result(Scenario scenario, Requests requests, long jobs, long succeeded, long lost, long duplicateCalls,
                  long duplicateApplies, long notCanned, double throughputPerSec,
                  double p50Ms, double p90Ms, double p99Ms, double maxMs) {
    }

    @Test
    void theJobTableProcessesConcurrentWorkWithoutDuplicatesOrLosses() throws Exception {
        http = RestClient.builder().baseUrl("http://localhost:" + port)
                .defaultStatusHandler(status -> true, (req, res) -> { }).build();
        var materials = ints(System.getProperty("load.materials", "20"));
        var workers = ints(System.getProperty("load.workers", "1,3"));
        var duration = Duration.ofSeconds(Long.parseLong(System.getProperty("load.seconds", "3")));

        // 보고서는 loadTest 작업이 경로를 줄 때만 쓴다(기본 test의 짧은 실행이 덮어쓰지 않게).
        var report = System.getProperty("load.report");

        var results = new ArrayList<Result>();
        for (var n : materials) {
            for (var w : workers) {
                var result = run(new Scenario(n, w, duration));
                results.add(result);
                if (report != null) writeReport(Path.of(report), results);
                assertThat(result.duplicateCalls()).as("중복 처리 %s", result).isZero();
                assertThat(result.duplicateApplies()).as("중복 적용 %s", result).isZero();
                assertThat(result.lost()).as("유실 %s", result).isZero();
                assertThat(result.notCanned()).as("준비된 응답 아님 %s", result).isZero();
                assertThat(result.requests().other()).as("202·409가 아닌 응답 %s", result).isZero();
                // 접수(202)한 재정리 요청마다 작업이 정확히 하나 생겨야 한다.
                assertThat(result.jobs()).as("접수 대비 작업 수 %s", result)
                        .isEqualTo(result.requests().accepted() + n);
            }
        }
    }

    Result run(Scenario scenario) throws Exception {
        var token = signIn("load-" + UUID.randomUUID() + "@example.com");
        var ids = new ArrayList<UUID>();
        for (int i = 0; i < scenario.materials(); i++) ids.add(upload(token, "부하 시험 메모 " + i));
        var account = db.sql("select account_id from materials where id = :id").param("id", ids.getFirst())
                .query(UUID.class).single();

        var stop = new AtomicBoolean();
        var workerError = new AtomicReference<Throwable>();
        var threads = new ArrayList<Thread>();
        var startedAt = Instant.now();
        for (int i = 0; i < scenario.workers(); i++) {
            var owner = "load-worker-" + i;
            threads.add(Thread.ofPlatform().start(() -> {
                try {
                    while (!stop.get()) {
                        if (!worker.runOnce(owner)) sleep(20);
                    }
                } catch (Throwable e) {
                    workerError.compareAndSet(null, e); // 원인을 잃지 않게 남겨 시험을 실패시킨다
                    stop.set(true);
                }
            }));
        }
        // 정해진 시간 동안, 정리가 끝난 자료마다 다시 정리를 요청한다(HTTP, 요청 생성기 8개).
        // 작업 스레드가 쉬지 않도록 끝난 자료가 있으면 바로 다시 넣는다.
        var deadline = startedAt.plus(scenario.duration());
        var accepted = new AtomicLong();
        var conflict = new AtomicLong();
        var other = new AtomicLong();
        try (var feeders = Executors.newFixedThreadPool(FEEDERS)) {
            while (Instant.now().isBefore(deadline) && !stop.get()) {
                var done = finished(account);
                if (done.isEmpty()) {
                    sleep(10);
                    continue;
                }
                var sent = done.stream().map(id -> feeders.submit(() -> {
                    var status = http.post().uri("/api/materials/{id}/organize", id)
                            .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().toBodilessEntity()
                            .getStatusCode().value();
                    (status == 202 ? accepted : status == 409 ? conflict : other).incrementAndGet();
                })).toList();
                for (var f : sent) f.get();
            }
        }
        // 새 요청을 멈추고 남은 작업을 비운다(최대 2분).
        var drainUntil = Instant.now().plusSeconds(120);
        while (pending(account) > 0 && workerError.get() == null && Instant.now().isBefore(drainUntil)) sleep(100);
        var elapsed = Duration.between(startedAt, Instant.now());
        stop.set(true);
        for (var t : threads) t.join();
        if (workerError.get() != null) throw new AssertionError("작업 스레드 오류", workerError.get());
        return measure(scenario, new Requests(accepted.get(), conflict.get(), other.get()), account, startedAt, elapsed);
    }

    Result measure(Scenario scenario, Requests requests, UUID account, Instant startedAt, Duration elapsed) {
        var counts = db.sql("""
                        select count(*) as jobs, count(*) filter (where status = 'succeeded') as succeeded
                        from jobs where account_id = :a
                        """).param("a", account).query().singleRow();
        long jobs = ((Number) counts.get("jobs")).longValue();
        long succeeded = ((Number) counts.get("succeeded")).longValue();
        // 유실: 끝나지 못한 작업 + 작업이 하나도 없는 자료
        long withoutJob = db.sql("""
                        select count(*) from materials m where m.account_id = :a
                          and not exists (select 1 from jobs j where j.material_id = m.id)
                        """).param("a", account).query(Long.class).single();
        long duplicateCalls = db.sql("""
                        select count(*) from (select r.job_id from analysis_runs r join jobs j on j.id = r.job_id
                                              where j.account_id = :a and r.stage = 'A'
                                              group by r.job_id having count(*) > 1) x
                        """).param("a", account).query(Long.class).single();
        long duplicateApplies = db.sql("""
                        select count(*) from (select job_id from info_values
                                              where account_id = :a and field = 'descriptive_title'
                                              group by job_id having count(*) > 1) x
                        """).param("a", account).query(Long.class).single();
        long notCanned = db.sql("""
                        select count(*) from analysis_runs r join jobs j on j.id = r.job_id
                        where j.account_id = :a and not r.canned_response
                        """).param("a", account).query(Long.class).single();
        var latency = db.sql("""
                        select percentile_cont(0.5) within group (order by ms) as p50,
                               percentile_cont(0.9) within group (order by ms) as p90,
                               percentile_cont(0.99) within group (order by ms) as p99,
                               max(ms) as max
                        from (select extract(epoch from finished_at - created_at) * 1000 as ms
                              from jobs where account_id = :a and status = 'succeeded' and created_at >= :started) x
                        """).param("a", account).param("started", Timestamp.from(startedAt))
                .query().singleRow();
        return new Result(scenario, requests, jobs, succeeded, (jobs - succeeded) + withoutJob, duplicateCalls,
                duplicateApplies, notCanned, succeeded / (elapsed.toMillis() / 1000.0),
                num(latency.get("p50")), num(latency.get("p90")), num(latency.get("p99")), num(latency.get("max")));
    }

    void writeReport(Path report, List<Result> results) throws IOException {
        var out = new StringBuilder("""
                # 부하 시험 보고서 (준비된 응답)

                구성: S1과 같은 실제 PostgreSQL·HTTP 서버, `repick.analysis.canned-responses=true`. 자료는 텍스트 메모다.
                시나리오마다 자료 N건을 HTTP로 저장한 뒤 동시 작업 W개를 띄우고, 정해진 시간 동안 정리가 끝난 자료에
                다시 정리를 요청한다(`POST /api/materials/{id}/organize`, 요청 생성기 8개). 진행 중인 작업은 자료당 하나라
                동시에 처리 중인 작업은 최대 N건이다(닫힌 루프). 시간이 끝나면 새 요청을 멈추고 남은 작업을 비운 뒤 잰다.

                - 작업 수: 그 시나리오에서 등록된 정리 작업 수(= 처음 저장 N + 접수된 재정리 요청 수여야 한다)
                - 재요청: 재정리 요청 응답 202(접수) / 409(이미 진행 중) / 그 밖(0이어야 한다)
                - 유실: 끝나지 못한 작업 수 + 작업이 하나도 없는 자료 수
                - 중복 처리: 같은 작업에서 분석 A 호출이 두 번 이상인 작업 수
                - 중복 적용: 같은 작업이 남긴 설명형 제목 값 행이 두 개 이상인 작업 수(적용할 때마다 이전 값은
                  superseded로 남으므로, 같은 작업을 두 번 적용하면 그 작업의 행이 둘이 된다)
                - 준비된 응답 아님: 실행 기록 중 canned_response가 false인 행 수(0이어야 한다)
                - 처리량: 완료 작업 수 ÷ (시나리오 시간 + 비우는 시간)
                - 지연: 동시 작업을 띄운 뒤 등록된 작업의 등록부터 완료까지(밀리초, 대기 시간 포함)

                | 자료 | 동시 작업 | 시간 | 작업 수 | 완료 | 재요청 202/409/그 밖 | 유실 | 중복 처리 | 중복 적용 | 준비된 응답 아님 | 처리량(건/초) | p50 | p90 | p99 | 최대 |
                |---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|

                """);
        for (var r : results) {
            var sc = r.scenario();
            var rq = r.requests();
            out.append("| %d | %d | %ds | %d | %d | %d/%d/%d | %d | %d | %d | %d | %.1f | %.0f | %.0f | %.0f | %.0f |%n"
                    .formatted(sc.materials(), sc.workers(), sc.duration().toSeconds(), r.jobs(), r.succeeded(),
                            rq.accepted(), rq.conflict(), rq.other(), r.lost(), r.duplicateCalls(),
                            r.duplicateApplies(), r.notCanned(), r.throughputPerSec(), r.p50Ms(), r.p90Ms(),
                            r.p99Ms(), r.maxMs()));
        }
        out.append("""

                ## 한계

                - 준비된 응답은 모델을 부르지 않고 바로 돌아온다. 위 처리량·지연은 이 서버와 DB 작업 테이블 구성의
                  처리 성능이며, **실제 AI(Claude)·웹 검색의 속도·요청 제한·오류·비용으로 해석하지 않는다.**
                  실제 지연과 비용은 실제 연동 시험으로 따로 잰다.
                - 한 컴퓨터에서 앱·DB(Testcontainers)·부하 생성기(HTTP 요청 생성기 8개)를 함께 돌렸다. 운영 환경의 수치가 아니며,
                  요청 생성과 작업 처리가 같은 CPU를 나눠 쓴다. 동시 작업이 많을 때는 요청 생성기·동시 처리 상한(N건)이
                  처리량을 제한할 수 있다.
                - 자료는 텍스트 메모만 쓴다. 사진 변환·링크 내용 확보·검색 보완(B) 단계는 시험하지 않는다.
                """);
        Files.createDirectories(report.toAbsolutePath().getParent());
        Files.writeString(report, out);
    }

    String signIn(String email) {
        http.post().uri("/api/auth/email/code").body(Map.of("email", email)).retrieve().toBodilessEntity();
        return (String) http.post().uri("/api/auth/email/session")
                .body(Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "load"))
                .retrieve().toEntity(Map.class).getBody().get("token");
    }

    UUID upload(String token, String text) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", Instant.now().toString());
        form.add("text", text);
        var status = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity().getStatusCode();
        assertThat(status.value()).isEqualTo(200);
        return id;
    }

    /** 가장 최근 작업이 끝난(succeeded) 자료 */
    List<UUID> finished(UUID account) {
        return db.sql("""
                        select m.id from materials m
                        join lateral (select status from jobs j where j.material_id = m.id order by j.id desc limit 1) j on true
                        where m.account_id = :a and j.status = 'succeeded'
                        """).param("a", account).query(UUID.class).list();
    }

    long pending(UUID account) {
        return db.sql("""
                        select count(*) from jobs where account_id = :a and status in ('queued', 'running', 'retry_wait')
                        """).param("a", account).query(Long.class).single();
    }

    static List<Integer> ints(String csv) {
        return Arrays.stream(csv.split(",")).map(String::trim).map(Integer::parseInt).toList();
    }

    static double num(Object value) {
        return value == null ? 0 : ((Number) value).doubleValue();
    }

    static void sleep(long ms) {
        try {
            Thread.sleep(ms);
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
