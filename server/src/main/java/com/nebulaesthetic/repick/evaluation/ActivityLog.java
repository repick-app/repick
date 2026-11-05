package com.nebulaesthetic.repick.evaluation;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.Map;
import java.util.UUID;

/** 평가용 행동 기록(activity_events). 평가 중이면 그때의 조건을 함께 남긴다. 부르는 쪽의 트랜잭션에 함께 들어간다. */
@Component
public class ActivityLog {

    private static final ObjectMapper JSON = new ObjectMapper();

    private final JdbcClient db;
    private final Clock clock;
    private final Evaluation evaluation;

    ActivityLog(JdbcClient db, Clock clock, Evaluation evaluation) {
        this.db = db;
        this.clock = clock;
        this.evaluation = evaluation;
    }

    /** subject: 행동 대상의 ID(없으면 null). payload는 JSON으로 남는다. */
    public void record(UUID accountId, String type, Object subject, Map<String, ?> payload) {
        var condition = evaluation.condition();
        db.sql("""
                        insert into activity_events (account_id, event_type, subject_id, payload, eval_condition,
                                                     occurred_at)
                        values (:account, :type, :subject, cast(:payload as jsonb), :condition, :now)
                        """)
                .param("account", accountId).param("type", type).param("subject", subject == null ? null : subject.toString())
                .param("payload", json(payload)).param("condition", condition == null ? null : condition.db())
                .param("now", Timestamp.from(clock.instant())).update();
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
