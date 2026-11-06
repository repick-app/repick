package com.nebulaesthetic.repick.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.nebulaesthetic.repick.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
class AuthController {

    private final EmailLoginService emailLogin;
    private final SessionService sessions;
    private final SocialLoginService socialLogin;

    AuthController(EmailLoginService emailLogin, SessionService sessions, SocialLoginService socialLogin) {
        this.emailLogin = emailLogin;
        this.sessions = sessions;
        this.socialLogin = socialLogin;
    }

    record EmailCodeRequest(String email) {
    }

    record EmailCodeVerification(String email, String code, String deviceInstallId) {
    }

    record LoginNonce(String nonce) {
    }

    record SocialLogin(String idToken, String nonce, String deviceInstallId) {
    }

    record Me(UUID accountId, String provider, @JsonInclude(JsonInclude.Include.NON_NULL) String email) {
    }

    @PostMapping("/api/auth/email/code")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void requestCode(@RequestBody EmailCodeRequest req) {
        emailLogin.requestCode(req.email());
    }

    @PostMapping("/api/auth/email/session")
    @ResponseStatus(HttpStatus.CREATED)
    NewSession verify(@RequestBody EmailCodeVerification req) {
        return emailLogin.verify(req.email(), req.code(), req.deviceInstallId());
    }

    @PostMapping("/api/auth/nonce")
    @ResponseStatus(HttpStatus.CREATED)
    LoginNonce nonce() {
        return new LoginNonce(socialLogin.issueNonce());
    }

    @PostMapping("/api/auth/{provider}/session")
    @ResponseStatus(HttpStatus.CREATED)
    NewSession socialLogin(@PathVariable("provider") String providerId, @RequestBody SocialLogin req) {
        var provider = SocialProvider.of(providerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "provider_unsupported"));
        return socialLogin.login(provider, req.idToken(), req.nonce(), req.deviceInstallId());
    }

    @GetMapping("/api/me")
    Me me(CurrentAccount account) {
        var profile = sessions.profileOf(account);
        return new Me(account.id(), profile.provider(), profile.email());
    }
}
