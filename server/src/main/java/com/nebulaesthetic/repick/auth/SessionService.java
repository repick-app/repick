package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

@Service
class SessionService {

    private final JdbcClient db;
    private final Clock clock;
    private final AuthProperties props;

    SessionService(JdbcClient db, Clock clock, AuthProperties props) {
        this.db = db;
        this.clock = clock;
        this.props = props;
    }

    private record Row(UUID id, UUID accountId, Instant lastUsedAt, Instant revokedAt, String status) {
    }

    /** Bearer 토큰을 계정으로 바꾸고 마지막 사용 시각을 연장한다. */
    CurrentAccount authenticate(String token) {
        var now = clock.instant();
        var row = token == null ? null : db.sql("""
                        select s.id, s.account_id, s.last_used_at, s.revoked_at, a.status
                        from sessions s join accounts a on a.id = s.account_id
                        where s.token_hash = :hash
                        """)
                .param("hash", Tokens.sha256(token))
                .query(Row.class).optional().orElse(null);
        if (row == null) throw new ApiException(HttpStatus.UNAUTHORIZED, "session_invalid");
        // 계정 삭제는 모든 세션을 폐기한다. 폐기된 세션이어도 다른 기기가 같은 정리를 하도록 삭제를 먼저 알린다.
        if (!row.status().equals("active")) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "account_deleted");
        }
        if (row.revokedAt() != null || !row.lastUsedAt().plus(props.sessionTtl()).isAfter(now)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "session_invalid");
        }
        db.sql("update sessions set last_used_at = :now where id = :id")
                .param("now", ts(now)).param("id", row.id()).update();
        return new CurrentAccount(row.accountId());
    }

    /** 로그아웃: 이 토큰의 세션만 폐기한다. 없거나 이미 폐기·만료된 토큰도 조용히 성공한다(다음 연결 때 다시 보내는 경우). */
    void revoke(String token) {
        if (token == null) return;
        db.sql("update sessions set revoked_at = :now where token_hash = :hash and revoked_at is null")
                .param("now", ts(clock.instant())).param("hash", Tokens.sha256(token)).update();
    }

    record Profile(String provider, String email) {
    }

    Profile profileOf(CurrentAccount account) {
        return db.sql("select provider, email from accounts where id = :id")
                .param("id", account.id()).query(Profile.class).single();
    }

    /**
     * (공급자, 주체 ID)의 계정을 찾거나 만들고 이 기기의 세션을 연다. 이메일은 표시용으로 최신 값을 남긴다.
     * 같은 이메일이어도 공급자가 다르면 다른 계정이다. 삭제 중·삭제된 계정은 찾지 않는다(같은 신원이면 새 빈 계정).
     */
    @Transactional
    NewSession open(String provider, String subject, String email, String deviceInstallId) {
        if (deviceInstallId == null || deviceInstallId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "deviceInstallId is required");
        }
        var now = clock.instant();
        var accountId = db.sql("""
                        insert into accounts (id, provider, subject, email, status, created_at)
                        values (:id, :provider, :subject, :email, 'active', :now)
                        on conflict (provider, subject) where status = 'active' do update set email = coalesce(excluded.email, accounts.email)
                        returning id
                        """)
                .param("id", UUID.randomUUID()).param("provider", provider).param("subject", subject)
                .param("email", email).param("now", ts(now))
                .query(UUID.class).single();
        var token = Tokens.newToken();
        db.sql("""
                        insert into sessions (id, account_id, token_hash, device_install_id, login_method, created_at, last_used_at)
                        values (:id, :account, :hash, :device, :method, :now, :now)
                        """)
                .param("id", UUID.randomUUID()).param("account", accountId).param("hash", Tokens.sha256(token))
                .param("device", deviceInstallId).param("method", provider).param("now", ts(now))
                .update();
        return new NewSession(token, accountId);
    }

    static java.sql.Timestamp ts(Instant instant) {
        return java.sql.Timestamp.from(instant);
    }
}
