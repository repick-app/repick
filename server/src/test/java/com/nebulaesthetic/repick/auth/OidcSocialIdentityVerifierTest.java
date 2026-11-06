package com.nebulaesthetic.repick.auth;

import com.nimbusds.jose.jwk.JWKSet;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.source.ImmutableJWKSet;
import com.nimbusds.jwt.JWTClaimsSet;
import org.junit.jupiter.api.Test;

import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;

import static com.nebulaesthetic.repick.auth.OidcIdTokensTest.CLIENT_ID;
import static com.nebulaesthetic.repick.auth.OidcIdTokensTest.CLOCK;
import static com.nebulaesthetic.repick.auth.OidcIdTokensTest.token;
import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * 공급자별 검증: 카카오 ID 토큰은 카카오 키(JWKS)로 서명되고 iss가 https://kauth.kakao.com, aud가 우리 카카오 앱 키여야 한다.
 * https://developers.kakao.com/docs/ko/kakaologin/utilize#oidc
 */
class OidcSocialIdentityVerifierTest {

    static final String KAKAO_APP_KEY = "kakao-native-app-key";
    static final RSAKey GOOGLE_KEY = OidcIdTokensTest.GOOGLE_KEY;
    static final RSAKey KAKAO_KEY = OidcIdTokensTest.key("kakao-key");

    // 공급자 JWKS 주소마다 시험 키를 준다. 주소가 다르면 다른 키로 서명한 토큰은 통과하지 않는다.
    static final Map<String, RSAKey> KEYS_BY_URL = Map.of(
            "https://www.googleapis.com/oauth2/v3/certs", GOOGLE_KEY,
            "https://kauth.kakao.com/.well-known/jwks.json", KAKAO_KEY);

    static OidcSocialIdentityVerifier verifier(List<String> kakaoAppKeys) {
        var props = new AuthProperties(null, 0, null, null, null, Duration.ofMinutes(10),
                new AuthProperties.Google(List.of(CLIENT_ID)), new AuthProperties.Kakao(kakaoAppKeys));
        return new OidcSocialIdentityVerifier(props, CLOCK,
                url -> new ImmutableJWKSet<>(new JWKSet(KEYS_BY_URL.get(url).toPublicJWK())));
    }

    final OidcSocialIdentityVerifier verifier = verifier(List.of(KAKAO_APP_KEY));

    static String kakaoToken(RSAKey key, Consumer<JWTClaimsSet.Builder> change) {
        return token(key, c -> {
            c.issuer("https://kauth.kakao.com").audience(KAKAO_APP_KEY).subject("4012345678").claim("email", null);
            change.accept(c);
        });
    }

    @Test
    void kakaoTokenGivesMemberNumberAsSubject() {
        var identity = verifier.verify(SocialProvider.KAKAO, kakaoToken(KAKAO_KEY, c -> { }));

        assertThat(identity.subject()).isEqualTo("4012345678");
        assertThat(identity.email()).isNull();
        assertThat(identity.nonce()).isEqualTo("server-nonce");
    }

    @Test
    void kakaoTokenForAnotherAppIsRejected() {
        assertRejected(SocialProvider.KAKAO, kakaoToken(KAKAO_KEY, c -> c.audience("someone-elses-app-key")));
    }

    @Test
    void kakaoTokenWithGoogleIssuerIsRejected() {
        assertRejected(SocialProvider.KAKAO, kakaoToken(KAKAO_KEY, c -> c.issuer("https://accounts.google.com")));
    }

    @Test
    void kakaoTokenSignedWithGoogleKeyIsRejected() {
        assertRejected(SocialProvider.KAKAO, kakaoToken(GOOGLE_KEY, c -> { }));
    }

    @Test
    void googleTokenIsNotAcceptedAsKakao() {
        assertRejected(SocialProvider.KAKAO, token(GOOGLE_KEY, c -> { }));
    }

    @Test
    void kakaoTokenIsNotAcceptedAsGoogle() {
        assertRejected(SocialProvider.GOOGLE, kakaoToken(KAKAO_KEY, c -> c.audience(CLIENT_ID)));
    }

    @Test
    void googleTokenStillVerifies() {
        assertThat(verifier.verify(SocialProvider.GOOGLE, token(GOOGLE_KEY, c -> { })).subject()).isEqualTo("1234567890");
    }

    @Test
    void withoutKakaoAppKeyEveryKakaoTokenIsRejected() {
        var unconfigured = verifier(List.of());

        assertThatThrownBy(() -> unconfigured.verify(SocialProvider.KAKAO, kakaoToken(KAKAO_KEY, c -> { })))
                .isInstanceOf(SocialIdentityVerifier.InvalidIdentity.class);
    }

    void assertRejected(SocialProvider provider, String token) {
        assertThatThrownBy(() -> verifier.verify(provider, token))
                .isInstanceOf(SocialIdentityVerifier.InvalidIdentity.class);
    }
}
