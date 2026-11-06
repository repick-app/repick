package com.nebulaesthetic.repick.auth;

import org.springframework.context.ApplicationEventPublisher;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

import java.time.Clock;
import java.util.UUID;

import static com.nebulaesthetic.repick.auth.SessionService.ts;

/**
 * 계정 삭제. 두 단계다.
 * <ol>
 *     <li>{@link #start}: 한 트랜잭션에서 계정을 deleting으로 바꿔 접근을 막고 모든 세션을 폐기한다. 같은 트랜잭션에서
 *     {@link Started} 이벤트로 공유가 활성 공유를 끝내고, 작업 큐가 대기 작업을 취소한 뒤 자료 삭제 작업을 등록한다.</li>
 *     <li>자료 삭제 작업(delete_account_data)이 자료를 지우는 트랜잭션에서 {@link #finish}로 deleted를 기록한다.</li>
 * </ol>
 * 삭제 중·삭제된 계정의 세션은 account_deleted로 거절되고, 같은 신원의 로그인은 새 계정을 만든다(SessionService).
 */
@Service
public class AccountDeletion {

    private final JdbcClient db;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    AccountDeletion(JdbcClient db, Clock clock, ApplicationEventPublisher events) {
        this.db = db;
        this.clock = clock;
        this.events = events;
    }

    /** 삭제가 시작됐다. 받는 쪽은 같은 트랜잭션에서 처리하고, 예외를 던지면 삭제가 시작되지 않는다. */
    public record Started(UUID accountId) {
    }

    @Transactional
    public void start(CurrentAccount account) {
        var now = ts(clock.instant());
        var blocked = db.sql("""
                        update accounts set status = 'deleting', blocked_at = :now
                        where id = :id and status = 'active'
                        """)
                .param("now", now).param("id", account.id()).update();
        // 같은 계정의 다른 요청이 먼저 시작했다.
        if (blocked == 0) return;
        db.sql("update sessions set revoked_at = :now where account_id = :id and revoked_at is null")
                .param("now", now).param("id", account.id()).update();
        events.publishEvent(new Started(account.id()));
    }

    /**
     * 자료 삭제 작업의 트랜잭션 안에서 자료를 지우기 전에 부른다. 계정 행을 잠가 진행 중인 업로드(자료 행이 계정을 참조)가
     * 끝나기를 기다린다. 삭제 중인 계정이 아니면 false다.
     */
    @Transactional(propagation = Propagation.MANDATORY)
    public boolean finish(UUID accountId) {
        var deleting = db.sql("select status = 'deleting' from accounts where id = :id for update")
                .param("id", accountId).query(Boolean.class).optional().orElse(false);
        if (!deleting) return false;
        // 표시용 이메일도 지운다. (공급자, 주체 ID)는 남아도 새 로그인과 이어지지 않는다.
        db.sql("update accounts set status = 'deleted', deleted_at = :now, email = null where id = :id")
                .param("now", ts(clock.instant())).param("id", accountId).update();
        return true;
    }
}
