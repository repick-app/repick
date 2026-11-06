package com.nebulaesthetic.repick.auth;

import java.util.UUID;

/** 로그인으로 연 기기 세션. 토큰 원문은 이 응답에서만 나간다. */
public record NewSession(String token, UUID accountId) {
}
