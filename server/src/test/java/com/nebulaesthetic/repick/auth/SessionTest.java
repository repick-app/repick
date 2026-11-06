package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.simple.JdbcClient;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SessionTest extends S1Test {

    @Autowired
    JdbcClient db;

    String login() {
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    void assertSessionInvalid(String token) {
        assertSessionInvalid(token, "/api/me");
    }

    void assertSessionInvalid(String token, String path) {
        var res = get(path, token);
        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "session_invalid");
    }

    @Test
    void apiWithoutTokenIsRejected() {
        assertSessionInvalid(null);
    }

    @Test
    void everyApiPathRequiresSessionByDefault() {
        assertSessionInvalid(null, "/api/anything-new");
    }

    @Test
    void missingDeviceInstallIdIsABadRequest() {
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));

        var res = post("/api/auth/email/session", Map.of("email", email, "code", mail.lastCodeFor(email)));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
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

    int logout(String token) {
        return http.delete().uri("/api/auth/session")
                .headers(h -> { if (token != null) h.set(HttpHeaders.AUTHORIZATION, "Bearer " + token); })
                .retrieve().toBodilessEntity().getStatusCode().value();
    }

    @Test
    void loggingOutRevokesOnlyThatSession() {
        var email = "user-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        var first = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
        clock.advance(Duration.ofMinutes(2));
        post("/api/auth/email/code", Map.of("email", email));
        var other = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-2"))
                .getBody().get("token");

        assertThat(logout(first)).isEqualTo(204);

        assertSessionInvalid(first);
        assertThat(get("/api/me", other).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void loggingOutAgainOrWithAnUnknownTokenStillSucceeds() {
        // 오프라인 로그아웃은 다음 연결 때 다시 보낸다. 이미 폐기·만료된 세션이어도 성공으로 끝나야 한다.
        var token = login();
        logout(token);

        assertThat(logout(token)).isEqualTo(204);
        assertThat(logout("not-a-real-token")).isEqualTo(204);
        assertThat(logout(null)).isEqualTo(204);
    }

    @Test
    void aDeletedAccountIsToldApartFromAnInvalidSession() {
        var token = login();
        var me = get("/api/me", token).getBody();
        db.sql("update accounts set status = 'deleting' where id = :id")
                .param("id", UUID.fromString((String) me.get("accountId"))).update();

        var res = get("/api/me", token);

        assertThat(res.getStatusCode().value()).isEqualTo(401);
        assertThat(res.getBody()).containsEntry("error", "account_deleted");
    }
}
