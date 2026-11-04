package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.time.Clock;
import java.time.Instant;
import java.util.UUID;

import static com.nebulaesthetic.repick.auth.EmailLoginService.ts;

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
        if (row == null || row.revokedAt() != null || !row.lastUsedAt().plus(props.sessionTtl()).isAfter(now)) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "session_invalid");
        }
        if (!row.status().equals("active")) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "account_deleted");
        }
        db.sql("update sessions set last_used_at = :now where id = :id")
                .param("now", ts(now)).param("id", row.id()).update();
        return new CurrentAccount(row.accountId());
    }

    String emailOf(CurrentAccount account) {
        return db.sql("select subject from accounts where id = :id and provider = 'email'")
                .param("id", account.id()).query(String.class).single();
    }
}
