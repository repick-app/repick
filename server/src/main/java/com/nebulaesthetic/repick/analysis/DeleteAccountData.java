package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.auth.AccountDeletion;
import com.nebulaesthetic.repick.storage.AccountDataDeletion;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Component;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Duration;
import java.util.List;

/**
 * `delete_account_data` 작업: 한 트랜잭션에서 작업을 끝내고(임대 확인) 계정을 deleted로 기록하며 자료를 지운다.
 * 원본 파일은 커밋 뒤에 지운다. 실패하면 아무것도 지우지 않고 잠시 뒤 다시 시도한다(계정은 deleting으로 막혀 있다).
 */
@Component
class DeleteAccountData {

    static final String KIND = "delete_account_data";
    static final String STAGE = "DELETE_ACCOUNT";
    private static final Duration RETRY_DELAY = Duration.ofMinutes(1);
    private static final Logger log = LoggerFactory.getLogger(DeleteAccountData.class);

    private final JobQueue queue;
    private final AccountDeletion accounts;
    private final AccountDataDeletion data;
    private final TransactionTemplate tx;
    private final Clock clock;

    DeleteAccountData(JobQueue queue, AccountDeletion accounts, AccountDataDeletion data, TransactionTemplate tx,
                      Clock clock) {
        this.queue = queue;
        this.accounts = accounts;
        this.data = data;
        this.tx = tx;
        this.clock = clock;
    }

    void run(JobQueue.Job job, String owner) {
        List<String> keys;
        try {
            keys = tx.execute(status -> {
                // 임대를 잃었으면 다른 작업 스레드가 이어받았다.
                if (!queue.finish(job, owner, "succeeded")) return List.<String>of();
                return accounts.finish(job.accountId()) ? data.deleteRows(job.accountId()) : List.<String>of();
            });
        } catch (RuntimeException e) {
            log.error("account data delete failed: accountId={}", job.accountId(), e);
            queue.retryLater(job, owner, clock.instant().plus(RETRY_DELAY), STAGE,
                    ClaudeGateway.ErrorClass.TRANSIENT.code, e.getMessage());
            return;
        }
        data.deleteOriginals(keys);
        log.info("account data deleted: accountId={} originals={}", job.accountId(), keys.size());
    }
}
