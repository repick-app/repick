package com.nebulaesthetic.repick.auth;

import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
class AuthController {

    private final EmailLoginService emailLogin;
    private final SessionService sessions;

    AuthController(EmailLoginService emailLogin, SessionService sessions) {
        this.emailLogin = emailLogin;
        this.sessions = sessions;
    }

    record EmailCodeRequest(String email) {
    }

    record EmailCodeVerification(String email, String code, String deviceInstallId) {
    }

    record Me(UUID accountId, String email) {
    }

    @PostMapping("/api/auth/email/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void requestCode(@RequestBody EmailCodeRequest req) {
        emailLogin.requestCode(req.email());
    }

    @PostMapping("/api/auth/email/session")
    @ResponseStatus(HttpStatus.CREATED)
    EmailLoginService.NewSession verify(@RequestBody EmailCodeVerification req) {
        return emailLogin.verify(req.email(), req.code(), req.deviceInstallId());
    }

    @GetMapping("/api/me")
    Me me(CurrentAccount account) {
        return new Me(account.id(), sessions.emailOf(account));
    }
}
