package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;
import org.springframework.http.ResponseEntity;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SocialLoginTest extends S1Test {

    ResponseEntity<Map> login(String provider, String idToken, String device) {
        return post("/api/auth/" + provider + "/session", Map.of("idToken", idToken, "deviceInstallId", device));
    }

    Map loggedIn(String provider, String idToken, String device) {
        var res = login(provider, idToken, device);
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return res.getBody();
    }

    String subject() {
        return "google-sub-" + UUID.randomUUID();
    }

    @Test
    void firstGoogleLoginCreatesAccountAndSessionShowsProvider() {
        var email = "user-" + UUID.randomUUID() + "@gmail.com";
        var session = loggedIn("google", social.idToken("google", subject(), email), "device-1");

        var me = get("/api/me", (String) session.get("token"));
        assertThat(me.getStatusCode().value()).isEqualTo(200);
        assertThat(me.getBody()).containsEntry("accountId", session.get("accountId"))
                .containsEntry("provider", "google").containsEntry("email", email);
    }

    @Test
    void sameGoogleAccountOnAnotherDeviceOpensSameAccount() {
        var subject = subject();
        var first = loggedIn("google", social.idToken("google", subject, "a@gmail.com"), "device-1");
        clock.advance(Duration.ofDays(1));
        // 공급자 이메일이 바뀌어도 주체 ID가 같으면 같은 계정이다.
        var second = loggedIn("google", social.idToken("google", subject, "renamed@gmail.com"), "device-2");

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

        var byGoogle = loggedIn("google", social.idToken("google", subject(), email), "device-1");

        assertThat(byGoogle.get("accountId")).isNotEqualTo(byEmail.get("accountId"));
        assertThat(get("/api/me", (String) byEmail.get("token")).getBody()).containsEntry("provider", "email");
    }

    @Test
    void googleAccountWithoutEmailHasNoEmail() {
        var session = loggedIn("google", social.idToken("google", subject(), null), "device-1");

        assertThat(get("/api/me", (String) session.get("token")).getBody())
                .containsEntry("provider", "google").doesNotContainKey("email");
    }

    @Test
    void rejectedIdentityLeavesNoSession() {
        var res = login("google", "not-a-token", "device-1");

        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "identity_invalid");
    }

    @Test
    void tokenFromAnotherProviderIsRejected() {
        var res = login("google", social.idToken("kakao", subject(), null), "device-1");

        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "identity_invalid");
    }

    @Test
    void unknownProviderIsRejected() {
        var res = login("myspace", social.idToken("myspace", subject(), null), "device-1");

        assertThat(res.getStatusCode().value()).isEqualTo(404);
        assertThat(res.getBody()).containsEntry("error", "provider_unsupported");
    }

    @Test
    void missingDeviceInstallIdIsRejected() {
        var res = post("/api/auth/google/session", Map.of("idToken", social.idToken("google", subject(), null)));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
    }
}
