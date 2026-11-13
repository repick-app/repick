package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.analysis.AnalysisReader;
import com.nebulaesthetic.repick.analysis.JobQueue;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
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
    private final Evaluation evaluation;

    MaterialService(JdbcClient db, TransactionTemplate tx, OriginalStore originals, Clock clock,
                    JobQueue jobs, AnalysisReader analysis, Evaluation evaluation,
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
        this.evaluation = evaluation;
    }

    /** 업로드 입력. 종류에 따라 text, url(+memo), file(+촬영 정보) 중 하나를 쓴다. */
    public record NewMaterial(UUID id, String kind, String inputPath, Instant savedAt,
                              String text, String url, String memo, byte[] file, byte[] preview,
                              Instant capturedAt, Double captureLat, Double captureLng, Boolean locationEnabled,
                              String sharedUrl, String sharedText, UUID supplementForItemId) {
    }

    /** `title`은 정리된 설명형 제목이다(정리 전에는 없다). processing: processing / problem / done / waiting_budget */
    // [로컬 시연 전용 — 커밋 금지] targets·targetType·targetKind: 보관함 줄에 대상 이름·종류를 보인다.
    public record Summary(UUID id, String kind, Instant savedAt, String preview, String title, boolean hasThumbnail,
                          String processing, String targets, String targetType, String targetKind,
                          String region, String topic, UUID targetId) {
    }

    /**
     * hasLocation: 촬영 위치가 있어 위치 사용을 켤 수 있다. enrichItemId: 가장 최근 작업이 단서 보완이면 그 항목
     * (processing·problem·done이 그 항목의 보완 상태다). supplementFor: 보완 사진이면 원래 자료·항목.
     * supplements: 이 자료의 항목을 보완한 사진.
     */
    public record Detail(UUID id, String kind, String inputPath, Instant savedAt, String text, String url,
                         String memo, String contentType, boolean hasThumbnail, Instant capturedAt,
                         boolean locationEnabled, boolean hasLocation, String processing, Problem problem,
                         UUID enrichItemId, AnalysisReader.Organization organization, LinkContent link,
                         String sharedUrl, String sharedText, SupplementRef supplementFor,
                         List<SupplementRef> supplements) {
    }

    /** 보완 사진과 원래 항목의 짝. materialId·title은 상대 자료와 그 설명형 제목(정리 전이면 null), itemName은 항목의 지금 이름. */
    public record SupplementRef(UUID materialId, UUID itemId, String itemName, String title) {
    }

    /** 확보한 외부 내용. 확보를 시도하기 전이면 자료 상세에 없다(null). error: timeout·access_denied·too_large·unsupported_format */
    public record LinkContent(String status, String error, String title) {
    }

    /** 정리 문제일 때 실패 단계와 오류 분류 */
    public record Problem(String stage, String errorClass) {
    }

    private record DetailRow(UUID id, String kind, String inputPath, Instant savedAt, String text, String url,
                             String memo, String contentType, boolean hasThumbnail, Instant capturedAt,
                             boolean locationEnabled, boolean hasLocation, String linkFetchStatus,
                             String linkFetchError, String linkTitle, String sharedUrl, String sharedText,
                             UUID supplementForItemId) {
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
                    // 보완 사진: 원래 항목이 그 사이 지워졌으면 참조 없이 일반 자료로만 저장한다.
                    var supplementOf = in.supplementForItemId() == null ? Optional.<UUID>empty() : db.sql("""
                                    select material_id from items where account_id = :account and id = :item
                                    """)
                            .param("account", account.id()).param("item", in.supplementForItemId())
                            .query(UUID.class).optional();
                    db.sql("""
                                    insert into materials (id, account_id, kind, input_path, original_key, content_type,
                                                           byte_size, thumbnail_key, text_body, url, memo, saved_at,
                                                           captured_at, capture_lat, capture_lng, location_enabled,
                                                           shared_url, shared_text, server_saved_at,
                                                           supplement_for_item_id)
                                    values (:id, :account, :kind, :inputPath, :key, :contentType, :size, :thumbKey,
                                            :text, :url, :memo, :savedAt, :capturedAt, :lat, :lng, :locationEnabled,
                                            :sharedUrl, :sharedText, :now, :supplementFor)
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
                            .param("supplementFor", supplementOf.isPresent() ? in.supplementForItemId() : null)
                            .update();
                    // 자료 기록과 같은 트랜잭션에서 정리 작업을 등록한다. 보완 사진이면 원래 항목도 다시 알아본다.
                    jobs.enqueueOrganize(account.id(), in.id());
                    supplementOf.ifPresent(material -> jobs.enqueueEnrich(account.id(), material,
                            in.supplementForItemId()));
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
        // 촬영 시각·위치, ‘함께 받은 링크’, 보완할 항목은 사진에만 있다.
        if (!"image".equals(in.kind()) && (hasCaptureInfo || in.sharedUrl() != null || in.sharedText() != null
                || in.supplementForItemId() != null)) {
            throw invalid;
        }
        if (Boolean.TRUE.equals(in.locationEnabled()) && (in.captureLat() == null || in.captureLng() == null)) {
            throw invalid;
        }
        // 저장할 때 붙인 메모도 메모 수정과 같은 길이 상한이다.
        if (in.memo() != null && in.memo().length() > MAX_MEMO) throw invalid;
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
                               p.processing_state as processing,
                               (select string_agg(n.value_text, ' · ' order by i.mention_no) from items i
                                  join info_values n on n.item_id = i.id and n.field = 'target_name' and n.state = 'current'
                                  where :organized and i.material_id = m.id) as targets,
                               (select n.value_text from items i
                                  join info_values n on n.item_id = i.id and n.field = 'target_type' and n.state = 'current'
                                  where :organized and i.material_id = m.id order by i.mention_no limit 1) as target_type,
                               (select n.value_text from items i
                                  join info_values n on n.item_id = i.id and n.field = 'classification' and n.key = 'kind'
                                       and n.state = 'current'
                                  where :organized and i.material_id = m.id order by i.mention_no limit 1) as target_kind,
                               (select n.value_text from info_values n
                                  left join items i on i.id = n.item_id
                                  where :organized and n.material_id = m.id and n.field = 'classification'
                                        and n.key = 'region' and n.state = 'current'
                                  order by i.mention_no nulls last limit 1) as region,
                               (select n.value_text from info_values n
                                  left join items i on i.id = n.item_id
                                  where :organized and n.material_id = m.id and n.field = 'classification'
                                        and n.key = 'topic' and n.state = 'current'
                                  order by i.mention_no nulls last limit 1) as topic,
                               (select l.target_id from items i
                                  join item_links l on l.item_id = i.id and l.status = 'linked'
                                  where :organized and i.material_id = m.id order by i.mention_no limit 1) as target_id
                        from materials m
                        join material_processing p on p.material_id = m.id
                        left join info_values t on :organized and t.material_id = m.id and t.item_id is null
                             and t.field = 'descriptive_title' and t.state = 'current'
                        where m.account_id = :account %s
                        order by m.saved_at desc, m.id %s
                        """.formatted(where, limit))
                .param("len", PREVIEW_LENGTH).param("account", account.id())
                .param("organized", evaluation.showsOrganization());
        if (ids != null) query = query.param("ids", ids);
        return query.query(Summary.class).list();
    }

    // [로컬 시연 전용 — 커밋 금지] 목적 그룹: 정리된 자료 목록과 지난 그룹을 AI(릴레이)에 주고, 지난 그룹 이름을 먼저 재사용해
    // 목적별로 묶게 한다. 자료 구성이 같으면 다시 묻지 않는다(메모리 캐시).
    private static final java.util.Map<UUID, String[]> GROUPS = new java.util.concurrent.ConcurrentHashMap<>();

    public String purposeGroups(CurrentAccount account) {
        var rows = summaries(account, null).stream().filter(r -> r.title() != null).toList();
        var lines = new StringBuilder();
        for (var r : rows) {
            lines.append("- id=").append(r.id()).append(" | 제목: ").append(r.title())
                    .append(" | 대상: ").append(r.targets() == null ? "" : r.targets())
                    .append(" | 종류: ").append(r.targetKind() == null ? "" : r.targetKind())
                    .append(" | 지역: ").append(r.region() == null ? "" : r.region())
                    .append(" | 주제: ").append(r.topic() == null ? "" : r.topic()).append('\n');
        }
        var fingerprint = Integer.toHexString(lines.toString().hashCode());
        var cached = GROUPS.get(account.id());
        if (cached != null && cached[0].equals(fingerprint)) return cached[1];
        if (rows.isEmpty()) return "{\"groups\":[]}";
        var previous = cached == null ? "(없음)" : cached[1];
        var system = """
                사용자가 저장한 자료들을 '저장한 목적'별 그룹으로 묶는다. 폴더가 아니라 보는 관점이므로 한 자료가 여러 그룹에 들어갈 수 있다.
                - 지난 그룹 이름이 맞으면 반드시 그대로 재사용한다. 새 이름은 기존 그룹에 맞지 않을 때만 만든다.
                - 그룹 이름은 사용자가 떠올릴 목적으로 짧게 쓴다(예: "후쿠오카 여행", "데이트·술집", "살 것"). 지역·종류 이름만으로 짓지 않는다.
                - 자료가 2개 미만인 그룹은 만들지 않는다. 어디에도 맞지 않는 자료는 넣지 않는다(앱이 '기타'로 보인다).
                - reason은 왜 묶었는지 한 문장. 자료에서 읽은 근거만 쓴다.
                주어진 JSON 스키마로만 답한다.""";
        var schema = """
                {"type":"object","required":["groups"],"properties":{"groups":{"type":"array","items":{"type":"object",
                "required":["name","materialIds","reason"],"properties":{"name":{"type":"string"},
                "materialIds":{"type":"array","items":{"type":"string"}},"reason":{"type":"string"}}}}}}""";
        var text = "[지난 그룹]\n" + previous + "\n\n[자료]\n" + lines;
        var answer = com.nebulaesthetic.repick.analysis.CannedClaudeGateway.relay("group", system, schema, List.of(), text);
        GROUPS.put(account.id(), new String[]{fingerprint, answer});
        return answer;
    }

    public Detail get(CurrentAccount account, UUID id) {
        var row = db.sql("""
                        select id, kind, input_path, saved_at, text_body as text, url, memo, content_type,
                               thumbnail_key is not null as has_thumbnail, captured_at, location_enabled,
                               capture_lat is not null and capture_lng is not null as has_location,
                               link_fetch_status, link_fetch_error, link_title, shared_url, shared_text,
                               supplement_for_item_id
                        from materials where account_id = :account and id = :id
                        """)
                .param("account", account.id()).param("id", id)
                .query(DetailRow.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
        var processing = analysis.processing(id);
        var problem = processing.state().equals("problem")
                ? new Problem(processing.errorStage(), processing.errorClass()) : null;
        var supplementFor = row.supplementForItemId() == null ? null
                : supplements("i.material_id", "i.id = :ref", account, row.supplementForItemId()).stream()
                .findFirst().orElse(null);
        return new Detail(row.id(), row.kind(), row.inputPath(), row.savedAt(), row.text(), row.url(), row.memo(),
                row.contentType(), row.hasThumbnail(), row.capturedAt(), row.locationEnabled(), row.hasLocation(),
                processing.state(), problem, lastJob(id).map(LastJob::itemId).orElse(null),
                analysis.organization(account.id(), id),
                row.linkFetchStatus() == null ? null
                        : new LinkContent(row.linkFetchStatus(), row.linkFetchError(), row.linkTitle()),
                row.sharedUrl(), row.sharedText(), supplementFor,
                supplements("s.id", "i.material_id = :ref", account, id));
    }

    /** 보완 사진과 원래 항목의 짝들. `other`는 상대 자료 ID 열이다(제목을 그 자료에서 읽는다). */
    private List<SupplementRef> supplements(String other, String where, CurrentAccount account, UUID ref) {
        // 평가의 원본 목록 조건이면 항목 이름·설명형 제목(정리 결과)을 빼고 짝만 보인다.
        var organized = evaluation.showsOrganization();
        return db.sql("""
                        select %1$s as material_id, i.id as item_id,
                               (select value_text from info_values where item_id = i.id and field = 'target_name'
                                  and state = 'current' limit 1) as item_name,
                               (select value_text from info_values where material_id = %1$s and item_id is null
                                  and field = 'descriptive_title' and state = 'current' limit 1) as title
                        from materials s join items i on i.id = s.supplement_for_item_id
                        where i.account_id = :account and %2$s
                        order by s.server_saved_at, s.id
                        """.formatted(other, where))
                .param("account", account.id()).param("ref", ref).query(SupplementRef.class).list().stream()
                .map(s -> organized ? s : new SupplementRef(s.materialId(), s.itemId(), null, null)).toList();
    }

    /** 가장 최근 작업. itemId는 단서 보완 작업일 때만 있다. */
    private record LastJob(String kind, UUID itemId) {
    }

    private Optional<LastJob> lastJob(UUID materialId) {
        return db.sql("""
                        select kind, item_id from jobs where material_id = :id and kind <> 'delete_account_data'
                        order by id desc limit 1
                        """)
                .param("id", materialId).query(LastJob.class).optional();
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
            // 단서 보완이 마지막 작업이면 ‘다시 시도’는 그 항목만 다시 알아본다.
            var enrich = lastJob(id).filter(j -> j.itemId() != null);
            if (reanalyze) jobs.enqueueReanalyze(account.id(), id);
            else if (enrich.isPresent()) jobs.enqueueEnrich(account.id(), id, enrich.get().itemId());
            else jobs.enqueueOrganize(account.id(), id);
        });
    }

    static final int MAX_MEMO = 2000;
    static final int MAX_CLUE = 500;

    /**
     * ‘아는 내용 적기’: 항목에 사용자 단서를 붙이고 그 항목만 다시 알아본다. 적은 이름은 단서일 뿐 곧바로 대상명이 되지 않는다.
     * 정리 중이어도 받는다(작업은 차례로 돈다).
     */
    public void addClue(CurrentAccount account, UUID materialId, UUID itemId, String text) {
        var value = text == null ? "" : text.strip();
        if (value.isEmpty() || value.length() > MAX_CLUE) throw new ApiException(HttpStatus.BAD_REQUEST, "clue_invalid");
        tx.executeWithoutResult(status -> {
            // 결과 적용과 같은 자료 행을 잠가, 적용 중인 결과가 이 단서를 덮지 않게 한다.
            db.sql("select id from materials where account_id = :account and id = :id for update")
                    .param("account", account.id()).param("id", materialId).query(UUID.class).optional()
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
            var updated = db.sql("""
                            update items set clues = clues || jsonb_build_array(jsonb_build_object(
                                'text', cast(:text as text), 'location', '', 'basis', 'user'))
                            where account_id = :account and material_id = :material and id = :item
                            """)
                    .param("text", value).param("account", account.id()).param("material", materialId)
                    .param("item", itemId).update();
            if (updated == 0) throw new ApiException(HttpStatus.NOT_FOUND, "item_not_found");
            jobs.enqueueEnrich(account.id(), materialId, itemId);
        });
    }

    private record LocationRow(String kind, boolean hasLocation) {
    }

    /**
     * 사진별 위치 사용. 켜면 다음 분석부터 위치를 쓴다(‘위치 포함해 다시 분석’은 앱이 따로 요청한다).
     * 끄면 지금 값은 그대로 두고(‘위치 근거’ 배지로 남는다) 아직 적용 전인 위치 근거 제안을 거둔다.
     * reanalyze면 위치 없이 다시 분석한다. 위치를 쓴 작업이 진행 중이면 그 결과는 적용되지 않고 같은 작업이 위치 없이
     * 다시 등록된다.
     */
    public Detail setLocation(CurrentAccount account, UUID id, boolean enabled, boolean reanalyze) {
        tx.executeWithoutResult(status -> {
            var row = db.sql("""
                            select kind, capture_lat is not null and capture_lng is not null as has_location
                            from materials where account_id = :account and id = :id for update
                            """)
                    .param("account", account.id()).param("id", id).query(LocationRow.class).optional()
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "material_not_found"));
            if (!row.kind().equals("image") || (enabled && !row.hasLocation())) {
                throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
            }
            db.sql("update materials set location_enabled = :enabled where id = :id")
                    .param("enabled", enabled).param("id", id).update();
            if (enabled) return;
            db.sql("""
                            update info_values set state = 'superseded'
                            where material_id = :id and location_based and state = 'proposed'
                            """)
                    .param("id", id).update();
            // 진행 중인 것이 자료 전체 정리면 그 작업이 위치 없이 다시 등록된다. 단서 보완(한 항목)만 진행 중이면 전체를 따로 등록한다.
            var wholeRunning = analysis.processing(id).state().equals("processing")
                    && lastJob(id).map(j -> j.itemId() == null).orElse(false);
            if (reanalyze && !wholeRunning) jobs.enqueueReanalyze(account.id(), id);
        });
        return get(account, id);
    }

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
