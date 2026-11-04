package com.nebulaesthetic.repick.auth;

/** 인증 메일 발송 포트. 테스트에서는 보낸 코드를 읽는 가짜로 바꾼다. */
public interface AuthMailSender {
    void send(String email, String code);
}
