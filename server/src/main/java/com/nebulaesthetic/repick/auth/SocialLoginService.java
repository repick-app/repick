package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.ApiException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;

import static com.nebulaesthetic.repick.auth.SessionService.ts;

/**
 * 소셜 로그인: 서버가 준 일회용 nonce를 담은 공급자 ID 토큰을 검증하고 (공급자, 주체 ID)의 세션을 연다.
 * nonce는 토큰을 이 로그인 요청에 묶어, 새어 나간 토큰을 다시 보내는 것을 막는다.
 */
@Service
class SocialLoginService {

    private static final Logger log = LoggerFactory.getLogger(SocialLoginService.class);

    private final JdbcClient db;
    private final Clock clock;
    private final AuthProperties props;
    private final SocialIdentityVerifier identities;
    private final SessionService sessions;
    private final TransactionTemplate tx;

    SocialLoginService(JdbcClient db, Clock clock, AuthProperties props, SocialIdentityVerifier identities,
                       SessionService sessions, TransactionTemplate tx) {
        this.db = db;
        this.clock = clock;
        this.props = props;
        this.identities = identities;
        this.sessions = sessions;
        this.tx = tx;
    }

    // shortcut: 로그인 전 요청이라 누구나 부를 수 있다. 행은 유효 시간(login-nonce-ttl) 안에서만 쌓이고 다음 발급 때 지운다.
    // 요청 빈도 제한은 서버 전체에 아직 없어 함께 두지 않았다(배포 전 앞단에서 제한).
    String issueNonce() {
        var now = clock.instant();
        var nonce = Tokens.newToken();
        db.sql("delete from login_nonces where expires_at <= :now").param("now", ts(now)).update();
        db.sql("insert into login_nonces (nonce_hash, expires_at) values (:hash, :expires)")
                .param("hash", Tokens.sha256(nonce)).param("expires", ts(now.plus(props.loginNonceTtl())))
                .update();
        return nonce;
    }

    NewSession login(SocialProvider provider, String idToken, String nonce, String deviceInstallId) {
        // 공급자 키를 받아 올 수 있어 검증은 트랜잭션 밖에서 한다.
        SocialIdentityVerifier.VerifiedIdentity identity;
        try {
            identity = identities.verify(provider, idToken);
        } catch (SocialIdentityVerifier.InvalidIdentity e) {
            throw rejected(provider, e.getMessage());
        }
        if (nonce == null || !nonce.equals(identity.nonce())) {
            throw rejected(provider, "nonce가 요청과 다르다");
        }
        return tx.execute(status -> {
            var consumed = db.sql("delete from login_nonces where nonce_hash = :hash and expires_at > :now")
                    .param("hash", Tokens.sha256(nonce)).param("now", ts(clock.instant())).update();
            if (consumed == 0) {
                throw rejected(provider, "서버가 주지 않았거나 이미 썼거나 지난 nonce");
            }
            return sessions.open(provider.id, identity.subject(), identity.email(), deviceInstallId);
        });
    }

    private static ApiException rejected(SocialProvider provider, String reason) {
        log.info("{} ID 토큰 거절: {}", provider.id, reason);
        return new ApiException(HttpStatus.UNAUTHORIZED, "identity_invalid");
    }
}
