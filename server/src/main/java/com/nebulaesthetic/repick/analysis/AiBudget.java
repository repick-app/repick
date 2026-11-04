package com.nebulaesthetic.repick.analysis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.sql.Timestamp;
import java.time.Clock;

/**
 * AI 사용 한도. 게이트웨이의 예산 소진이나 기간별 비용 상한에 닿으면 정리 작업을 waiting_budget으로 기다리게 하고,
 * 주기적 확인에서 회복되면 이어 간다. 자동 충전이나 모델 변경은 하지 않는다.
 */
@Component
public class AiBudget {

    private static final Logger log = LoggerFactory.getLogger(AiBudget.class);

    private final JobQueue queue;
    private final JdbcClient db;
    private final Clock clock;
    private final AnalysisProperties.CostCap cap;

    AiBudget(JobQueue queue, JdbcClient db, Clock clock, AnalysisProperties props) {
        this.queue = queue;
        this.db = db;
        this.clock = clock;
        this.cap = props.costCap();
    }

    /** 새 작업이 모델을 부르지 말고 기다려야 하는가: 기다리는 작업이 있거나 기간 비용 상한에 닿았다. */
    boolean exhausted() {
        return queue.waitingBudget() || capReached();
    }

    /**
     * 주기적 확인. 비용 상한 기간이 지났으면 기다리는 작업을 다시 실행 대기로 돌린다.
     * 게이트웨이 예산 소진은 미리 알 수 없어 그냥 돌리고, 여전히 없으면 첫 작업이 다시 기다리게 된다.
     */
    public int checkAndResume() {
        if (capReached()) return 0;
        var resumed = queue.resumeWaitingBudget();
        if (resumed > 0) log.info("resumed {} jobs waiting for AI budget", resumed);
        return resumed;
    }

    private boolean capReached() {
        var spent = db.sql("select coalesce(sum(cost_usd), 0) from analysis_runs where started_at >= :since")
                .param("since", Timestamp.from(clock.instant().minus(cap.period())))
                .query(BigDecimal.class).single();
        return spent.compareTo(cap.maxCostUsd()) >= 0;
    }
}
