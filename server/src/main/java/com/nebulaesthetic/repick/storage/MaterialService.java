package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.util.unit.DataSize;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.List;
import java.util.UUID;

@Service
public class MaterialService {

    private static final int PREVIEW_LENGTH = 200;

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final OriginalStore originals;
    private final Clock clock;
    private final DataSize accountQuota;
    private final DataSize minFreeDisk;

    MaterialService(JdbcClient db, TransactionTemplate tx, OriginalStore originals, Clock clock,
                    @Value("${repick.storage.account-quota}") DataSize accountQuota,
                    @Value("${repick.storage.min-free-disk}") DataSize minFreeDisk) {
        this.db = db;
        this.tx = tx;
        this.originals = originals;
        this.clock = clock;
        this.accountQuota = accountQuota;
        this.minFreeDisk = minFreeDisk;
    }

    public record NewText(UUID id, String kind, String inputPath, Instant savedAt, String text) {
    }

    /** 분석 전이라 처리 상태는 아직 ‘정리 중’ 하나다. */
    public record Summary(UUID id, String kind, Instant savedAt, String preview, String processing) {
    }

    public record Detail(UUID id, String kind, String inputPath, Instant savedAt, String text, String processing) {
    }

    /**
     * 앱이 만든 자료 ID로 멱등이다. 같은 계정이 다시 보내면 기존 자료로 성공하고,
     * 다른 계정의 같은 ID는 거절한다.
     */
    public void uploadText(CurrentAccount account, NewText in) {
        // 사진·링크 입력은 #47에서 받는다.
        if (!"text".equals(in.kind()) || in.savedAt() == null || !"text_input".equals(in.inputPath())
                || in.text() == null || in.text().isBlank()) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        }
        var bytes = in.text().getBytes(StandardCharsets.UTF_8);
        // 재전송끼리 같은 파일을 덮거나 지우지 않도록 시도마다 다른 키를 쓴다.
        var key = account.id() + "/" + in.id() + "-" + UUID.randomUUID();
        originals.write(key, bytes);
        try {
            // 자료 기록과 원본 키 확정을 한 트랜잭션으로 커밋한다(분석 작업 등록도 여기에 붙는다).
            var created = Boolean.TRUE.equals(tx.execute(status -> {
                // 같은 계정의 동시 업로드가 함께 상한을 넘지 않게 계정 행을 잠근다.
                db.sql("select id from accounts where id = :account for update")
                        .param("account", account.id()).query(UUID.class).single();
                var owner = db.sql("select account_id from materials where id = :id")
                        .param("id", in.id()).query(UUID.class).optional();
                if (owner.isPresent()) {
                    if (!owner.get().equals(account.id())) {
                        throw new ApiException(HttpStatus.CONFLICT, "material_id_taken");
                    }
                    return false; // 같은 계정의 재전송: 이미 보관된 자료다.
                }
                var used = db.sql("select coalesce(sum(byte_size), 0) from materials where account_id = :account")
                        .param("account", account.id()).query(Long.class).single();
                if (used + bytes.length > accountQuota.toBytes()
                        || originals.usableBytes() - bytes.length < minFreeDisk.toBytes()) {
                    throw new ApiException(HttpStatus.INSUFFICIENT_STORAGE, "server_storage_full");
                }
                db.sql("""
                                insert into materials (id, account_id, kind, input_path, original_key, content_type,
                                                       byte_size, text_body, saved_at, server_saved_at)
                                values (:id, :account, 'text', :inputPath, :key, 'text/plain; charset=utf-8',
                                        :size, :text, :savedAt, :now)
                                """)
                        .param("id", in.id()).param("account", account.id()).param("inputPath", in.inputPath())
                        .param("key", key).param("size", bytes.length).param("text", in.text())
                        .param("savedAt", Timestamp.from(in.savedAt())).param("now", Timestamp.from(clock.instant()))
                        .update();
                return true;
            }));
            if (!created) {
                originals.delete(key);
            }
        } catch (RuntimeException e) {
            originals.delete(key);
            throw e;
        }
    }

    // shortcut: 페이지 없이 최근 200개만 준다. 보관함이 커지면 saved_at 커서로 나눈다.
    public List<Summary> list(CurrentAccount account) {
        return db.sql("""
                        select id, kind, saved_at, left(text_body, :len) as preview, 'organizing' as processing
                        from materials where account_id = :account
                        order by saved_at desc, id limit 200
                        """)
                .param("len", PREVIEW_LENGTH).param("account", account.id())
                .query(Summary.class).list();
    }

    public Detail get(CurrentAccount account, UUID id) {
        return db.sql("""
                        select id, kind, input_path, saved_at, text_body as text, 'organizing' as processing
                        from materials where account_id = :account and id = :id
                        """)
                .param("account", account.id()).param("id", id)
                .query(Detail.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
    }
}
