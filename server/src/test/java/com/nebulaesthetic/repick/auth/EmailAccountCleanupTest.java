package com.nebulaesthetic.repick.auth;

import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.jdbc.datasource.DriverManagerDataSource;
import org.testcontainers.postgresql.PostgreSQLContainer;

import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * 이메일 인증 코드 로그인 제거(#71): 남아 있던 이메일 계정(개발용 자료)은 마이그레이션이 계정 삭제를 시작한 상태로 바꾼다.
 * 계정 삭제 시작(AccountDeletion.start)과 같은 결과다: 접근 차단, 세션 폐기, 활성 공유 종료, 대기 작업 취소, 자료 삭제 작업 등록.
 * 자료·원본 파일은 서버가 뜨면 자료 삭제 작업이 지운다(AccountDeletionTest가 그 작업을 본다).
 * S1Test를 쓰지 않는다: 이메일 로그인이 있던 스키마(V22)에 자료를 넣고 V23을 적용해야 해서 Flyway를 직접 돌리는 DB가 따로 필요하다.
 */
class EmailAccountCleanupTest {

    static final PostgreSQLContainer postgres = new PostgreSQLContainer("postgres:18");
    static DriverManagerDataSource dataSource;
    static JdbcClient db;

    static final UUID EMAIL_ACCOUNT = UUID.randomUUID();
    static final UUID GOOGLE_ACCOUNT = UUID.randomUUID();

    @BeforeAll
    static void migrateWithEmailAccount() {
        postgres.start();
        dataSource = new DriverManagerDataSource(postgres.getJdbcUrl(), postgres.getUsername(), postgres.getPassword());
        db = JdbcClient.create(dataSource);
        flyway("22").migrate();

        for (var account : List.of(EMAIL_ACCOUNT, GOOGLE_ACCOUNT)) {
            var provider = account.equals(EMAIL_ACCOUNT) ? "email" : "google";
            db.sql("""
                            insert into accounts (id, provider, subject, email, status, created_at)
                            values (:id, :provider, :subject, 'a@example.com', 'active', now())
                            """)
                    .param("id", account).param("provider", provider).param("subject", provider + "-" + account).update();
            db.sql("""
                            insert into sessions (id, account_id, token_hash, device_install_id, login_method, created_at, last_used_at)
                            values (gen_random_uuid(), :id, :hash, 'device-1', :provider, now(), now())
                            """)
                    .param("id", account).param("hash", "hash-" + account).param("provider", provider).update();
            db.sql("""
                            insert into jobs (account_id, kind, material_id, run_after, created_at)
                            values (:id, 'organize_material', gen_random_uuid(), now(), now())
                            """)
                    .param("id", account).update();
            var target = UUID.randomUUID();
            db.sql("insert into targets (id, account_id, target_type, created_at) values (:t, :id, 'place', now())")
                    .param("t", target).param("id", account).update();
            db.sql("""
                            insert into share_pages (id, account_id, target_id, token, status, content, content_version,
                                                     created_at, updated_at)
                            values (gen_random_uuid(), :id, :t, :token, 'active', '{}', 1, now(), now())
                            """)
                    .param("id", account).param("t", target).param("token", "token-" + account).update();
        }
        db.sql("""
                        insert into email_login_codes (email, code_hash, created_at, expires_at, attempts)
                        values ('a@example.com', 'hash', now(), now(), 0)
                        """).update();

        flyway(null).migrate();
    }

    @AfterAll
    static void stop() {
        postgres.stop();
    }

    static Flyway flyway(String target) {
        var config = Flyway.configure().dataSource(dataSource);
        if (target != null) config.target(target);
        return config.load();
    }

    String status(UUID account) {
        return db.sql("select status from accounts where id = :id").param("id", account).query(String.class).single();
    }

    @Test
    void emailAccountIsBlockedAndItsSessionsRevoked() {
        assertThat(status(EMAIL_ACCOUNT)).isEqualTo("deleting");
        assertThat(db.sql("select count(*) from sessions where account_id = :id and revoked_at is null")
                .param("id", EMAIL_ACCOUNT).query(Integer.class).single()).isZero();
    }

    @Test
    void emailAccountSharesEndAndItsDataIsQueuedForDeletion() {
        assertThat(db.sql("select end_reason from share_pages where account_id = :id")
                .param("id", EMAIL_ACCOUNT).query(String.class).list()).containsExactly("account_deleted");
        assertThat(db.sql("select kind || ':' || status from jobs where account_id = :id order by id")
                .param("id", EMAIL_ACCOUNT).query(String.class).list())
                .containsExactly("organize_material:cancelled", "delete_account_data:queued");
    }

    @Test
    void socialAccountsAreUntouched() {
        assertThat(status(GOOGLE_ACCOUNT)).isEqualTo("active");
        assertThat(db.sql("select count(*) from sessions where account_id = :id and revoked_at is null")
                .param("id", GOOGLE_ACCOUNT).query(Integer.class).single()).isOne();
        assertThat(db.sql("select status from share_pages where account_id = :id")
                .param("id", GOOGLE_ACCOUNT).query(String.class).list()).containsExactly("active");
        assertThat(db.sql("select kind || ':' || status from jobs where account_id = :id")
                .param("id", GOOGLE_ACCOUNT).query(String.class).list()).containsExactly("organize_material:queued");
    }

    @Test
    void emailLoginCodesAreGone() {
        assertThat(db.sql("select to_regclass('email_login_codes') is null").query(Boolean.class).single()).isTrue();
    }
}
