package com.nebulaesthetic.repick.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.nebulaesthetic.repick.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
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

    private static final Logger log = LoggerFactory.getLogger(AuthController.class);

    private final EmailLoginService emailLogin;
    private final SessionService sessions;
    private final SocialIdentityVerifier identities;

    AuthController(EmailLoginService emailLogin, SessionService sessions, SocialIdentityVerifier identities) {
        this.emailLogin = emailLogin;
        this.sessions = sessions;
        this.identities = identities;
    }

    record EmailCodeRequest(String email) {
    }

    record EmailCodeVerification(String email, String code, String deviceInstallId) {
    }

    record SocialLogin(String idToken, String deviceInstallId) {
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

    @PostMapping("/api/auth/{provider}/session")
    @ResponseStatus(HttpStatus.CREATED)
    NewSession socialLogin(@PathVariable("provider") String providerId, @RequestBody SocialLogin req) {
        var provider = SocialProvider.of(providerId)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "provider_unsupported"));
        SocialIdentityVerifier.VerifiedIdentity identity;
        try {
            identity = identities.verify(provider, req.idToken());
        } catch (SocialIdentityVerifier.InvalidIdentity e) {
            log.info("{} ID 토큰 거절: {}", provider.id, e.getMessage());
            throw new ApiException(HttpStatus.UNAUTHORIZED, "identity_invalid");
        }
        return sessions.open(provider.id, identity.subject(), identity.email(), req.deviceInstallId());
    }

    @GetMapping("/api/me")
    Me me(CurrentAccount account) {
        var profile = sessions.profileOf(account);
        return new Me(account.id(), profile.provider(), profile.email());
    }
}
