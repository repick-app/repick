package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.AccountDeletion;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.Optional;
import java.util.UUID;

/**
 * `jobs` 테이블 작업 큐. 실행 중 상태 변경은 모두 ‘아직 running이고 임대 소유자가 나’일 때만 한다.
 * 예외로 AI 예산 재개({@link #resumeWaitingBudget()})는 임대가 없는 waiting_budget 작업만 바꾼다.
 *
 * <p>잠금 순서: 계정 행 → 작업(ID 순) → 자료. 계정 삭제 시작·결과 적용·자료 삭제·작업 등록이 모두 이 순서를 따른다.
 */
@Component
public class JobQueue {

    private static final Logger log = LoggerFactory.getLogger(JobQueue.class);
    /** AI 예산 대기·재개를 한 줄로 세우는 advisory lock 키 */
    private static final long BUDGET_LOCK = 52_0001L;

    private final JdbcClient db;
    private final Clock clock;
    private final AnalysisProperties props;

    JobQueue(JdbcClient db, Clock clock, AnalysisProperties props) {
        this.db = db;
        this.clock = clock;
        this.props = props;
    }

    /** itemId: enrich_item 작업이 다시 알아볼 항목(다른 작업은 null) */
    record Job(long id, UUID accountId, String kind, UUID materialId, UUID itemId, int attempts) {
    }

    /** 자료 정리 작업을 등록한다. 호출한 쪽의 트랜잭션(업로드)에 함께 묶인다. */
    public void enqueueOrganize(UUID accountId, UUID materialId) {
        enqueue(accountId, materialId, "organize_material");
    }

    /**
     * 사용자가 요청한 재분석. 정리 작업과 같은 단계로 돌고, 사용자 결정이 있는 칸은 변경 제안으로만 바뀐다.
     */
    public void enqueueReanalyze(UUID accountId, UUID materialId) {
        enqueue(accountId, materialId, "reanalyze_material");
    }

    /**
     * 단서 보완: 자료의 한 항목만 다시 알아본다(사용자 단서·보완 사진이 입력에 들어간다).
     * 자료 처리 상태에 그대로 보이고, 실패하면 ‘다시 시도’가 같은 항목을 다시 등록한다.
     */
    public void enqueueEnrich(UUID accountId, UUID materialId, UUID itemId) {
        enqueue(accountId, materialId, itemId, "enrich_item");
    }

    /**
     * 자료들의 대기·실행 중 작업을 취소한다. 호출한 쪽의 트랜잭션에 묶인다.
     * 자료보다 먼저 부른다(클래스 설명의 잠금 순서). 실행 중이던 작업은 임대를 잃어 늦게 온 결과를 적용하지 못한다.
     */
    public void cancelPending(UUID accountId, Collection<UUID> materialIds) {
        cancelStatement(accountId, "and material_id in (:ids)").param("ids", materialIds).update();
    }

    /** 계정의 모든 대기·실행 중 작업을 취소한다. */
    void cancelAllPending(UUID accountId) {
        cancelStatement(accountId, "").update();
    }

    private JdbcClient.StatementSpec cancelStatement(UUID accountId, String materialFilter) {
        return db.sql("""
                        update jobs set status = 'cancelled', finished_at = :now, lease_owner = null,
                                        lease_expires_at = null
                        where id in (select id from jobs
                                     where account_id = :account %s
                                       and status in ('queued', 'retry_wait', 'running', 'waiting_budget')
                                     order by id for update)
                        """.formatted(materialFilter))
                .param("now", Timestamp.from(clock.instant())).param("account", accountId);
    }

    /** 계정 삭제 시작: 같은 트랜잭션에서 그 계정의 작업을 모두 취소하고 자료 삭제 작업을 등록한다. */
    @EventListener
    void onAccountDeleting(AccountDeletion.Started event) {
        cancelAllPending(event.accountId());
        enqueue(event.accountId(), null, DeleteAccountData.KIND);
    }

