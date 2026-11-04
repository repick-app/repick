package com.nebulaesthetic.repick.analysis;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties("repick.analysis")
public record AnalysisProperties(int threads, Duration pollInterval, Duration lease, int maxRetries,
                                 Duration retryBaseDelay, String model, long maxTokens, List<String> heicCommands) {
}
