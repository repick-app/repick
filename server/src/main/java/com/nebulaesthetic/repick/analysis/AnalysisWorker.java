package com.nebulaesthetic.repick.analysis;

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

    private final JobQueue queue;
    private final OrganizeMaterial organize;
    private final AnalysisProperties props;
    private ScheduledExecutorService executor;

    AnalysisWorker(JobQueue queue, OrganizeMaterial organize, AnalysisProperties props) {
        this.queue = queue;
        this.organize = organize;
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
            organize.run(job, owner);
        } finally {
            MDC.remove("jobId");
            MDC.remove("attempt");
        }
        return true;
    }

    @Override
    public void start() {
        if (props.threads() <= 0) return;
        executor = Executors.newScheduledThreadPool(props.threads());
        for (int i = 0; i < props.threads(); i++) {
            var owner = "worker-" + UUID.randomUUID();
            executor.scheduleWithFixedDelay(() -> {
                try {
                    while (runOnce(owner)) {
                        // 밀린 작업은 쉬지 않고 이어서 처리한다.
                    }
                } catch (RuntimeException e) {
                    org.slf4j.LoggerFactory.getLogger(AnalysisWorker.class).error("analysis worker error", e);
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
