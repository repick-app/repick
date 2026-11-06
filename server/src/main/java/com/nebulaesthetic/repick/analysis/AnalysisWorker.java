package com.nebulaesthetic.repick.analysis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.slf4j.MDC;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** 작업 스레드. 설정한 수만큼 띄워 폴링 간격마다 작업을 가져가 실행한다(0이면 띄우지 않는다). */
@Component
public class AnalysisWorker implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(AnalysisWorker.class);

    private final JobQueue queue;
    private final OrganizeMaterial organize;
    private final AiBudget budget;
    private final DeleteAccountData deleteAccountData;
    private final AnalysisProperties props;
    private ScheduledExecutorService executor;

    AnalysisWorker(JobQueue queue, OrganizeMaterial organize, DeleteAccountData deleteAccountData, AiBudget budget,
                   AnalysisProperties props) {
        this.queue = queue;
        this.organize = organize;
        this.deleteAccountData = deleteAccountData;
        this.budget = budget;
        this.props = props;
    }

    /** 작업 하나를 가져가 실행한다. 가져갈 작업이 없으면 false다. */
    public boolean runOnce(String owner) {
        var claimed = queue.claim(owner);
        if (claimed.isEmpty()) return false;
        var job = claimed.get();
        MDC.put("jobId", String.valueOf(job.id()));
        MDC.put("attempt", String.valueOf(job.attempts()));
        try {
            // 계정 자료 삭제는 모델을 부르지 않아 AI 예산을 기다리지 않고, 끝날 때까지 다시 시도한다.
            if (job.kind().equals(DeleteAccountData.KIND)) {
                deleteAccountData.run(job, owner);
                return true;
            }
            if (budget.hold(job, owner)) return true;
            // 임대 만료로 거듭 이어받은 작업이 끝없이 다시 호출되지 않게 시도 횟수에 상한을 둔다.
            if (job.attempts() > props.maxRetries() + 1) {
                queue.fail(job, owner, OrganizeMaterial.STAGE, ClaudeGateway.ErrorClass.TRANSIENT.code, "too many attempts");
            } else {
                organize.run(job, owner);
            }
        } finally {
            MDC.remove("jobId");
            MDC.remove("attempt");
        }
        return true;
    }

    @Override
    public void start() {
        if (props.threads() <= 0) return;
        executor = Executors.newScheduledThreadPool(props.threads() + 1);
        executor.scheduleWithFixedDelay(() -> {
            try {
                budget.checkAndResume();
            } catch (Throwable e) {
                log.error("AI budget check error", e);
            }
        }, props.costCap().checkInterval().toMillis(), props.costCap().checkInterval().toMillis(),
                TimeUnit.MILLISECONDS);
        for (int i = 0; i < props.threads(); i++) {
            var owner = "worker-" + UUID.randomUUID();
            executor.scheduleWithFixedDelay(() -> {
                try {
                    while (runOnce(owner)) {
                        // 밀린 작업은 쉬지 않고 이어서 처리한다.
                    }
                } catch (Throwable e) {
                    // 예외가 나가면 이 스레드의 예약 실행이 멈추므로 여기서 기록하고 다음 폴링을 이어 간다.
                    log.error("analysis worker error", e);
                }
            }, 0, props.pollInterval().toMillis(), TimeUnit.MILLISECONDS);
        }
    }

    @Override
    public void stop() {
        if (executor != null) executor.shutdownNow();
        executor = null;
    }

    @Override
    public boolean isRunning() {
        return executor != null;
    }
}
