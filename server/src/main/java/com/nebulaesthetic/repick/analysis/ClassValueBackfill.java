package com.nebulaesthetic.repick.analysis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.UUID;

/**
 * V10 전에 적용된 분류 값에 분류값을 이어 준다(앱 시작 때 한 번, 이어 줄 것이 없으면 아무 일도 하지 않는다).
 * 작업 스레드(AnalysisWorker)보다 먼저 돈다: 이어지지 않은 옛 행을 재분석이 바꾸면 분류값 필수 검사에 걸리기 때문이다.
 */
@Component
class ClassValueBackfill implements SmartLifecycle {

    private volatile boolean running;

    private static final Logger log = LoggerFactory.getLogger(ClassValueBackfill.class);

    private final JdbcClient db;
    private final ClassValues classValues;

    ClassValueBackfill(JdbcClient db, ClassValues classValues) {
        this.db = db;
        this.classValues = classValues;
    }

    private record Row(UUID id, UUID accountId, String key, String valueText) {
    }

    /** 기본 단계(작업 스레드)보다 먼저 시작한다. */
    @Override
    public int getPhase() {
        return DEFAULT_PHASE - 1;
    }

    @Override
    public void stop() {
        running = false;
    }

    @Override
    public boolean isRunning() {
        return running;
    }

    @Override
    public void start() {
        running = true;
        var rows = db.sql("""
                        select id, account_id, key, value_text from info_values
                        where field = 'classification' and class_value_id is null
                        """).query(Row.class).list();
        for (var r : rows) {
            db.sql("update info_values set class_value_id = :class where id = :id")
                    .param("class", classValues.resolve(r.accountId(), r.key(), r.valueText())).param("id", r.id())
                    .update();
        }
        if (!rows.isEmpty()) log.info("class values backfilled: {}", rows.size());
    }
}
