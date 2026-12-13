package com.nebulaesthetic.repick.auth;

import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.SecurityContext;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.net.MalformedURLException;
import java.net.URI;
import java.time.Clock;
import java.util.Set;
import java.util.function.Function;

/** 소셜 신원 검증 포트의 실제 구현: 공급자마다 OIDC ID 토큰을 검증한다. */
@Component
class OidcSocialIdentityVerifier implements SocialIdentityVerifier {

    // https://developers.google.com/identity/sign-in/android/backend-auth (iss 두 형태, JWKS 주소)
    private static final Set<String> GOOGLE_ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");
    static final String GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";
    // https://developers.kakao.com/docs/ko/kakaologin/utilize#oidc (iss, RS256),
    // jwks_uri는 https://kauth.kakao.com/.well-known/openid-configuration 값
    private static final Set<String> KAKAO_ISSUERS = Set.of("https://kauth.kakao.com");
    static final String KAKAO_JWKS = "https://kauth.kakao.com/.well-known/jwks.json";

    private final OidcIdTokens google;
    private final OidcIdTokens kakao;

    @Autowired
    OidcSocialIdentityVerifier(AuthProperties props, Clock clock) {
        this(props, clock, OidcSocialIdentityVerifier::remoteKeys);
    }

    /** @param keys JWKS 주소로 공급자 키 집합을 준다(시험에서는 만든 키). */
    OidcSocialIdentityVerifier(AuthProperties props, Clock clock, Function<String, JWKSource<SecurityContext>> keys) {
        this.google = new OidcIdTokens(GOOGLE_ISSUERS, props.google().clientIds(), keys.apply(GOOGLE_JWKS), clock);
        this.kakao = new OidcIdTokens(KAKAO_ISSUERS, props.kakao().appKeys(), keys.apply(KAKAO_JWKS), clock);
    }

    // 키는 처음 검증할 때 받아 캐시한다(공급자 키 회전 때 모르는 kid가 오면 다시 받는다).
    private static JWKSource<SecurityContext> remoteKeys(String url) {
        try {
            return JWKSourceBuilder.create(URI.create(url).toURL()).retrying(true).build();
        } catch (MalformedURLException e) {
            throw new IllegalStateException(e);
        }
    }

    @Override
    public VerifiedIdentity verify(SocialProvider provider, String idToken) {
        // 개발 전용 시연 로그인: 서버를 REPICK_DEV_LOGIN=1로 띄웠을 때만 'dev:<nonce>' 토큰을 시연 계정(demo@local)으로 받는다.
        // 운영 서버에는 이 환경 변수를 두지 않는다(두면 누구나 시연 계정으로 들어온다).
        if ("1".equals(System.getenv("REPICK_DEV_LOGIN")) && idToken != null && idToken.startsWith("dev:")) {
            return new VerifiedIdentity("dev-demo", "demo@local", idToken.substring(4));
        }
        var tokens = switch (provider) {
            case GOOGLE -> google;
            case KAKAO -> kakao;
        };
        return tokens.verify(idToken);
    }
}
