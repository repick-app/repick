package com.nebulaesthetic.repick.auth;

import com.nebulaesthetic.repick.ApiException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.security.MessageDigest;
import java.time.Duration;
import java.time.Clock;
import java.time.Instant;
import java.util.Locale;
import java.util.UUID;
import java.util.regex.Pattern;

@Service
public class EmailLoginService {

    private static final Pattern EMAIL = Pattern.compile("^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$");

    private final JdbcClient db;
    private final AuthMailSender mail;
    private final Clock clock;
    private final AuthProperties props;

    EmailLoginService(JdbcClient db, AuthMailSender mail, Clock clock, AuthProperties props) {
        this.db = db;
        this.mail = mail;
        this.clock = clock;
        this.props = props;
    }

    public record NewSession(String token, UUID accountId) {
    }

    @Transactional
    public void requestCode(String rawEmail) {
        var email = normalize(rawEmail);
        var now = clock.instant();
        var lastSentAt = db.sql("select created_at from email_login_codes where email = :email for update")
                .param("email", email).query(Instant.class).optional();
        if (lastSentAt.isPresent()) {
            var retryAt = lastSentAt.get().plus(props.codeResendInterval());
            if (retryAt.isAfter(now)) {
                var seconds = Duration.between(now, retryAt).toSeconds() + 1;
                throw new ApiException(HttpStatus.TOO_MANY_REQUESTS, "resend_too_soon", seconds);
            }
        }
        var code = Tokens.newCode();
        // 새 코드는 이전 코드를 대신한다.
        db.sql("""
                insert into email_login_codes (email, code_hash, created_at, expires_at, attempts, consumed_at)
                values (:email, :hash, :now, :expires, 0, null)
                on conflict (email) do update set code_hash = excluded.code_hash, created_at = excluded.created_at,
                    expires_at = excluded.expires_at, attempts = 0, consumed_at = null
                """)
                .param("email", email).param("hash", codeHash(email, code))
                .param("now", ts(now)).param("expires", ts(now.plus(props.codeTtl())))
                .update();
        mail.send(email, code);
    }

    private record CodeRow(String codeHash, Instant expiresAt, int attempts, Instant consumedAt) {
    }

    // 틀린 시도 횟수는 거절 응답과 함께 커밋해야 한다.
    @Transactional(noRollbackFor = ApiException.class)
    public NewSession verify(String rawEmail, String code, String deviceInstallId) {
        var email = normalize(rawEmail);
        if (deviceInstallId == null || deviceInstallId.isBlank()) {
            throw new ResponseStatusException(HttpStatus.BAD_REQUEST, "deviceInstallId is required");
        }
        var now = clock.instant();
        var row = db.sql("""
                        select code_hash, expires_at, attempts, consumed_at
                        from email_login_codes where email = :email for update
                        """)
                .param("email", email).query(CodeRow.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.BAD_REQUEST, "code_invalid"));
        if (row.consumedAt() != null) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "code_used");
        }
        if (!row.expiresAt().isAfter(now)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "code_expired");
        }
        if (row.attempts() >= props.codeMaxAttempts()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "code_attempts_exceeded");
        }
        if (code == null || !MessageDigest.isEqual(codeHash(email, code).getBytes(), row.codeHash().getBytes())) {
            db.sql("update email_login_codes set attempts = attempts + 1 where email = :email")
                    .param("email", email).update();
            throw new ApiException(HttpStatus.BAD_REQUEST, "code_invalid");
        }
        db.sql("update email_login_codes set consumed_at = :now where email = :email")
                .param("now", ts(now)).param("email", email).update();
        var accountId = db.sql("""
                insert into accounts (id, provider, subject, status, created_at)
                values (:id, 'email', :email, 'active', :now)
                on conflict (provider, subject) do update set provider = excluded.provider
                returning id
                """)
                .param("id", UUID.randomUUID()).param("email", email).param("now", ts(now))
                .query(UUID.class).single();
        var token = Tokens.newToken();
        db.sql("""
                insert into sessions (id, account_id, token_hash, device_install_id, login_method, created_at, last_used_at)
                values (:id, :account, :hash, :device, 'email', :now, :now)
                """)
                .param("id", UUID.randomUUID()).param("account", accountId).param("hash", Tokens.sha256(token))
                .param("device", deviceInstallId).param("now", ts(now))
                .update();
        return new NewSession(token, accountId);
    }

    // 6자리 코드는 일반 해시로는 바로 되돌릴 수 있어 서버 비밀키로 HMAC한다.
    private String codeHash(String email, String code) {
        return Tokens.hmacSha256(props.codeHashSecret(), email + ":" + code);
    }

    private static String normalize(String email) {
        var normalized = email == null ? "" : email.trim().toLowerCase(Locale.ROOT);
        if (!EMAIL.matcher(normalized).matches()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "email_invalid");
        }
        return normalized;
    }

    static java.sql.Timestamp ts(Instant instant) {
        return java.sql.Timestamp.from(instant);
    }
}
