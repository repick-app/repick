package com.nebulaesthetic.repick.analysis;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.List;

@ConfigurationProperties("repick.analysis")
public record AnalysisProperties(int threads, Duration pollInterval, Duration lease, int maxRetries,
                                 Duration retryBaseDelay, String model, long maxTokens, List<String> heicCommands,
                                 SearchBudget searchBudget, CostCap costCap) {

    /** 분석 B 작업 전체 한도(재시도 포함, 누적 사용량으로 판단) */
    public record SearchBudget(int maxSearches, Duration maxElapsed, BigDecimal maxCostUsd) {
    }

    /** 기간별 AI 비용 상한(최근 period 동안의 모델 호출 비용 합)과 재개 확인 간격 */
    public record CostCap(Duration period, BigDecimal maxCostUsd, Duration checkInterval) {
    }
}
