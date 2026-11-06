package com.nebulaesthetic.repick.auth;

import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import org.junit.jupiter.api.Test;

import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Set;
import java.util.function.Consumer;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Google ID 토큰 검증: 공급자 키(JWKS)로 서명하고, 발급자·대상·만료를 확인한다. 키는 시험에서 만든다. */
class OidcIdTokensTest {

    static final String CLIENT_ID = "web-client.apps.googleusercontent.com";
    static final RSAKey GOOGLE_KEY = key("google-key");
    static final RSAKey OTHER_KEY = key("google-key"); // 같은 kid, 다른 키(위조)

    static RSAKey key(String kid) {
        try {
            return new RSAKeyGenerator(2048).keyID(kid).generate();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    static final Instant NOW = Instant.parse("2026-11-03T00:00:00Z");
    static final Clock CLOCK = Clock.fixed(NOW, ZoneOffset.UTC);

    final OidcIdTokens google = new OidcIdTokens(
            Set.of("https://accounts.google.com", "accounts.google.com"),
            List.of(CLIENT_ID, "ios-client.apps.googleusercontent.com"),
            new ImmutableJWKSet<>(new JWKSet(GOOGLE_KEY.toPublicJWK())), CLOCK);

    static String token(RSAKey key, Consumer<JWTClaimsSet.Builder> change) {
        try {
            var claims = new JWTClaimsSet.Builder()
                    .issuer("https://accounts.google.com")
                    .audience(CLIENT_ID)
                    .subject("1234567890")
                    .claim("email", "a@gmail.com")
                    .claim("nonce", "server-nonce")
                    .issueTime(Date.from(NOW))
                    .expirationTime(Date.from(NOW.plus(Duration.ofHours(1))));
            change.accept(claims);
            var jwt = new SignedJWT(new JWSHeader.Builder(JWSAlgorithm.RS256).keyID(key.getKeyID()).build(), claims.build());
            jwt.sign(new RSASSASigner(key));
            return jwt.serialize();
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    @Test
    void validTokenGivesSubjectEmailAndNonce() {
        var identity = google.verify(token(GOOGLE_KEY, c -> { }));

        assertThat(identity.subject()).isEqualTo("1234567890");
        assertThat(identity.email()).isEqualTo("a@gmail.com");
        assertThat(identity.nonce()).isEqualTo("server-nonce");
    }

    @Test
    void anyConfiguredClientIdIsAcceptedAsAudience() {
        var identity = google.verify(token(GOOGLE_KEY, c -> c.audience("ios-client.apps.googleusercontent.com")));

        assertThat(identity.subject()).isEqualTo("1234567890");
    }

    @Test
    void shortIssuerFormIsAccepted() {
        assertThat(google.verify(token(GOOGLE_KEY, c -> c.issuer("accounts.google.com"))).subject())
                .isEqualTo("1234567890");
    }

    @Test
    void tokenForAnotherAppIsRejected() {
        assertRejected(token(GOOGLE_KEY, c -> c.audience("someone-elses-app.apps.googleusercontent.com")));
    }

    @Test
    void tokenFromAnotherIssuerIsRejected() {
        assertRejected(token(GOOGLE_KEY, c -> c.issuer("https://evil.example.com")));
    }

    @Test
    void expiredTokenIsRejected() {
        assertRejected(token(GOOGLE_KEY, c -> c.expirationTime(Date.from(NOW.minus(Duration.ofMinutes(10))))));
    }

    @Test
    void tokenSignedWithAnotherKeyIsRejected() {
        assertRejected(token(OTHER_KEY, c -> { }));
    }

    @Test
    void tokenWithoutSubjectIsRejected() {
        assertRejected(token(GOOGLE_KEY, c -> c.subject(null)));
    }

    @Test
    void unsignedOrGarbageTokenIsRejected() {
        assertRejected("not.a.jwt");
        assertRejected(null);
    }

    @Test
    void withoutConfiguredClientIdsEveryTokenIsRejected() {
        var unconfigured = new OidcIdTokens(Set.of("https://accounts.google.com"), List.of(),
                new ImmutableJWKSet<>(new JWKSet(GOOGLE_KEY.toPublicJWK())), CLOCK);

        assertThatThrownBy(() -> unconfigured.verify(token(GOOGLE_KEY, c -> { })))
                .isInstanceOf(SocialIdentityVerifier.InvalidIdentity.class);
    }

    void assertRejected(String token) {
        assertThatThrownBy(() -> google.verify(token)).isInstanceOf(SocialIdentityVerifier.InvalidIdentity.class);
    }
}
