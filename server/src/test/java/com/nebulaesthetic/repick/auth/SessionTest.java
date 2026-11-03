package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SessionTest extends S1Test {

    String login() {
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    void assertSessionInvalid(String token) {
        var res = get("/api/me", token);
        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "session_invalid");
    }

    @Test
    void apiWithoutTokenIsRejected() {
        assertSessionInvalid(null);
    }

    @Test
    void apiWithUnknownTokenIsRejected() {
        assertSessionInvalid("not-a-real-token");
    }

    @Test
    void sessionUnusedLongerThanLifetimeExpires() {
        var token = login();
        clock.advance(Duration.ofDays(91));

        assertSessionInvalid(token);
    }

    @Test
    void usingSessionExtendsItsLifetime() {
        var token = login();
        clock.advance(Duration.ofDays(60));
        assertThat(get("/api/me", token).getStatusCode().value()).isEqualTo(200);
        clock.advance(Duration.ofDays(60));

        assertThat(get("/api/me", token).getStatusCode().value()).isEqualTo(200);
    }
}
