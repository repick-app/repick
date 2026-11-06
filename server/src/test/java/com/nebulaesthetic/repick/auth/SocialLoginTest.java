package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SocialLoginTest extends S1Test {

    /** 로그인마다 서버가 주는 일회용 nonce. 앱은 이 값을 SDK에 넘겨 ID 토큰에 담는다. */
    String nonce() {
        var res = post("/api/auth/nonce", Map.of());
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return (String) res.getBody().get("nonce");
    }

    /** 공급자가 이 신원으로 서버 nonce를 담아 발급한 토큰으로 로그인한다. */
    ResponseEntity<Map> loginAs(String provider, String subject, String email, String device) {
        var nonce = nonce();
        return login(provider, social.idToken(provider, subject, email, nonce), nonce, device);
    }

    ResponseEntity<Map> login(String provider, String idToken, String nonce, String device) {
        return post("/api/auth/" + provider + "/session",
                Map.of("idToken", idToken, "nonce", nonce, "deviceInstallId", device));
    }

    Map loggedIn(String provider, String subject, String email, String device) {
        var res = loginAs(provider, subject, email, device);
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return res.getBody();
    }

    String subject() {
        return "google-sub-" + UUID.randomUUID();
    }

    void assertIdentityInvalid(ResponseEntity<Map> res) {
        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "identity_invalid");
    }

    @Test
    void firstGoogleLoginCreatesAccountAndSessionShowsProvider() {
        var email = "user-" + UUID.randomUUID() + "@gmail.com";
        var session = loggedIn("google", subject(), email, "device-1");

        var me = get("/api/me", (String) session.get("token"));
        assertThat(me.getStatusCode().value()).isEqualTo(200);
        assertThat(me.getBody()).containsEntry("accountId", session.get("accountId"))
                .containsEntry("provider", "google").containsEntry("email", email);
    }

    @Test
    void sameGoogleAccountOnAnotherDeviceOpensSameAccount() {
        var subject = subject();
        var first = loggedIn("google", subject, "a@gmail.com", "device-1");
        clock.advance(Duration.ofDays(1));
        // 공급자 이메일이 바뀌어도 주체 ID가 같으면 같은 계정이다.
        var second = loggedIn("google", subject, "renamed@gmail.com", "device-2");

        assertThat(second.get("accountId")).isEqualTo(first.get("accountId"));
        assertThat(second.get("token")).isNotEqualTo(first.get("token"));
        assertThat(get("/api/me", (String) first.get("token")).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void sameEmailWithDifferentProviderIsNotMerged() {
        var email = "same-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        var byEmail = post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1")).getBody();

        var byGoogle = loggedIn("google", subject(), email, "device-1");

        assertThat(byGoogle.get("accountId")).isNotEqualTo(byEmail.get("accountId"));
        assertThat(get("/api/me", (String) byEmail.get("token")).getBody()).containsEntry("provider", "email");
    }

    @Test
    void firstKakaoLoginCreatesAccountAndReLoginOpensSameAccount() {
        var subject = "kakao-sub-" + UUID.randomUUID();
        var first = loggedIn("kakao", subject, null, "device-1");
        assertThat(get("/api/me", (String) first.get("token")).getBody())
                .containsEntry("accountId", first.get("accountId")).containsEntry("provider", "kakao");

        clock.advance(Duration.ofDays(1));
        var again = loggedIn("kakao", subject, null, "device-2");

        assertThat(again.get("accountId")).isEqualTo(first.get("accountId"));
        assertThat(again.get("token")).isNotEqualTo(first.get("token"));
    }

    @Test
    void kakaoAccountWithSameEmailAsGoogleAccountIsNotMerged() {
        var email = "same-" + UUID.randomUUID() + "@example.com";
        var byGoogle = loggedIn("google", subject(), email, "device-1");

        var byKakao = loggedIn("kakao", "kakao-sub-" + UUID.randomUUID(), email, "device-1");

        assertThat(byKakao.get("accountId")).isNotEqualTo(byGoogle.get("accountId"));
        assertThat(get("/api/me", (String) byKakao.get("token")).getBody())
                .containsEntry("provider", "kakao").containsEntry("email", email);
        assertThat(get("/api/me", (String) byGoogle.get("token")).getBody()).containsEntry("provider", "google");
    }

    @Test
    void kakaoAndGoogleSubjectsAreSeparateNamespaces() {
        var subject = "shared-sub-" + UUID.randomUUID();
        var byGoogle = loggedIn("google", subject, null, "device-1");

        var byKakao = loggedIn("kakao", subject, null, "device-1");

        assertThat(byKakao.get("accountId")).isNotEqualTo(byGoogle.get("accountId"));
    }

    @Test
    void googleAccountWithoutEmailHasNoEmail() {
        var session = loggedIn("google", subject(), null, "device-1");

        assertThat(get("/api/me", (String) session.get("token")).getBody())
                .containsEntry("provider", "google").doesNotContainKey("email");
    }

    @Test
    void rejectedIdentityLeavesNoSession() {
        assertIdentityInvalid(login("google", "not-a-token", nonce(), "device-1"));
    }

    @Test
    void tokenFromAnotherProviderIsRejected() {
        var nonce = nonce();
        assertIdentityInvalid(login("google", social.idToken("kakao", subject(), null, nonce), nonce, "device-1"));
    }

    @Test
    void googleTokenSentToKakaoIsRejected() {
        var nonce = nonce();
        assertIdentityInvalid(login("kakao", social.idToken("google", subject(), null, nonce), nonce, "device-1"));
    }

    @Test
    void replayedTokenIsRejected() {
        var nonce = nonce();
        var token = social.idToken("google", subject(), null, nonce);
        assertThat(login("google", token, nonce, "device-1").getStatusCode().value()).isEqualTo(201);

        assertIdentityInvalid(login("google", token, nonce, "device-2"));
    }

    @Test
    void tokenForNonceTheServerNeverIssuedIsRejected() {
        var made = "made-up-" + UUID.randomUUID();
        assertIdentityInvalid(login("google", social.idToken("google", subject(), null, made), made, "device-1"));
    }

    @Test
    void tokenCarryingAnotherNonceIsRejected() {
        var issued = nonce();
        var token = social.idToken("google", subject(), null, nonce());

        assertIdentityInvalid(login("google", token, issued, "device-1"));
    }

    @Test
    void expiredNonceIsRejected() {
        var nonce = nonce();
        var token = social.idToken("google", subject(), null, nonce);
        clock.advance(Duration.ofMinutes(11));

        assertIdentityInvalid(login("google", token, nonce, "device-1"));
    }

    @Test
    void unknownProviderIsRejected() {
        var res = loginAs("myspace", subject(), null, "device-1");

        assertThat(res.getStatusCode().value()).isEqualTo(404);
        assertThat(res.getBody()).containsEntry("error", "provider_unsupported");
    }

    @Test
    void missingDeviceInstallIdIsRejected() {
        var nonce = nonce();
        var res = post("/api/auth/google/session",
                Map.of("idToken", social.idToken("google", subject(), null, nonce), "nonce", nonce));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
    }
}
