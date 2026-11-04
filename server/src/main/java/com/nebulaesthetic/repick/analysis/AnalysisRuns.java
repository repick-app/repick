package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.Map;

/** 분석 실행 기록: 모델(및 링크 확보) 호출 한 번 = 한 행 */
@Component
class AnalysisRuns {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;
    private final Clock clock;

    AnalysisRuns(JdbcClient db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    /** 모델 호출 정보. 사용량은 응답을 받지 못했으면 없다. */
    record ModelCall(String model, String promptVersion, String schemaVersion, Map<String, Object> transform,
                     ClaudeGateway.Extraction usage) {
    }

    /** `call`은 모델을 부르지 않는 단계(LINK_FETCH)면 null, `output`은 남길 결과가 있을 때만 준다. */
    void record(JobQueue.Job job, String stage, ModelCall call, Instant startedAt, String outcome,
                Map<String, Object> output) {
        var usage = call == null ? null : call.usage();
        db.sql("""
                        insert into analysis_runs (job_id, attempt, stage, model, prompt_version, schema_version,
                                                   input_transform, input_tokens, output_tokens, cost_usd, latency_ms,
                                                   outcome, canned_response, started_at, output)
                        values (:job, :attempt, :stage, :model, :prompt, :schema, cast(:transform as jsonb), :in, :out,
                                :cost, :latency, :outcome, :canned, :started, cast(:output as jsonb))
                        """)
                .param("job", job.id()).param("attempt", job.attempts()).param("stage", stage)
                .param("model", call == null ? null : call.model())
                .param("prompt", call == null ? null : call.promptVersion())
                .param("schema", call == null ? null : call.schemaVersion())
                .param("transform", json(call == null ? Map.of() : call.transform()))
                .param("in", usage == null ? null : usage.inputTokens())
                .param("out", usage == null ? null : usage.outputTokens())
                .param("cost", usage == null ? null : usage.costUsd())
                .param("latency", Duration.between(startedAt, clock.instant()).toMillis())
                .param("outcome", outcome).param("canned", usage != null && usage.canned())
                .param("started", Timestamp.from(startedAt))
                .param("output", output == null ? null : json(output)).update();
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }
}
