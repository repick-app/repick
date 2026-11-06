package com.nebulaesthetic.repick.auth;

import com.nimbusds.jose.JOSEException;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.jwk.source.JWKSource;
import com.nimbusds.jose.proc.BadJOSEException;
import com.nimbusds.jose.proc.JWSVerificationKeySelector;
import com.nimbusds.jose.proc.SecurityContext;
import com.nimbusds.jwt.proc.DefaultJWTClaimsVerifier;
import com.nimbusds.jwt.proc.DefaultJWTProcessor;

import java.text.ParseException;
import java.time.Clock;
import java.util.Date;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * 한 OIDC 공급자의 ID 토큰 검증: 공급자 키(JWKS)로 RS256 서명을 확인하고,
 * 발급자(iss)가 허용 값 중 하나인지, 대상(aud)이 우리 클라이언트 ID 중 하나인지, 만료(exp)가 지나지 않았는지 본다.
 * 카카오도 OIDC ID 토큰을 주므로 발급자·JWKS 주소·대상(앱 키)만 바꿔 같은 검증을 쓴다.
 */
class OidcIdTokens {

    private final Set<String> issuers;
    private final DefaultJWTProcessor<SecurityContext> processor;
    private final boolean configured;

    OidcIdTokens(Set<String> issuers, List<String> clientIds, JWKSource<SecurityContext> keys, Clock clock) {
        this.issuers = Set.copyOf(issuers);
        // 클라이언트 ID가 없으면(설정 전) 어떤 토큰도 받지 않는다.
        this.configured = !clientIds.isEmpty();
        this.processor = new DefaultJWTProcessor<>();
        processor.setJWSKeySelector(new JWSVerificationKeySelector<>(JWSAlgorithm.RS256, keys));
        processor.setJWTClaimsSetVerifier(new DefaultJWTClaimsVerifier<>(
                new HashSet<>(clientIds), null, Set.of("iss", "sub", "exp", "iat"), null) {
            @Override
            protected Date currentTime() {
                return Date.from(clock.instant());
            }
        });
    }

    SocialIdentityVerifier.VerifiedIdentity verify(String idToken) {
        if (!configured) {
            throw new SocialIdentityVerifier.InvalidIdentity("client ID가 설정되지 않았다");
        }
        if (idToken == null) {
            throw new SocialIdentityVerifier.InvalidIdentity("ID 토큰이 없다");
        }
        try {
            var claims = processor.process(idToken, null);
            if (!issuers.contains(claims.getIssuer())) {
                throw new SocialIdentityVerifier.InvalidIdentity("발급자가 다르다: " + claims.getIssuer());
            }
            return new SocialIdentityVerifier.VerifiedIdentity(
                    claims.getSubject(), claims.getStringClaim("email"), claims.getStringClaim("nonce"));
        } catch (ParseException | BadJOSEException | JOSEException e) {
            throw new SocialIdentityVerifier.InvalidIdentity(e.getMessage(), e);
        }
    }
}
