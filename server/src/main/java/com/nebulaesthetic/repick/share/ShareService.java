package com.nebulaesthetic.repick.share;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.analysis.AnalysisReader;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialService;
import com.nebulaesthetic.repick.target.TargetService;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 대상 공유 페이지: 고른 자료로 공개 내용(스냅샷)을 만들어 미리보고, 미리본 것과 같은 내용일 때만 링크를 만든다.
 * 받는 사람 페이지는 저장한 스냅샷만 그리므로 미리보기와 같다. 대상마다 활성 페이지는 하나(DB 제약)이고,
 * 종료한 페이지는 다시 활성이 되지 않는다(재공유는 새 토큰).
 */
@Service
public class ShareService {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final SecureRandom RANDOM = new SecureRandom();
    /** 받는 사람에게 링크로 줄 수 있는 주소(javascript: 등은 내보내지 않는다) */
    private static final Pattern WEB_URL = Pattern.compile("^https?://\\S+$", Pattern.CASE_INSENSITIVE);

    private final JdbcClient db;
    private final Clock clock;
    private final TargetService targets;
    private final MaterialService materials;

    ShareService(JdbcClient db, Clock clock, TargetService targets, MaterialService materials) {
        this.db = db;
        this.clock = clock;
        this.targets = targets;
        this.materials = materials;
    }

    enum EndReason {
        USER_ENDED, TARGET_DELETED;

        String code() {
            return name().toLowerCase();
        }
    }

    public record Selection(List<UUID> materialIds, boolean includeAi, boolean includeMemo, String fingerprint) {
    }

    public record Link(String url, String title) {
    }

    /** 근거 종류(basis: original·inferred·searched·user)를 붙인 한 줄. 검색 근거면 링크가 있다. */
    public record Line(String label, String value, String basis, List<Link> evidence) {
    }

    /**
     * 공개 항목 하나(고른 자료 하나). kind: text·link·image. ai는 고른 경우에만 있고 이 자료에서 나온 설명만 담는다.
     * linkFailed: 저장할 때 원문을 열지 못했다. camera: 공유한 사람이 앱에서 직접 촬영했다.
     */
    public record Entry(String id, UUID materialId, String kind, String text, String url, String linkTitle,
                        boolean linkFailed, boolean hasImage, boolean camera, Line source, List<Line> ai) {
    }

    /** 공개 내용 버전: 받는 사람 페이지가 그리는 것 전부 */
    public record Content(String targetName, List<String> kinds, boolean includeAi, boolean includeMemo, String memo,
                          List<Entry> entries) {
    }

    /** 고른 원본에 이 대상 말고도 보이는 대상 */
    public record Warning(UUID materialId, List<String> alsoShows) {
    }

    public record Preview(Content content, String fingerprint, List<Warning> warnings) {
    }

    public record Option(MaterialService.Summary material, boolean selectable, List<String> alsoShows) {
    }

    public record Options(String targetName, String memo, List<Option> materials) {
    }

    public record Page(String url, Instant createdAt, Content content) {
    }

    public record Status(Page page) {
    }

    /** 고를 수 있는 자료: 대상에 연결된 자료. 연결 확인이 필요한 자료는 고를 수 없다. */
    public Options options(CurrentAccount account, UUID targetId) {
        var target = targets.detail(account, targetId);
        var checking = checking(account, targetId);
        var list = target.materials().stream()
                .map(m -> new Option(m, !checking.contains(m.id()), alsoShows(account, m.id(), targetId))).toList();
        return new Options(target.name(), target.memo(), list);
    }

    public Preview preview(CurrentAccount account, UUID targetId, Selection selection) {
        var content = content(account, targetId, selection);
        var warnings = new ArrayList<Warning>();
        for (var e : content.entries()) {
            var others = alsoShows(account, e.materialId(), targetId);
            if (!others.isEmpty()) warnings.add(new Warning(e.materialId(), others));
        }
        return new Preview(content, fingerprint(content), warnings);
    }

    /** 미리보기 지문과 지금 내용이 같을 때만 만든다. 다르면 아무것도 공개하지 않고 다시 미리보게 한다. */
    public Page create(CurrentAccount account, UUID targetId, Selection selection, String baseUrl) {
        var content = content(account, targetId, selection);
        var json = json(content);
        if (!sha256(json).equals(selection.fingerprint())) {
            throw new ApiException(HttpStatus.CONFLICT, "share_preview_stale");
        }
        var token = newToken();
        var now = clock.instant();
        try {
            db.sql("""
                            insert into share_pages (id, account_id, target_id, token, status, content, content_version,
                                                     created_at)
                            values (:id, :account, :target, :token, 'active', cast(:content as jsonb), 1, :now)
                            """)
                    .param("id", UUID.randomUUID()).param("account", account.id()).param("target", targetId)
                    .param("token", token).param("content", json).param("now", Timestamp.from(now)).update();
        } catch (DuplicateKeyException e) {
            throw new ApiException(HttpStatus.CONFLICT, "share_active");
        } catch (DataIntegrityViolationException e) {
            // 내용을 읽은 뒤 대상이 지워졌으면(대상 외래키) 404다. 그 밖의 무결성 오류는 그대로 올린다.
            requireTarget(account, targetId);
            throw e;
        }
        return new Page(url(baseUrl, token), now, content);
    }

