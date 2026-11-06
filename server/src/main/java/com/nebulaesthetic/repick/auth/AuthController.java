package com.nebulaesthetic.repick.auth;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.nebulaesthetic.repick.ApiException;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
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
    private final AccountDeletion deletion;

    AuthController(EmailLoginService emailLogin, SessionService sessions, SocialLoginService socialLogin,
                   AccountDeletion deletion) {
        this.emailLogin = emailLogin;
        this.sessions = sessions;
        this.socialLogin = socialLogin;
        this.deletion = deletion;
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

    /** 로그아웃. 세션 확인 없이 받는다: 오프라인에서 한 로그아웃을 나중에 보낼 때 세션이 이미 만료됐을 수 있다. */
    @DeleteMapping("/api/auth/session")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void logout(HttpServletRequest request) {
        sessions.revoke(SessionWebConfig.bearer(request));
    }

    @GetMapping("/api/me")
    Me me(CurrentAccount account) {
        var profile = sessions.profileOf(account);
        return new Me(account.id(), profile.provider(), profile.email());
    }

    /** 계정 삭제 시작. 접근을 막은 뒤 응답하고, 자료는 작업이 지운다. 다시 보내면 account_deleted다. */
    @DeleteMapping("/api/me")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void deleteAccount(CurrentAccount account) {
        deletion.start(account);
    }
}