    /** 같은 작업을 새로 등록한다(위치가 꺼져 버린 결과를 ‘위치 없이 다시 확인’). */
    void requeue(Job job) {
        enqueue(job.accountId(), job.materialId(), job.itemId(), job.kind());
    }

    private void enqueue(UUID accountId, UUID materialId, String kind) {
        enqueue(accountId, materialId, null, kind);
    }

    private void enqueue(UUID accountId, UUID materialId, UUID itemId, String kind) {
        // 요청 확인을 통과한 뒤 계정 삭제가 시작됐으면 등록하지 않는다(업로드·재분석·단서 보완이 함께 되돌려진다).
        // 공유 잠금이라 삭제 시작(계정 행 갱신)과 줄을 선다: 먼저 커밋한 작업은 삭제 시작이 취소한다(클래스 설명의 잠금 순서).
        if (!kind.equals(DeleteAccountData.KIND) && !db.sql("select status = 'active' from accounts where id = :a for share")
                .param("a", accountId).query(Boolean.class).single()) {
            throw new ApiException(HttpStatus.UNAUTHORIZED, "account_deleted");
        }
        var now = Timestamp.from(clock.instant());
        var jobId = db.sql("""
                        insert into jobs (account_id, kind, material_id, item_id, run_after, created_at)
                        values (:account, :kind, :material, :item, :now, :now)
                        returning id
                        """)
                .param("account", accountId).param("kind", kind).param("material", materialId).param("item", itemId)
                .param("now", now)
                .query(Long.class).single();
        // 요청 로그(requestId)와 작업 로그(jobId)를 이어 준다.
        log.info("{} job queued: jobId={} materialId={} itemId={}", kind, jobId, materialId, itemId);
    }

    /** 실행할 수 있는 작업 하나를 가져간다. 임대가 만료된 running 작업도 다시 가져갈 수 있다. */
    Optional<Job> claim(String owner) {
        var now = clock.instant();
        return db.sql("""
                        update jobs set status = 'running', lease_owner = :owner, lease_expires_at = :expires,
                                        attempts = attempts + 1
                        where id = (select id from jobs
                                    where (status in ('queued', 'retry_wait') and run_after <= :now)
                                       or (status = 'running' and lease_expires_at <= :now)
                                    order by run_after, id
                                    limit 1
                                    for update skip locked)
                        returning id, account_id, kind, material_id, item_id, attempts
                        """)
                .param("owner", owner).param("now", Timestamp.from(now))
                .param("expires", Timestamp.from(now.plus(props.lease())))
                .query(Job.class).optional();
    }

