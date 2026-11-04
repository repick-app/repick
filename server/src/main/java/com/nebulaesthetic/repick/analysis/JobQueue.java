package com.nebulaesthetic.repick.analysis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Optional;
import java.util.UUID;

/** `jobs` 테이블 작업 큐. 상태 변경은 모두 ‘아직 running이고 임대 소유자가 나’일 때만 한다. */
@Component
public class JobQueue {

    private static final Logger log = LoggerFactory.getLogger(JobQueue.class);

    private final JdbcClient db;
    private final Clock clock;
    private final AnalysisProperties props;

    JobQueue(JdbcClient db, Clock clock, AnalysisProperties props) {
        this.db = db;
        this.clock = clock;
        this.props = props;
    }

    record Job(long id, UUID accountId, String kind, UUID materialId, int attempts) {
    }

    /** 자료 정리 작업을 등록한다. 호출한 쪽의 트랜잭션(업로드)에 함께 묶인다. */
    public void enqueueOrganize(UUID accountId, UUID materialId) {
        var now = Timestamp.from(clock.instant());
        var jobId = db.sql("""
                        insert into jobs (account_id, kind, material_id, run_after, created_at)
                        values (:account, 'organize_material', :material, :now, :now)
                        returning id
                        """)
                .param("account", accountId).param("material", materialId).param("now", now)
                .query(Long.class).single();
        // 요청 로그(requestId)와 작업 로그(jobId)를 이어 준다.
        log.info("organize job queued: jobId={} materialId={}", jobId, materialId);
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
                        returning id, account_id, kind, material_id, attempts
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

    boolean finish(Job job, String owner, String status) {
        return db.sql("""
                        update jobs set status = :status, finished_at = :now, lease_owner = null, lease_expires_at = null
                        where id = :id and status = 'running' and lease_owner = :owner
                        """)
                .param("status", status).param("now", Timestamp.from(clock.instant()))
                .param("id", job.id()).param("owner", owner).update() == 1;
    }
}
