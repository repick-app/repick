package com.nebulaesthetic.repick.analysis;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;

@ConfigurationProperties("repick.analysis")
public record AnalysisProperties(int threads, Duration pollInterval, Duration lease, int maxRetries,
                                 Duration retryBaseDelay, String model, long maxTokens, List<String> heicCommands,
                                 SearchBudget searchBudget) {

    /** 분석 B 작업 전체 한도(재시도 포함, 누적 사용량으로 판단) */
    public record SearchBudget(int maxSearches, Duration maxElapsed, BigDecimal maxCostUsd) {
    }
}
