package com.nebulaesthetic.repick.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

@ConfigurationProperties("repick.auth")
public record AuthProperties(Duration codeTtl, int codeMaxAttempts, Duration codeResendInterval, Duration sessionTtl,
                             String codeHashSecret) {
}
