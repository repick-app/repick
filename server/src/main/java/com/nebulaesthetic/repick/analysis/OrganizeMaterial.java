package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

/** `organize_material` 작업: 입력 준비 → 분석 A → 실행 기록 → 결과 적용. 실패해도 원본과 이전 결과는 남는다. */
@Component
class OrganizeMaterial {

    static final String PROMPT_VERSION = "a-2026-11-04";
    private static final String STAGE = "A";
    private static final Logger log = LoggerFactory.getLogger(OrganizeMaterial.class);
    private static final ObjectMapper JSON = new ObjectMapper();

    private final AnalysisInput input;
    private final ClaudeGateway gateway;
    private final ResultApplier applier;
    private final JobQueue queue;
    private final JdbcClient db;
    private final Clock clock;
    private final AnalysisProperties props;
    private final String system = resource("analysis/prompt-v1.txt");
    private final String schema = resource("analysis/schema-v1.json");

    OrganizeMaterial(AnalysisInput input, ClaudeGateway gateway, ResultApplier applier, JobQueue queue,
                     JdbcClient db, Clock clock, AnalysisProperties props) {
        this.input = input;
        this.gateway = gateway;
        this.applier = applier;
        this.queue = queue;
        this.db = db;
        this.clock = clock;
        this.props = props;
    }

    void run(JobQueue.Job job, String owner) {
        try {
            organize(job, owner);
        } catch (RuntimeException e) {
            // 예상하지 못한 오류로 작업이 running에 남아 임대가 끝날 때마다 다시 호출되지 않게 끝낸다.
            log.error("analysis A failed unexpectedly", e);
            queue.fail(job, owner, STAGE, ClaudeGateway.ErrorClass.PERMANENT.code, "unexpected: " + e.getMessage());
        }
    }

    private void organize(JobQueue.Job job, String owner) {
        AnalysisInput.Prepared prepared;
        try {
            var found = input.prepare(job.materialId());
            if (found.isEmpty()) {
                queue.finish(job, owner, "cancelled");
                return;
            }
            prepared = found.get();
        } catch (AnalysisInput.Unusable e) {
            fail(job, owner, ClaudeGateway.ErrorClass.PERMANENT, e.getMessage());
            return;
        }
        var startedAt = clock.instant();
        var request = new ClaudeGateway.ExtractRequest(props.model(), props.maxTokens(), system, schema,
                prepared.images(), prepared.text());
        ClaudeGateway.Extraction extraction;
        try {
            extraction = gateway.extract(request);
        } catch (ClaudeGateway.GatewayException e) {
            record(job, prepared, startedAt, e.partial, e.errorClass.outcome);
            fail(job, owner, e.errorClass, e.getMessage());
            return;
        }
        OrganizeOutput output;
        try {
            output = OrganizeOutput.parse(extraction.json());
        } catch (OrganizeOutput.Invalid e) {
            record(job, prepared, startedAt, extraction, ClaudeGateway.ErrorClass.SCHEMA_VIOLATION.outcome);
            fail(job, owner, ClaudeGateway.ErrorClass.SCHEMA_VIOLATION, e.getMessage());
            return;
        }
        record(job, prepared, startedAt, extraction, "ok");
        var applied = applier.apply(job, owner, output);
        log.info("analysis A finished: {}", applied);
    }

    /**
     * 일시적 오류는 지수 백오프로 다시 시도하고(설정 횟수까지), 스키마 위반은 한 번 더 시도한다.
     * 그 밖의 오류나 횟수를 넘으면 problem(failed)이 된다. 이전 적용 결과는 남는다.
     */
    private void fail(JobQueue.Job job, String owner, ClaudeGateway.ErrorClass errorClass, String message) {
        var retries = switch (errorClass) {
            case TRANSIENT -> props.maxRetries();
            case SCHEMA_VIOLATION -> 1; // ‘반복’ 스키마 위반만 실패로 본다.
            default -> 0;
        };
        if (job.attempts() <= retries) {
            var delay = props.retryBaseDelay().multipliedBy(1L << (job.attempts() - 1));
            queue.retryLater(job, owner, clock.instant().plus(delay), STAGE, errorClass.code, message);
            log.warn("analysis A attempt failed, retrying in {}: {}", delay, message);
        } else {
            // shortcut: 예산 소진도 지금은 실패로 둔다. 기다렸다가 이어 가는 waiting_budget은 #52에서 붙인다.
            queue.fail(job, owner, STAGE, errorClass.code, message);
            log.warn("analysis A failed ({}): {}", errorClass.code, message);
        }
    }

    /** 모델 호출마다 분석 실행 기록 한 행 */
    private void record(JobQueue.Job job, AnalysisInput.Prepared prepared, Instant startedAt,
                        ClaudeGateway.Extraction usage, String outcome) {
        db.sql("""
                        insert into analysis_runs (job_id, attempt, stage, model, prompt_version, schema_version,
                                                   input_transform, input_tokens, output_tokens, cost_usd, latency_ms,
                                                   outcome, canned_response, started_at)
                        values (:job, :attempt, :stage, :model, :prompt, :schema, cast(:transform as jsonb), :in, :out,
                                :cost, :latency, :outcome, :canned, :started)
                        """)
                .param("job", job.id()).param("attempt", job.attempts()).param("stage", STAGE)
                .param("model", props.model()).param("prompt", PROMPT_VERSION)
                .param("schema", OrganizeOutput.SCHEMA_VERSION).param("transform", json(prepared.transform()))
                .param("in", usage == null ? null : usage.inputTokens())
                .param("out", usage == null ? null : usage.outputTokens())
                .param("cost", usage == null ? null : usage.costUsd())
                .param("latency", Duration.between(startedAt, clock.instant()).toMillis())
                .param("outcome", outcome).param("canned", usage != null && usage.canned())
                .param("started", Timestamp.from(startedAt)).update();
    }

    private static String json(Map<String, Object> value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String resource(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
