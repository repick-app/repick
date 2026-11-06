package com.nebulaesthetic.repick.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties("repick.auth")
public record AuthProperties(Duration codeTtl, int codeMaxAttempts, Duration codeResendInterval, Duration sessionTtl,
                             String codeHashSecret, Duration loginNonceTtl, Google google) {

    /** @param clientIds ID 토큰의 aud로 받아들일 OAuth 클라이언트 ID(웹·iOS). 비면 Google 로그인을 모두 거절한다. */
    public record Google(List<String> clientIds) {
        public Google {
            clientIds = clientIds == null ? List.of() : clientIds.stream().map(String::trim).filter(id -> !id.isEmpty()).toList();
        }
    }
}