    boolean retryLater(Job job, String owner, Instant runAfter, String stage, String errorClass, String message) {
        return db.sql("""
                        update jobs set status = 'retry_wait', run_after = :runAfter, lease_owner = null,
                                        lease_expires_at = null, error_stage = :stage, error_class = :class,
                                        error_message = :message
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("runAfter", Timestamp.from(runAfter)).param("stage", stage).param("class", errorClass)
                .param("message", message).param("id", job.id()).param("owner", owner).update() == 1;
    }

    /**
     * AI 예산이 다해 작업을 기다리게 한다. 실패가 아니므로 이번 시도는 시도 횟수에 세지 않는다
     * (그래서 모델을 부른 뒤 기다리면 재개 뒤 호출 기록에 같은 시도 번호가 다시 나올 수 있다).
     * 재개는 {@link #resumeWaitingBudget()}가 한다.
     */
    boolean waitBudget(Job job, String owner, String stage, String message) {
        return db.sql("""
                        update jobs set status = 'waiting_budget', attempts = attempts - 1, lease_owner = null,
                                        lease_expires_at = null, error_stage = :stage, error_class = 'budget_exhausted',
                                        error_message = :message
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("stage", stage).param("message", message).param("id", job.id()).param("owner", owner)
                .update() == 1;
    }

    /**
     * 가져간 작업을 모델을 부르기 전에 기다리게 해야 하면 기다리게 하고 true를 돌려준다.
     * 비용 상한에 닿았거나, 예산을 기다리는 작업이 하나라도 있으면 기다린다.
     * 재개와 같은 잠금을 잡아, 확인과 대기 사이에 재개가 끼어 이 작업만 홀로 남지 않게 한다.
     * (모델 호출 중 예산 소진으로 기다리는 경우는 잠금 없이 들어가, 재개와 겹치면 다음 확인까지 기다릴 수 있다.)
     */
    @Transactional
    public boolean holdForBudget(Job job, String owner, String stage, boolean capReached) {
        lockBudget();
        var paused = capReached || db.sql("select exists (select 1 from jobs where status = 'waiting_budget')")
                .query(Boolean.class).single();
        // 임대를 잃어 바꾸지 못했어도 멈춘 동안에는 모델을 부르지 않는다.
        if (paused) waitBudget(job, owner, stage, "waiting for AI budget");
        return paused;
    }

    private void lockBudget() {
        db.sql("select pg_advisory_xact_lock(:key)").param("key", BUDGET_LOCK).query().singleRow();
    }

    /**
     * 예산을 기다리던 작업을 등록 순서대로 다시 실행 대기로 돌린다(동시 실행은 작업 스레드 수가 정한다).
     * 그 사이 지워진 자료·활성이 아닌 계정의 작업은 취소한다. 다시 돌린 작업 수를 돌려준다.
     */
    @Transactional
    public int resumeWaitingBudget() {
        lockBudget();
        var now = Timestamp.from(clock.instant());
        db.sql("""
                        update jobs j set status = 'cancelled', finished_at = :now
                        where j.status = 'waiting_budget'
                          and (not exists (select 1 from materials m where m.id = j.material_id)
                               or not exists (select 1 from accounts a where a.id = j.account_id and a.status = 'active'))
                        """)
                .param("now", now).update();
        // 실행 순서(run_after, id)가 등록 순서를 따르도록 지난 run_after는 그대로 둔다.
        return db.sql("""
                        update jobs set status = 'queued', run_after = least(run_after, :now)
                        where status = 'waiting_budget'
                        """)
                .param("now", now).update();
    }

    boolean fail(Job job, String owner, String stage, String errorClass, String message) {
        return db.sql("""
                        update jobs set status = 'failed', finished_at = :now, lease_owner = null,
                                        lease_expires_at = null, error_stage = :stage, error_class = :class,
                                        error_message = :message
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("now", Timestamp.from(clock.instant())).param("stage", stage).param("class", errorClass)
                .param("message", message).param("id", job.id()).param("owner", owner).update() == 1;
    }

    /** 긴 단계(항목마다 모델을 부르는 연결 판단) 사이에 임대를 늘린다. 이미 잃었으면 false다. */
    boolean renewLease(Job job, String owner) {
        var now = clock.instant();
        return db.sql("""
                        update jobs set lease_expires_at = :expires
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("expires", Timestamp.from(now.plus(props.lease()))).param("id", job.id())
                .param("owner", owner).update() == 1;
    }

    /**
     * 결과를 쓴 트랜잭션 안에서 작업을 끝낸다. 호출한 쪽이 작업 행을 잠그고 임대를 확인한 뒤에 부른다.
     * 이전 시도의 오류 기록도 지운다.
     */
    void finishLocked(Job job, String status, Timestamp now) {
        db.sql("""
                        update jobs set status = :status, finished_at = :now, lease_owner = null, lease_expires_at = null,
                                        error_stage = null, error_class = null, error_message = null
                        where id = :id
                        """)
                .param("status", status).param("now", now).param("id", job.id()).update();
    }

    boolean finish(Job job, String owner, String status) {
        return db.sql("""
                        update jobs set status = :status, finished_at = :now, lease_owner = null, lease_expires_at = null
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("status", status).param("now", Timestamp.from(clock.instant()))
                .param("id", job.id()).param("owner", owner).update() == 1;
    }
}
