package com.nebulaesthetic.repick.auth;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;
import java.util.List;

@ConfigurationProperties("repick.auth")
public record AuthProperties(Duration codeTtl, int codeMaxAttempts, Duration codeResendInterval, Duration sessionTtl,
                             String codeHashSecret, Duration loginNonceTtl, Google google,
                             Kakao kakao) {

    /** @param clientIds ID 토큰의 aud로 받아들일 OAuth 클라이언트 ID(웹·iOS). 비면 Google 로그인을 모두 거절한다. */
    public record Google(List<String> clientIds) {
        public Google {
            clientIds = trimmed(clientIds);
        }
    }

    /**
     * @param appKeys ID 토큰의 aud로 받아들일 카카오 앱 키. SDK 로그인의 aud는 SDK를 초기화한 네이티브 앱 키다.
     *                비면 카카오 로그인을 모두 거절한다.
     */
    public record Kakao(List<String> appKeys) {
        public Kakao {
            appKeys = trimmed(appKeys);
        }
    }

    private static List<String> trimmed(List<String> values) {
        return values == null ? List.of() : values.stream().map(String::trim).filter(v -> !v.isEmpty()).toList();
    }
}
