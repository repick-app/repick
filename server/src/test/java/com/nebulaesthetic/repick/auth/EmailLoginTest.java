package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class EmailLoginTest extends S1Test {

    String email() {
        return "user-" + UUID.randomUUID() + "@example.com";
    }

    @Test
    void correctCodeLogsInAndSessionReachesAccount() {
        var email = email();
        assertThat(post("/api/auth/email/code", Map.of("email", email)).getStatusCode().value()).isEqualTo(202);

        var res = post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"));

        assertThat(res.getStatusCode().value()).isEqualTo(201);
        var token = (String) res.getBody().get("token");
        var me = get("/api/me", token);
        assertThat(me.getStatusCode().value()).isEqualTo(200);
        assertThat(me.getBody()).containsEntry("email", email).containsEntry("accountId", res.getBody().get("accountId"));
    }

    org.springframework.http.ResponseEntity<Map> verify(String email, String code) {
        return post("/api/auth/email/session", Map.of("email", email, "code", code, "deviceInstallId", "device-1"));
    }

    String wrong(String code) {
        return code.equals("000000") ? "111111" : "000000";
    }

    void assertRejected(org.springframework.http.ResponseEntity<Map> res, String error) {
        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", error);
    }

    @Test
    void wrongCodeIsRejected() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));

        assertRejected(verify(email, wrong(mail.lastCodeFor(email))), "code_invalid");
    }

    @Test
    void codeForEmailThatNeverRequestedIsRejectedTheSameWay() {
        assertRejected(verify(email(), "123456"), "code_invalid");
    }

    @Test
    void expiredCodeIsRejected() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));
        clock.advance(Duration.ofMinutes(11));

        assertRejected(verify(email, mail.lastCodeFor(email)), "code_expired");
    }

    @Test
    void tooManyWrongAttemptsLockTheCodeEvenIfCorrectLater() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));
        var code = mail.lastCodeFor(email);
        for (int i = 0; i < 5; i++) {
            assertRejected(verify(email, wrong(code)), "code_invalid");
        }

        assertRejected(verify(email, code), "code_attempts_exceeded");
    }

    @Test
    void usedCodeCannotBeReused() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));
        var code = mail.lastCodeFor(email);
        assertThat(verify(email, code).getStatusCode().value()).isEqualTo(201);

        assertRejected(verify(email, code), "code_used");
    }

    @Test
    void resendWithinIntervalIsRefusedThenAllowed() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));

        var tooSoon = post("/api/auth/email/code", Map.of("email", email));
        assertThat(tooSoon.getStatusCode().value()).isEqualTo(429);
        assertThat(tooSoon.getBody()).containsEntry("error", "resend_too_soon").containsKey("retryAfterSeconds");

        clock.advance(Duration.ofSeconds(61));
        assertThat(post("/api/auth/email/code", Map.of("email", email)).getStatusCode().value()).isEqualTo(202);
    }

    @Test
    void resendingReplacesThePreviousCode() {
        var email = email();
        post("/api/auth/email/code", Map.of("email", email));
        var first = mail.lastCodeFor(email);
        clock.advance(Duration.ofSeconds(61));
        post("/api/auth/email/code", Map.of("email", email));
        var second = mail.lastCodeFor(email);

        if (!first.equals(second)) {
            assertRejected(verify(email, first), "code_invalid");
        }
        assertThat(verify(email, second).getStatusCode().value()).isEqualTo(201);
    }

    @Test
    void sameEmailLogsIntoSameAccountAndEmailIsNormalized() {
        var email = email();
        var first = login(email);
        clock.advance(Duration.ofSeconds(61));
        var second = login("  " + email.toUpperCase() + " ");

        assertThat(second.get("accountId")).isEqualTo(first.get("accountId"));
        assertThat(second.get("token")).isNotEqualTo(first.get("token"));
    }

    @Test
    void requestResponseDoesNotRevealWhetherEmailHasAccount() {
        var existing = email();
        login(existing);
        clock.advance(Duration.ofSeconds(61));

        var forExisting = post("/api/auth/email/code", Map.of("email", existing));
        var forNew = post("/api/auth/email/code", Map.of("email", email()));

        assertThat(forExisting.getStatusCode()).isEqualTo(forNew.getStatusCode());
        assertThat(forExisting.getBody()).isEqualTo(forNew.getBody());
    }

    @Test
    void invalidEmailIsRejected() {
        var res = post("/api/auth/email/code", Map.of("email", "not-an-email"));

        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "email_invalid");
    }

    Map login(String email) {
        post("/api/auth/email/code", Map.of("email", email));
        var normalized = email.trim().toLowerCase();
        var res = verify(email, mail.lastCodeFor(normalized));
        assertThat(res.getStatusCode().value()).isEqualTo(201);
        return res.getBody();
    }
}
