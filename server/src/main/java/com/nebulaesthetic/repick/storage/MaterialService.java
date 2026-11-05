package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.analysis.AnalysisReader;
import com.nebulaesthetic.repick.analysis.JobQueue;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.util.unit.DataSize;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Collection;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.regex.Pattern;
import java.util.Set;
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
    private final DataSize maxOriginalSize;
    private final JobQueue jobs;
    private final AnalysisReader analysis;

    MaterialService(JdbcClient db, TransactionTemplate tx, OriginalStore originals, Clock clock,
                    JobQueue jobs, AnalysisReader analysis,
                    @Value("${repick.storage.account-quota}") DataSize accountQuota,
                    @Value("${repick.storage.min-free-disk}") DataSize minFreeDisk,
                    @Value("${repick.storage.max-original-size}") DataSize maxOriginalSize) {
        this.db = db;
        this.tx = tx;
        this.originals = originals;
        this.clock = clock;
        this.accountQuota = accountQuota;
        this.minFreeDisk = minFreeDisk;
        this.maxOriginalSize = maxOriginalSize;
        this.jobs = jobs;
        this.analysis = analysis;
    }

    /** 업로드 입력. 종류에 따라 text, url(+memo), file(+촬영 정보) 중 하나를 쓴다. */
    public record NewMaterial(UUID id, String kind, String inputPath, Instant savedAt,
                              String text, String url, String memo, byte[] file, byte[] preview,
                              Instant capturedAt, Double captureLat, Double captureLng, Boolean locationEnabled,
                              String sharedUrl, String sharedText) {
    }

    /** `title`은 정리된 설명형 제목이다(정리 전에는 없다). processing: processing / problem / done / waiting_budget */
    public record Summary(UUID id, String kind, Instant savedAt, String preview, String title, boolean hasThumbnail,
                          String processing) {
    }

    public record Detail(UUID id, String kind, String inputPath, Instant savedAt, String text, String url,
                         String memo, String contentType, boolean hasThumbnail, Instant capturedAt,
                         boolean locationEnabled, String processing, Problem problem,
                         AnalysisReader.Organization organization, LinkContent link, String sharedUrl,
                         String sharedText) {
    }

    /** 확보한 외부 내용. 확보를 시도하기 전이면 자료 상세에 없다(null). error: timeout·access_denied·too_large·unsupported_format */
    public record LinkContent(String status, String error, String title) {
    }

    /** 정리 문제일 때 실패 단계와 오류 분류 */
    public record Problem(String stage, String errorClass) {
    }

    private record DetailRow(UUID id, String kind, String inputPath, Instant savedAt, String text, String url,
                             String memo, String contentType, boolean hasThumbnail, Instant capturedAt,
                             boolean locationEnabled, String linkFetchStatus, String linkFetchError, String linkTitle,
                             String sharedUrl, String sharedText) {
    }

    /** 원본·썸네일 내려받기 */
    public record Download(byte[] bytes, String contentType) {
    }

    private record Original(byte[] bytes, String contentType, byte[] thumbnail) {
    }

    private static final Map<String, Set<String>> INPUT_PATHS = Map.of(
            "text", Set.of("text_input", "share_in"),
            "link", Set.of("link_input", "share_in"),
            "image", Set.of("photo_import", "camera", "share_in"));

    /**
     * 앱이 만든 자료 ID로 멱등이다. 같은 계정이 다시 보내면 기존 자료로 성공하고,
     * 다른 계정의 같은 ID는 거절한다.
     */
    public void upload(CurrentAccount account, NewMaterial in) {
        var original = validate(in);
        // 재전송끼리 같은 파일을 덮거나 지우지 않도록 시도마다 다른 키를 쓴다.
        var attempt = account.id() + "/" + in.id() + "-" + UUID.randomUUID();
        var key = original.bytes() == null ? null : attempt;
        var thumbKey = original.thumbnail() == null ? null : attempt + ".thumb.jpg";
        var size = original.bytes() == null ? 0 : original.bytes().length;
        try {
            if (key != null) originals.write(key, original.bytes());
            if (thumbKey != null) originals.write(thumbKey, original.thumbnail());
            // 자료 기록과 원본 키 확정을 한 트랜잭션으로 커밋한다(분석 작업 등록도 여기에 붙는다).
            boolean created;
            try {
                created = Boolean.TRUE.equals(tx.execute(status -> {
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
                    if (used + size > accountQuota.toBytes()
                            || originals.usableBytes() - size < minFreeDisk.toBytes()) {
                        throw new ApiException(HttpStatus.INSUFFICIENT_STORAGE, "server_storage_full");
                    }
                    db.sql("""
                                    insert into materials (id, account_id, kind, input_path, original_key, content_type,
                                                           byte_size, thumbnail_key, text_body, url, memo, saved_at,
                                                           captured_at, capture_lat, capture_lng, location_enabled,
                                                           shared_url, shared_text, server_saved_at)
                                    values (:id, :account, :kind, :inputPath, :key, :contentType, :size, :thumbKey,
                                            :text, :url, :memo, :savedAt, :capturedAt, :lat, :lng, :locationEnabled,
                                            :sharedUrl, :sharedText, :now)
                                    """)
                            .param("id", in.id()).param("account", account.id()).param("kind", in.kind())
                            .param("inputPath", in.inputPath()).param("key", key)
                            .param("contentType", original.contentType()).param("size", key == null ? null : size)
                            .param("thumbKey", thumbKey).param("text", in.text()).param("url", in.url())
                            .param("memo", in.memo()).param("savedAt", Timestamp.from(in.savedAt()))
                            .param("capturedAt", in.capturedAt() == null ? null : Timestamp.from(in.capturedAt()))
                            .param("lat", in.captureLat()).param("lng", in.captureLng())
                            .param("locationEnabled", Boolean.TRUE.equals(in.locationEnabled()))
                            .param("sharedUrl", in.sharedUrl()).param("sharedText", in.sharedText())
                            .param("now", Timestamp.from(clock.instant()))
                            .update();
                    // 자료 기록과 같은 트랜잭션에서 정리 작업을 등록한다.
                    jobs.enqueueOrganize(account.id(), in.id());
                    return true;
                }));
            } catch (DuplicateKeyException e) {
                // 계정 잠금은 같은 계정끼리만 줄을 세운다. 다른 계정이 같은 새 ID를 동시에 올리면 여기서 만난다.
                var owner = db.sql("select account_id from materials where id = :id")
                        .param("id", in.id()).query(UUID.class).single();
                if (!owner.equals(account.id())) throw new ApiException(HttpStatus.CONFLICT, "material_id_taken");
                created = false;
            }
            if (!created) deleteKeys(key, thumbKey);
        } catch (RuntimeException e) {
            deleteKeys(key, thumbKey);
            throw e;
        }
    }

    private void deleteKeys(String... keys) {
        for (var key : keys) if (key != null) originals.delete(key);
    }

    private Original validate(NewMaterial in) {
        var invalid = new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        if (in.kind() == null || in.savedAt() == null
                || !INPUT_PATHS.getOrDefault(in.kind(), Set.of()).contains(in.inputPath())) {
            throw invalid;
        }
        var hasCaptureInfo = in.capturedAt() != null || in.captureLat() != null || in.captureLng() != null
                || in.locationEnabled() != null;
        // 촬영 시각·위치와 ‘함께 받은 링크’는 사진에만 있다.
        if (!"image".equals(in.kind()) && (hasCaptureInfo || in.sharedUrl() != null || in.sharedText() != null)) {
            throw invalid;
        }
        if (Boolean.TRUE.equals(in.locationEnabled()) && (in.captureLat() == null || in.captureLng() == null)) {
            throw invalid;
        }
        // 저장할 때 붙인 메모도 메모 수정과 같은 길이 상한이다.
        if (in.memo() != null && in.memo().strip().length() > MAX_MEMO) throw invalid;
        return switch (in.kind()) {
            case "text" -> {
                if (in.text() == null || in.text().isBlank()) throw invalid;
                yield new Original(in.text().getBytes(StandardCharsets.UTF_8), "text/plain; charset=utf-8", null);
            }
            case "link" -> {
                if (!isWebUrl(in.url())) throw invalid;
                yield new Original(null, null, null);
            }
            default -> {
                if (in.file() == null || in.file().length == 0) throw invalid;
                if (in.file().length > maxOriginalSize.toBytes()) {
                    throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, "material_too_large");
                }
                var type = Images.detectType(in.file())
                        .orElseThrow(() -> new ApiException(HttpStatus.UNSUPPORTED_MEDIA_TYPE, "material_unsupported_type"));
                // 서버가 못 읽는 형식(HEIC 등)이면 앱이 보낸 JPEG 미리보기로 썸네일을 만든다.
                var thumbnail = Images.thumbnail(in.file())
                        .or(() -> in.preview() != null && Images.detectType(in.preview()).isPresent()
                                ? Images.thumbnail(in.preview()) : Optional.empty());
                yield new Original(in.file(), type, thumbnail.orElse(null));
            }
        };
    }

    /** 앱의 `isWebUrl`과 같은 규칙이다. 둘이 다르면 앱이 저장한 링크를 서버가 계속 거절한다. */
    private static final Pattern WEB_URL = Pattern.compile("^https?://[^\\s/?#]+\\S*$", Pattern.CASE_INSENSITIVE);

    private static boolean isWebUrl(String url) {
        return url != null && WEB_URL.matcher(url.trim()).matches();
    }

    /** 앱이 저장 전에 같은 상한으로 거르도록 알려 준다. */
    public long maxOriginalBytes() {
        return maxOriginalSize.toBytes();
    }

    // shortcut: 페이지 없이 최근 200개만 준다. 보관함이 커지면 saved_at 커서로 나눈다.
    public List<Summary> list(CurrentAccount account) {
        return summaries(account, null);
    }

    /** 고른 자료(null이면 전체)의 카드 요약, 최근 저장순. 다시 찾기 결과가 보관함 목록과 같은 모양을 쓰게 한다. */
    public List<Summary> summaries(CurrentAccount account, Collection<UUID> ids) {
        if (ids != null && ids.isEmpty()) return List.of();
        // 전체 목록만 최근 200개로 자른다(위 shortcut). 고른 자료(검색 결과)는 모두 돌려준다.
        var limit = ids == null ? "limit 200" : "";
        var where = ids == null ? "" : "and m.id in (:ids)";
        var query = db.sql("""
                        select m.id, m.kind, m.saved_at, left(coalesce(m.text_body, m.url), :len) as preview,
                               t.value_text as title, m.thumbnail_key is not null as has_thumbnail,
                               p.processing_state as processing
                        from materials m
                        join material_processing p on p.material_id = m.id
                        left join info_values t on t.material_id = m.id and t.item_id is null
                             and t.field = 'descriptive_title' and t.state = 'current'
                        where m.account_id = :account %s
                        order by m.saved_at desc, m.id %s
                        """.formatted(where, limit))
                .param("len", PREVIEW_LENGTH).param("account", account.id());
        if (ids != null) query = query.param("ids", ids);
        return query.query(Summary.class).list();
    }

    public Detail get(CurrentAccount account, UUID id) {
        var row = db.sql("""
                        select id, kind, input_path, saved_at, text_body as text, url, memo, content_type,
                               thumbnail_key is not null as has_thumbnail, captured_at, location_enabled,
                               link_fetch_status, link_fetch_error, link_title, shared_url, shared_text
                        from materials where account_id = :account and id = :id
                        """)
                .param("account", account.id()).param("id", id)
                .query(DetailRow.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
        var processing = analysis.processing(id);
        var problem = processing.state().equals("problem")
                ? new Problem(processing.errorStage(), processing.errorClass()) : null;
        return new Detail(row.id(), row.kind(), row.inputPath(), row.savedAt(), row.text(), row.url(), row.memo(),
                row.contentType(), row.hasThumbnail(), row.capturedAt(), row.locationEnabled(), processing.state(),
                problem, analysis.organization(account.id(), id),
                row.linkFetchStatus() == null ? null
                        : new LinkContent(row.linkFetchStatus(), row.linkFetchError(), row.linkTitle()),
                row.sharedUrl(), row.sharedText());
    }

    /** ‘다시 시도’: 정리 작업을 새로 등록한다. 이전 적용 결과는 새 결과가 적용될 때까지 그대로 보인다. */
    public void reorganize(CurrentAccount account, UUID id) {
        enqueue(account, id, false);
    }

    /** ‘재분석’: 사용자가 요청한 재분석 작업을 등록한다. 사용자가 고친 값은 덮지 않고 변경 제안으로 남는다. */
    public void reanalyze(CurrentAccount account, UUID id) {
        enqueue(account, id, true);
    }

    private void enqueue(CurrentAccount account, UUID id, boolean reanalyze) {
        tx.executeWithoutResult(status -> {
            // 자료 행을 잠가 동시에 누른 ‘다시 시도’가 작업을 두 번 등록하지 않게 한다.
            var found = db.sql("select id from materials where account_id = :account and id = :id for update")
                    .param("account", account.id()).param("id", id).query(UUID.class).optional();
            if (found.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
            if (analysis.processing(id).state().equals("processing")) {
                throw new ApiException(HttpStatus.CONFLICT, "material_processing");
            }
            // 페이지를 못 읽었던 링크는 다시 시도할 때 한 번 더 확보한다(일시적인 장애였을 수 있다).
            db.sql("""
                            update materials set link_fetch_status = null, link_fetch_error = null
                            where id = :id and link_fetch_status = 'failed'
                            """)
                    .param("id", id).update();
            if (reanalyze) jobs.enqueueReanalyze(account.id(), id);
            else jobs.enqueueOrganize(account.id(), id);
        });
    }

    static final int MAX_MEMO = 2000;

    /**
     * 자료 메모(자료 자체에 붙인다. 대상 메모와 다르다). 정리 중·정리 대기에도 고칠 수 있고, 비우면 지운다.
     * 메모는 다시 찾기에 쓰이고 링크 자료는 다음 정리 입력에도 들어간다.
     */
    public Detail saveMemo(CurrentAccount account, UUID id, String memo) {
        var value = memo == null || memo.isBlank() ? null : memo.strip();
        if (value != null && value.length() > MAX_MEMO) throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        var updated = db.sql("update materials set memo = :memo where account_id = :account and id = :id")
                .param("memo", value).param("account", account.id()).param("id", id).update();
        if (updated == 0) throw new ApiException(HttpStatus.NOT_FOUND, "material_not_found");
        return get(account, id);
    }

    /** 원본 파일. 계정 범위 밖이거나 파일이 없는 자료(링크)는 404다. */
    public Download original(CurrentAccount account, UUID id) {
        return download(db.sql("""
                select original_key as key, content_type from materials where account_id = :account and id = :id
                """).param("account", account.id()).param("id", id).query(Keyed.class).optional());
    }

    public Download thumbnail(CurrentAccount account, UUID id) {
        return download(db.sql("""
                select thumbnail_key as key, 'image/jpeg' as content_type from materials
                where account_id = :account and id = :id
                """).param("account", account.id()).param("id", id).query(Keyed.class).optional());
    }

    private record Keyed(String key, String contentType) {
    }

    private Download download(Optional<Keyed> row) {
        var found = row.filter(r -> r.key() != null)
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
        return new Download(originals.read(found.key()), found.contentType());
    }
}
