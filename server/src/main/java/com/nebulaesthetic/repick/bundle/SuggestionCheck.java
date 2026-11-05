package com.nebulaesthetic.repick.bundle;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

/** 묶음 제안 주기 점검: 정리와 상관없이 바뀐 것(정리 수정·자료 삭제·기간 경과)을 check-interval마다 반영한다. */
@Component
class SuggestionCheck implements SmartLifecycle {

    private static final Logger log = LoggerFactory.getLogger(SuggestionCheck.class);

    private final BundleSuggestions suggestions;
    private final SuggestionProperties props;
    private ScheduledExecutorService executor;

    SuggestionCheck(BundleSuggestions suggestions, SuggestionProperties props) {
        this.suggestions = suggestions;
        this.props = props;
    }

    @Override
    public void start() {
        var interval = props.checkInterval().toMillis();
        if (interval <= 0) return;
        executor = Executors.newSingleThreadScheduledExecutor();
        executor.scheduleWithFixedDelay(() -> {
            try {
                suggestions.refreshAll();
            } catch (Throwable e) {
                log.error("suggestion check error", e);
            }
        }, interval, interval, TimeUnit.MILLISECONDS);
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
