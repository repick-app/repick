package com.nebulaesthetic.repick.auth;

import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.jwk.source.JWKSourceBuilder;
import com.nimbusds.jose.proc.SecurityContext;
import org.springframework.stereotype.Component;

import java.net.MalformedURLException;
import java.net.URI;
import java.time.Clock;
import java.util.List;
import java.util.Set;

/** 소셜 신원 검증 포트의 실제 구현: 공급자마다 OIDC ID 토큰을 검증한다. */
@Component
class OidcSocialIdentityVerifier implements SocialIdentityVerifier {

    // https://developers.google.com/identity/sign-in/android/backend-auth (iss 두 형태, JWKS 주소)
    private static final Set<String> GOOGLE_ISSUERS = Set.of("https://accounts.google.com", "accounts.google.com");
    private static final String GOOGLE_JWKS = "https://www.googleapis.com/oauth2/v3/certs";

    private final OidcIdTokens google;

    OidcSocialIdentityVerifier(AuthProperties props, Clock clock) {
        var clientIds = props.google() == null ? List.<String>of() : props.google().clientIds();
        this.google = new OidcIdTokens(GOOGLE_ISSUERS, clientIds, remoteKeys(GOOGLE_JWKS), clock);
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
        var tokens = switch (provider) {
            case GOOGLE -> google;
        };
        return tokens.verify(idToken);
    }
}