    private record ActiveRow(String token, Instant createdAt, String content) {
    }

    public Status status(CurrentAccount account, UUID targetId, String baseUrl) {
        requireTarget(account, targetId);
        return new Status(db.sql("""
                        select token, created_at, content::text as content from share_pages
                        where account_id = :account and target_id = :target and status = 'active'
                        """)
                .param("account", account.id()).param("target", targetId).query(ActiveRow.class).optional()
                .map(r -> new Page(url(baseUrl, r.token()), r.createdAt(), parse(r.content()))).orElse(null));
    }

    /** ‘공유 종료’. 활성 페이지가 없으면 404다. */
    public void end(CurrentAccount account, UUID targetId) {
        requireTarget(account, targetId);
        if (endForTarget(account.id(), targetId, EndReason.USER_ENDED) == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "share_not_found");
        }
    }

    /**
     * 대상 삭제: 대상 행을 지우기 전에 같은 트랜잭션에서 활성 공유를 끝낸다. 활성 페이지가 남은 채 대상을 지우면 target_id가
     * null이 되어 share_pages의 check(활성이면 대상 있음)에 걸려 삭제가 실패한다.
     * 잠금 순서는 대상 삭제를 따른다(항목 → 대상 → 공유 페이지). 링크 만들기는 대상 외래키 잠금에서 삭제를 기다린다.
     */
    @EventListener
    void onTargetDeleting(TargetService.Deleting event) {
        endForTarget(event.accountId(), event.targetId(), EndReason.TARGET_DELETED);
    }

    /** 대상의 활성 공유를 끝낸다. 끝낸 페이지 수를 돌려준다. */
    int endForTarget(UUID accountId, UUID targetId, EndReason reason) {
        return db.sql("""
                        update share_pages set status = 'ended', end_reason = :reason, ended_at = :now
                        where account_id = :account and target_id = :target and status = 'active'
                        """)
                .param("reason", reason.code()).param("now", Timestamp.from(clock.instant()))
                .param("account", accountId).param("target", targetId).update();
    }

    /** 받는 사람이 연 링크. 요청마다 토큰 → 페이지 상태 → 계정 상태를 확인한다. */
    sealed interface Opened permits Missing, Ended, Active {
    }

    record Missing() implements Opened {
    }

    record Ended() implements Opened {
    }

    record Active(UUID accountId, int version, Instant createdAt, Content content) implements Opened {
    }

    private record PublicRow(UUID accountId, String status, String accountStatus, int contentVersion,
                             Instant createdAt, String content) {
    }

    Opened open(String token) {
        var row = db.sql("""
                        select s.account_id, s.status, a.status as account_status, s.content_version, s.created_at,
                               s.content::text as content
                        from share_pages s join accounts a on a.id = s.account_id where s.token = :token
                        """)
                .param("token", token).query(PublicRow.class).optional();
        if (row.isEmpty()) return new Missing();
        var r = row.get();
        if (!r.status().equals("active") || !r.accountStatus().equals("active")) return new Ended();
        return new Active(r.accountId(), r.contentVersion(), r.createdAt(), parse(r.content()));
    }

    /** 공개 항목의 첨부 이미지. 지금 열리는 페이지의 현재 버전에 있는 항목만 원본 저장소에서 꺼낸다. */
    Optional<MaterialService.Download> attachment(String token, int version, String entryId) {
        if (!(open(token) instanceof Active page) || page.version() != version) return Optional.empty();
        var entry = page.content().entries().stream()
                .filter(e -> e.id().equals(entryId) && e.hasImage()).findFirst();
        if (entry.isEmpty()) return Optional.empty();
        var owner = new CurrentAccount(page.accountId());
        try {
            var original = materials.original(owner, entry.get().materialId());
            // 브라우저가 못 그리는 원본(HEIC 등)은 썸네일(JPEG)로 보낸다.
            return Optional.of(BROWSER_IMAGES.contains(original.contentType()) ? original
                    : materials.thumbnail(owner, entry.get().materialId()));
        } catch (ApiException e) {
            return Optional.empty();
        }
    }

    private static final Set<String> BROWSER_IMAGES = Set.of("image/jpeg", "image/png", "image/webp", "image/gif");

    private Content content(CurrentAccount account, UUID targetId, Selection selection) {
        var target = targets.detail(account, targetId);
        var ids = selection.materialIds() == null ? List.<UUID>of() : selection.materialIds();
        var linked = target.materials().stream().map(MaterialService.Summary::id).toList();
        var checking = checking(account, targetId);
        if (ids.isEmpty() || new HashSet<>(ids).size() != ids.size()
                || !linked.containsAll(ids) || ids.stream().anyMatch(checking::contains)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "share_invalid");
        }
        // 고른 순서와 상관없이 대상 상세의 자료 순서(최근 저장순)로 둔다. 같은 선택이면 같은 지문이 나온다.
        var entries = new ArrayList<Entry>();
        for (var id : linked) {
            if (!ids.contains(id)) continue;
            entries.add(entry("e" + (entries.size() + 1), materials.get(account, id), targetId, selection.includeAi()));
        }
        return new Content(target.name(), target.kinds().values().stream().map(TargetService.SourcedValue::value).toList(),
                selection.includeAi(), selection.includeMemo(), selection.includeMemo() ? target.memo() : null, entries);
    }

    private static Entry entry(String id, MaterialService.Detail m, UUID targetId, boolean includeAi) {
        var org = m.organization();
        var url = m.kind().equals("link") ? m.url() : m.sharedUrl();
        var fetched = m.link() != null && "fetched".equals(m.link().status());
        var failed = m.link() != null && "failed".equals(m.link().status());
        return new Entry(id, m.id(), m.kind(), m.kind().equals("text") ? m.text() : null, webUrl(url),
                fetched ? m.link().title() : null, failed, m.kind().equals("image") && m.contentType() != null,
                "camera".equals(m.inputPath()), org == null ? null : source(org, includeAi),
                includeAi && org != null ? ai(org, targetId) : null);
    }

    /** 출처. AI가 추정하거나 검색으로 찾은 출처는 AI 설명을 고른 경우에만 넣는다. */
    private static Line source(AnalysisReader.Organization org, boolean includeAi) {
        var value = org.sourceTitle() != null ? org.sourceTitle() : org.sourceUrl();
        if (value == null || value.value() == null || value.value().isBlank()) return null;
        if (!includeAi && !Set.of("original", "user").contains(value.basis())) return null;
        var links = new ArrayList<>(links(value));
        var url = org.sourceUrl() == null ? null : webUrl(org.sourceUrl().value());
        if (url != null) links.add(0, new Link(url, org.sourceUrl().value()));
        return new Line("출처", value.value(), value.basis(), links);
    }

    /** 이 자료에서 나온 AI 정리 설명: 설명형 제목·요약과 이 대상 항목의 속성 */
    private static List<Line> ai(AnalysisReader.Organization org, UUID targetId) {
        var lines = new ArrayList<Line>();
        add(lines, "설명", org.descriptiveTitle());
        add(lines, "요약", org.summary());
        for (var item : org.items()) {
            if (item.link() == null || !targetId.equals(item.link().targetId())) continue;
            for (var a : item.attributes()) add(lines, a.key(), a);
        }
        return lines;
    }

    private static void add(List<Line> lines, String label, AnalysisReader.Value v) {
        if (v != null && v.value() != null && !v.value().isBlank()) {
            lines.add(new Line(label, v.value(), v.basis(), links(v)));
        }
    }

    private static List<Link> links(AnalysisReader.Value v) {
        return v.evidence() == null ? List.of() : v.evidence().stream()
                .filter(e -> webUrl(e.url()) != null).map(e -> new Link(e.url(), e.title())).toList();
    }

    /** 원본 안에서 이 대상 말고 보이는 대상 이름(이름이 없으면 ‘다른 대상’) */
    private List<String> alsoShows(CurrentAccount account, UUID materialId, UUID targetId) {
        var org = materials.get(account, materialId).organization();
        if (org == null) return List.of();
        return org.items().stream()
                .filter(i -> i.link() == null || !targetId.equals(i.link().targetId()))
                .map(i -> i.name() != null && i.name().value() != null ? i.name().value() : "다른 대상")
                .distinct().toList();
    }

    /** 이 대상과의 연결을 확인해야 하는 자료 */
    private Set<UUID> checking(CurrentAccount account, UUID targetId) {
        return new HashSet<>(db.sql("""
                        select distinct i.material_id from item_links l join items i on i.id = l.item_id
                        where l.account_id = :account and l.target_id = :target and l.status = 'linked'
                          and l.needs_confirmation
                        """)
                .param("account", account.id()).param("target", targetId).query(UUID.class).list());
    }

    private void requireTarget(CurrentAccount account, UUID targetId) {
        var found = db.sql("select count(*) from targets where account_id = :account and id = :id")
                .param("account", account.id()).param("id", targetId).query(Long.class).single();
        if (found == 0) throw new ApiException(HttpStatus.NOT_FOUND, "target_not_found");
    }

    private static String webUrl(String url) {
        return url != null && WEB_URL.matcher(url.strip()).matches() ? url.strip() : null;
    }

    private static String url(String baseUrl, String token) {
        return baseUrl + "/s/" + token;
    }

    /** 32바이트 난수(base64url 43자) */
    private static String newToken() {
        var bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        return Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);
    }

    static String fingerprint(Content content) {
        return sha256(json(content));
    }

    private static String json(Content content) {
        try {
            return JSON.writeValueAsString(content);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    private static Content parse(String json) {
        try {
            return JSON.readValue(json, Content.class);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException("broken share content", e);
        }
    }

    private static String sha256(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
