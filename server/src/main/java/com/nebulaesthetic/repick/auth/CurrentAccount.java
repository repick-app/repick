package com.nebulaesthetic.repick.auth;

import java.util.UUID;

/** 요청 세션의 계정. 다른 모듈은 컨트롤러 인자로 이것만 받는다. */
public record CurrentAccount(UUID id) {
}
