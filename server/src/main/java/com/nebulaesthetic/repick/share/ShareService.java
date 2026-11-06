package com.nebulaesthetic.repick.share;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.analysis.AnalysisReader;
import com.nebulaesthetic.repick.auth.AccountDeletion;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.linking.LinkEvents;
import com.nebulaesthetic.repick.map.MapInfos;
import com.nebulaesthetic.repick.storage.MaterialDeletionHook;
import com.nebulaesthetic.repick.storage.MaterialService;
import com.nebulaesthetic.repick.target.TargetService;
import org.springframework.context.event.EventListener;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.DuplicateKeyException;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.sql.Array;
import java.sql.ResultSet;
import java.sql.SQLException;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Base64;
import java.util.HashMap;
import java.util.HashSet;
import java.util.HexFormat;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 대상 공유 페이지: 고른 자료로 공개 내용(스냅샷)을 만들어 미리보고, 미리본 것과 같은 내용일 때만 링크를 만든다.
 * 받는 사람 페이지는 저장한 스냅샷만 그리므로 미리보기와 같다. 대상마다 활성 페이지는 하나(DB 제약)이고,
 * 종료한 페이지는 다시 활성이 되지 않는다(재공유는 새 토큰).
 *
 * <p>공개 제약은 버전과 따로 둔다(#64). 자료 삭제·연결 해제·재연결은 같은 트랜잭션에서 그 자료를 영구 제외하고,
 * 연결 확인 필요는 공개 보류한다. 받는 사람에게는 제외·보류한 자료의 항목(그 자료에서 나온 설명 포함)을 뺀 나머지만 보인다.
 * 보관함의 일반 수정은 페이지를 바꾸지 않고, 갱신 미리보기를 거친 갱신만 같은 링크에 새 버전을 올린다.
 * 페이지 행의 제약을 바꾸는 경로(제외·보류·지도 숨김·갱신)는 모두 그 행을 잠그고 바꾼다.
 *
 * <p>지도 정보(#66)는 고른 경우에만 대상의 지금 위치를 넣는다. 지도 정보 오류 확정(사용자 수정·충돌의 새 위치 적용)은
 * 같은 트랜잭션에서 그 지도 정보를 지도 숨김 목록에 더하고, 사진·자료는 그대로 둔다. 고친 지도 정보는 갱신해야 보인다.
 */
@Service
public class ShareService implements MaterialDeletionHook {

    private static final ObjectMapper JSON = new ObjectMapper();
    private static final SecureRandom RANDOM = new SecureRandom();
    /** 받는 사람에게 링크로 줄 수 있는 주소(javascript: 등은 내보내지 않는다) */
    private static final Pattern WEB_URL = Pattern.compile("^https?://\\S+$", Pattern.CASE_INSENSITIVE);

    private final JdbcClient db;
    private final Clock clock;
    private final TargetService targets;
    private final MaterialService materials;
    private final TransactionTemplate tx;
    private final MapInfos maps;

    ShareService(JdbcClient db, Clock clock, TargetService targets, MaterialService materials, TransactionTemplate tx,
                 MapInfos maps) {
        this.db = db;
        this.clock = clock;
        this.targets = targets;
        this.materials = materials;
        this.tx = tx;
        this.maps = maps;
    }

    enum EndReason {
        USER_ENDED, TARGET_DELETED, NO_PUBLIC_MATERIALS, ACCOUNT_DELETED;

        String code() {
            return name().toLowerCase();
        }
    }

    /** includeMap은 #66 전 앱이 보내지 않는다: 없으면 끈 것으로 본다. */
    public record Selection(List<UUID> materialIds, boolean includeAi, boolean includeMemo, Boolean includeMap,
                            String fingerprint) {

        boolean includesMap() {
            return Boolean.TRUE.equals(includeMap);
        }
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

    /**
     * 대표 정보 값 하나와 그 근거 자료. 공유한 사람이 직접 쓴 값이면 from이 비어 있다(자료를 숨겨도 남는다).
     */
    public record Evidenced(String value, List<UUID> from) {
    }

    /**
     * 공개하는 지도 정보: 대상의 지금 위치(map_infos 행 하나). kind(map_link·coordinate·search_clue)가 근거 구분이다.
     * sourceMaterialId: 자동 값의 근거 자료(사용자 값은 없음). 그 자료를 숨기면 지도 정보도 숨긴다.
     */
    public record SharedMap(UUID id, String kind, String url, Double lat, Double lng, String placeName, String address,
                            String regionText, UUID sourceMaterialId) {
    }

    /**
     * 공개 내용 버전: 받는 사람 페이지가 그리는 것 전부. nameValues·kindValues는 버전을 만들 때 대상 이름·종류 값과
     * 그 근거 자료다. 제외·보류한 자료만 근거인 값은 {@link #visible}에서 바로 숨긴다.
     */
    public record Content(String targetName, List<String> kinds, boolean includeAi, boolean includeMemo, String memo,
                          List<Entry> entries, List<Evidenced> nameValues, List<Evidenced> kindValues,
                          boolean includeMap, SharedMap map) {

        Content withEntries(List<Entry> list) {
            return new Content(targetName, kinds, includeAi, includeMemo, memo, list, nameValues, kindValues, includeMap,
                    map);
        }

        /**
         * 숨긴 자료(제외·보류)와 숨긴 지도 정보를 뺀, 지금 보이는 내용. 그 자료의 항목과, 그 자료에서만 나온 대상 이름·종류·지도
         * 정보를 뺀다. 이름이 남지 않으면 null이다(화면은 ‘이름 없는 대상’).
         */
        Content visible(Set<UUID> hidden, Set<UUID> hiddenMaps) {
            var shown = entries.stream().filter(e -> !hidden.contains(e.materialId())).toList();
            var place = shown(map, hidden, hiddenMaps);
            // #64 전에 만든 버전에는 근거가 없다: 이름·종류를 그대로 둔다(갱신하면 근거가 생긴다).
            if (nameValues == null || kindValues == null) {
                return new Content(targetName, kinds, includeAi, includeMemo, memo, shown, nameValues, kindValues,
                        includeMap, place);
            }
            var names = left(nameValues, hidden);
            var kinds = left(kindValues, hidden);
            var shownNames = names.stream().map(Evidenced::value).toList();
            var name = shownNames.contains(targetName) ? targetName : shownNames.stream().findFirst().orElse(null);
            return new Content(name, kinds.stream().map(Evidenced::value).toList(), includeAi, includeMemo, memo, shown,
                    names, kinds, includeMap, place);
        }

        /** 숨긴 지도 정보와, 숨긴 자료에서 나온 자동 위치는 보이지 않는다(null). */
        static SharedMap shown(SharedMap map, Set<UUID> hidden, Set<UUID> hiddenMaps) {
            return map == null || hiddenMaps.contains(map.id())
                    || (map.sourceMaterialId() != null && hidden.contains(map.sourceMaterialId())) ? null : map;
        }

        private static List<Evidenced> left(List<Evidenced> values, Set<UUID> hidden) {
            return values.stream().filter(v -> v.from().isEmpty() || !hidden.containsAll(v.from())).toList();
        }
    }

    /** 고른 원본에 이 대상 말고도 보이는 대상 */
    public record Warning(UUID materialId, List<String> alsoShows) {
    }

    public record Preview(Content content, String fingerprint, List<Warning> warnings) {
    }

    /** excluded: 이 공유에서 영구 제외한 자료라 다시 넣을 수 없다. */
    public record Option(MaterialService.Summary material, boolean selectable, boolean excluded,
                         List<String> alsoShows) {
    }

    /** map: 지도 정보를 켜면 공개될 지금 위치(없으면 null — 켤 수 없다) */
    public record Options(String targetName, String memo, SharedMap map, List<Option> materials) {
    }

    /**
     * 공유한 뒤 보관함에서 바뀐 것(갱신해야 페이지에 반영된다). kind: added(연결됐지만 공유에 없는 자료) ·
     * released(보류했지만 연결 확인이 끝난 자료) · updated(공유한 자료의 내용이 바뀜) · memo(넣은 대상 메모가 바뀜) ·
     * target(대상 이름·종류가 바뀜) · map(넣은 지도 정보가 바뀌거나 고쳐짐). materialId는 자료 단위 변경에만 있다.
     */
    public record Change(String kind, UUID materialId) {
    }

    /**
     * 공유자에게 보이는 활성 페이지. content는 받는 사람에게 지금 보이는 내용(제외·보류 반영)이고, held는 공개 보류한 항목이다.
     * updatedAt: 지금 버전을 만든 시각. mapHidden: 넣은 지도 정보를 오류 확정으로 숨겼다.
     */
    public record Page(String url, Instant createdAt, Instant updatedAt, Content content, List<Entry> held,
                       List<Change> changes, boolean mapHidden) {
    }

    public record Status(Page page) {
    }

    /** 고를 수 있는 자료: 대상에 연결된 자료. 연결 확인이 필요한 자료는 고를 수 없다. */
    public Options options(CurrentAccount account, UUID targetId) {
        var target = targets.detail(account, targetId);
        var checking = checking(account, targetId);
        var row = active(account.id(), targetId, false);
        var excluded = row.map(Row::excluded).orElse(Set.of());
        var supplements = supplements(account);
        var list = target.materials().stream().filter(m -> !supplements.contains(m.id()))
                .map(m -> new Option(m, !checking.contains(m.id()) && !excluded.contains(m.id()),
                        excluded.contains(m.id()), alsoShows(account, m.id(), targetId))).toList();
        var unshown = new HashSet<>(checking);
        unshown.addAll(excluded);
        var map = Content.shown(currentMap(account, targetId), unshown, row.map(Row::hiddenMaps).orElse(Set.of()));
        return new Options(target.name(), target.memo(), map, list);
    }

    /** 새 공유와 갱신의 미리보기. 활성 공유가 있으면 그 공유에서 제외한 자료는 고를 수 없고 숨긴 지도 정보는 넣지 않는다. */
    public Preview preview(CurrentAccount account, UUID targetId, Selection selection) {
        var row = active(account.id(), targetId, false);
        var content = content(account, targetId, selection, row.map(Row::excluded).orElse(Set.of()),
                row.map(Row::hiddenMaps).orElse(Set.of()));
        var warnings = new ArrayList<Warning>();
        for (var e : content.entries()) {
            var others = alsoShows(account, e.materialId(), targetId);
            if (!others.isEmpty()) warnings.add(new Warning(e.materialId(), others));
        }
        return new Preview(content, fingerprint(content), warnings);
    }

    /** 미리보기 지문과 지금 내용이 같을 때만 만든다. 다르면 아무것도 공개하지 않고 다시 미리보게 한다. */
    public Page create(CurrentAccount account, UUID targetId, Selection selection, String baseUrl) {
        var content = content(account, targetId, selection, Set.of(), Set.of());
        var json = json(content);
        if (!sha256(json).equals(selection.fingerprint())) {
            throw new ApiException(HttpStatus.CONFLICT, "share_preview_stale");
        }
        var token = newToken();
        var now = clock.instant();
        try {
            db.sql("""
                            insert into share_pages (id, account_id, target_id, token, status, content, content_version,
                                                     created_at, updated_at)
                            values (:id, :account, :target, :token, 'active', cast(:content as jsonb), 1, :now, :now)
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
        return new Page(url(baseUrl, token), now, now, content, List.of(), List.of(), false);
    }

    public Status status(CurrentAccount account, UUID targetId, String baseUrl) {
        requireTarget(account, targetId);
        return new Status(active(account.id(), targetId, false)
                .map(r -> page(r, baseUrl, changes(account, targetId, r))).orElse(null));
    }

    /**
     * 갱신: 갱신 미리보기 지문과 지금 내용이 같을 때만 같은 링크에 새 버전을 올린다. 실패하면 이전 버전이 그대로다.
     * 제외는 그대로 두고(제외한 자료는 고를 수 없다), 새 버전은 고른 자료만 담으므로 보류도 비운다:
     * 확인 필요인 자료는 고를 수 없고, 보류였던 자료는 확인이 끝나 다시 고른 경우에만 새 버전에 들어간다.
     * 지도 숨김도 그대로 둔다: 숨긴 지도 정보는 지금 위치가 아니라 다시 넣을 수 없고, 고친 지도 정보는 새 행이라 숨김과 무관하다.
     */
    public Page refresh(CurrentAccount account, UUID targetId, Selection selection, String baseUrl) {
        requireTarget(account, targetId);
        return tx.execute(status -> {
            // 페이지 행을 먼저 잠근다. 제외·보류는 이 잠금을 기다리므로 그 뒤에 읽은 확인 필요·제외로 검사한다.
            var row = active(account.id(), targetId, true)
                    .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "share_not_found"));
            var content = content(account, targetId, selection, row.excluded(), row.hiddenMaps());
            var json = json(content);
            if (!sha256(json).equals(selection.fingerprint())) {
                throw new ApiException(HttpStatus.CONFLICT, "share_preview_stale");
            }
            var now = clock.instant();
            db.sql("""
                            update share_pages set content = cast(:content as jsonb), content_version = content_version + 1,
                                                   updated_at = :now, held_material_ids = '{}'
                            where id = :id
                            """)
                    .param("content", json).param("now", Timestamp.from(now)).param("id", row.id()).update();
            return new Page(url(baseUrl, row.token()), row.createdAt(), now, content, List.of(), List.of(), false);
        });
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

    /** 계정 삭제 시작: 같은 트랜잭션에서 그 계정의 활성 공유를 모두 끝낸다. 페이지 행은 자료 삭제 작업이 지운다. */
    @EventListener
    void onAccountDeleting(AccountDeletion.Started event) {
        db.sql("""
                        update share_pages set status = 'ended', end_reason = :reason, ended_at = :now
                        where account_id = :account and status = 'active'
                        """)
                .param("reason", EndReason.ACCOUNT_DELETED.code()).param("now", Timestamp.from(clock.instant()))
                .param("account", event.accountId()).update();
    }

    /**
     * 연결 해제·재연결(사용자 결정): 그 자료를 원래 대상의 공유에서 영구 제외한다. 옮겨 간 대상의 공유에는 넣지 않는다.
     * 같은 자료의 다른 항목이 아직 이 대상에 연결돼 있어도 제외한다: 공개 항목은 자료 단위라 뺀 항목에서 나온 설명만 숨길 수 없다.
     */
    @EventListener
    void onLinkEnded(LinkEvents.Ended event) {
        exclude(event.accountId(), event.targetId(), Set.of(event.materialId()));
    }

    /** 연결 확인 필요: 그 대상의 공유에서 자료를 공개 보류한다. 확인이 끝나도 갱신으로 다시 넣어야 풀린다. */
    @EventListener
    void onLinkNeedsConfirmation(LinkEvents.NeedsConfirmation event) {
        db.sql("""
                        update share_pages set held_material_ids = array_append(held_material_ids, :material)
                        where account_id = :account and target_id = :target and status = 'active'
                          and not (:material = any (held_material_ids)) and not (:material = any (excluded_material_ids))
                          and exists (select 1 from jsonb_array_elements(content -> 'entries') e
                                      where (e ->> 'materialId')::uuid = :material)
                        """)
                .param("material", event.materialId()).param("account", event.accountId())
                .param("target", event.targetId()).update();
    }

    /**
     * 지도 정보 오류 확정: 그 대상의 활성 공유가 지금 공개 중인 지도 정보를 바로 숨긴다(자료는 그대로). 공개 중인 것이 그 사이
     * 자동으로 바뀐 이전 위치여도 숨긴다(고친 위치와 다른 위치다). 숨김은 갱신이 풀지 않는다.
     * 지도 정보를 바꾸는 쪽이 대상 행을 잠근 트랜잭션 안에서 내고, 이 UPDATE가 페이지 행을 잠근다(잠금 순서: 대상 → 공유 페이지).
     * 갱신은 페이지 행만 잠그므로 대상 행을 잠그지 않아야 한다.
     */
    @EventListener
    void onMapWrong(MapInfos.WrongConfirmed event) {
        db.sql("""
                        update share_pages
                        set hidden_map_ids = array_append(hidden_map_ids, (content -> 'map' ->> 'id')::uuid)
                        where account_id = :account and target_id = :target and status = 'active'
                          and content -> 'map' ->> 'id' is not null
                          and not ((content -> 'map' ->> 'id')::uuid = any (hidden_map_ids))
                        """)
                .param("account", event.accountId()).param("target", event.targetId()).update();
    }

    /** 자료 삭제 미리보기: 그 자료가 빠지는 공유(share), 공개할 자료가 남지 않아 끝나는 공유(share_end) */
    @Override
    public List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        var impacts = new ArrayList<Impact>();
        for (var row : containing(account.id(), null, materialIds, false)) {
            var shared = row.content().entries().stream().map(Entry::materialId)
                    .filter(m -> !row.excluded().contains(m)).toList();
            // 이미 제외한 자료만 지우면 이 공유는 바뀌지 않는다.
            if (shared.stream().noneMatch(materialIds::contains)) continue;
            var left = shared.stream().filter(m -> !materialIds.contains(m)).count();
            impacts.add(new Impact(left == 0 ? "share_end" : "share", row.targetId(), row.content().targetName(),
                    List.of()));
        }
        return impacts;
    }

    /** 자료 삭제: 같은 트랜잭션에서 그 자료를 쓰는 모든 공유에서 영구 제외한다. */
    @Override
    public void beforeDelete(CurrentAccount account, Set<UUID> materialIds) {
        exclude(account.id(), null, materialIds);
    }

    /**
     * 활성 공유(targetId가 null이면 계정의 모든 활성 공유)에서 자료를 영구 제외한다. 공개할 자료가 남지 않으면(보류만 남은 것은
     * 남은 것으로 본다) 공유를 끝낸다.
     */
    private void exclude(UUID accountId, UUID targetId, Set<UUID> materialIds) {
        for (var row : containing(accountId, targetId, materialIds, true)) {
            var added = row.content().entries().stream().map(Entry::materialId)
                    .filter(m -> materialIds.contains(m) && !row.excluded().contains(m)).distinct().toList();
            if (added.isEmpty()) continue;
            var all = new HashSet<>(row.excluded());
            all.addAll(added);
            var none = row.content().entries().stream().allMatch(e -> all.contains(e.materialId()));
            db.sql("""
                            update share_pages set excluded_material_ids = excluded_material_ids || array[:added]::uuid[],
                                                   status = case when :none then 'ended' else status end,
                                                   end_reason = case when :none then :reason else end_reason end,
                                                   ended_at = case when :none then :now else ended_at end
                            where id = :id
                            """)
                    .param("added", added).param("none", none).param("reason", EndReason.NO_PUBLIC_MATERIALS.code())
                    .param("now", Timestamp.from(clock.instant())).param("id", row.id()).update();
        }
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

    /** updatedAt: 지금 버전을 만든 시각. content: 받는 사람에게 지금 보이는 항목만 */
    record Active(UUID accountId, int version, Instant updatedAt, Content content) implements Opened {
    }

    /** 지금 보이는 내용: 제외·보류한 자료의 항목을 뺀다. 항목이 하나도 없으면 전부 보류다(전부 제외면 공유가 끝났다). */
    Opened open(String token) {
        var found = rows("s.token = :token", Map.of("token", token), false);
        if (found.isEmpty()) return new Missing();
        var row = found.getFirst();
        var account = db.sql("select status from accounts where id = :id").param("id", row.accountId())
                .query(String.class).single();
        if (!row.status().equals("active") || !account.equals("active")) return new Ended();
        return new Active(row.accountId(), row.version(), row.updatedAt(), row.visible());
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

    /**
     * 고른 자료로 공개 내용을 만든다. 연결되지 않았거나, 확인이 필요하거나, 이 공유에서 제외한 자료·보완 사진은 고를 수 없다.
     * 지도 정보를 고르면 대상의 지금 위치를 넣는다(숨긴 지도 정보·숨긴 자료에서 나온 자동 위치는 넣지 않는다).
     */
    private Content content(CurrentAccount account, UUID targetId, Selection selection, Set<UUID> excluded,
                            Set<UUID> hiddenMaps) {
        var target = targets.detail(account, targetId);
        var ids = selection.materialIds() == null ? List.<UUID>of() : selection.materialIds();
        var linked = target.materials().stream().map(MaterialService.Summary::id).toList();
        var checking = checking(account, targetId);
        var supplements = supplements(account);
        if (ids.isEmpty() || new HashSet<>(ids).size() != ids.size() || !linked.containsAll(ids)
                || ids.stream().anyMatch(id -> checking.contains(id) || excluded.contains(id)
                || supplements.contains(id))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "share_invalid");
        }
        // 고른 순서와 상관없이 대상 상세의 자료 순서(최근 저장순)로 둔다. 같은 선택이면 같은 지문이 나온다.
        var entries = new ArrayList<Entry>();
        for (var id : linked) {
            if (!ids.contains(id)) continue;
            entries.add(entry("e" + (entries.size() + 1), materials.get(account, id), targetId, selection.includeAi()));
        }
        var unshown = new HashSet<>(checking);
        unshown.addAll(excluded);
        return header(target, selection.includeAi(), selection.includeMemo(), selection.includesMap(),
                selection.includesMap() ? currentMap(account, targetId) : null, unshown, hiddenMaps)
                .withEntries(entries);
    }

    /**
     * 대상 이름·종류(와 메모·지도 정보): 아직 확인 중이거나 이 공유에서 제외한 자료만 근거인 값과 숨긴 지도 정보는 버전에 넣지 않는다.
     * 갱신이 보류 목록을 비워도 그 값이 다시 보이지 않게 한다.
     */
    private static Content header(TargetService.Detail target, boolean includeAi, boolean includeMemo,
                                  boolean includeMap, SharedMap map, Set<UUID> unshown, Set<UUID> hiddenMaps) {
        return new Content(target.name(), kinds(target), includeAi, includeMemo, includeMemo ? target.memo() : null,
                List.of(), evidence(target.names()), evidence(target.kinds()), includeMap, map)
                .visible(unshown, hiddenMaps);
    }

    /** 대상의 지금 위치(지도 정보가 없으면 null) */
    private SharedMap currentMap(CurrentAccount account, UUID targetId) {
        var m = maps.read(account, targetId).current();
        return m == null ? null : new SharedMap(m.id(), m.kind(), webUrl(m.url()), m.lat(), m.lng(), m.placeName(),
                m.address(), m.regionText(), m.sourceMaterialId());
    }

    /** 값마다 근거 자료(정렬해 같은 내용이면 같은 지문). 사용자가 쓴 값은 근거 자료 없이 둔다. */
    private static List<Evidenced> evidence(TargetService.Field field) {
        return field.values().stream().map(v -> new Evidenced(v.value(),
                v.sources().stream().anyMatch(s -> "user".equals(s.basis())) ? List.of()
                        : v.sources().stream().map(TargetService.Source::materialId).distinct().sorted().toList()))
                .toList();
    }

    private static List<String> kinds(TargetService.Detail target) {
        return target.kinds().values().stream().map(TargetService.SourcedValue::value).toList();
    }

    /** 공유한 뒤 보관함에서 바뀐 것. 제외한 자료·확인 중인 자료는 넣을 수 없어 세지 않는다. 넣지 않은 메모의 변경도 세지 않는다. */
    private List<Change> changes(CurrentAccount account, UUID targetId, Row row) {
        var target = targets.detail(account, targetId);
        var checking = checking(account, targetId);
        var c = row.content();
        var changes = new ArrayList<Change>();
        var supplements = supplements(account);
        for (var m : target.materials()) {
            if (row.excluded().contains(m.id()) || checking.contains(m.id()) || supplements.contains(m.id())) continue;
            var shared = c.entries().stream().filter(e -> e.materialId().equals(m.id())).findFirst();
            if (shared.isEmpty()) changes.add(new Change("added", m.id()));
            else if (row.held().contains(m.id())) changes.add(new Change("released", m.id()));
            else if (!shared.get().equals(entry(shared.get().id(), materials.get(account, m.id()), targetId,
                    c.includeAi()))) {
                changes.add(new Change("updated", m.id()));
            }
        }
        if (c.includeMemo() && !Objects.equals(c.memo(), target.memo())) changes.add(new Change("memo", null));
        var unshown = new HashSet<>(checking);
        unshown.addAll(row.excluded());
        // 받는 사람이 지금 보는 이름·종류와 견준다(제외·보류로 이미 숨은 값은 바뀐 내용이 아니다).
        var shown = row.visible();
        var now = header(target, c.includeAi(), c.includeMemo(), c.includeMap(),
                c.includeMap() ? currentMap(account, targetId) : null, unshown, row.hiddenMaps());
        if (!Objects.equals(shown.targetName(), now.targetName()) || !shown.kinds().equals(now.kinds())) {
            changes.add(new Change("target", null));
        }
        if (!Objects.equals(shown.map(), now.map())) changes.add(new Change("map", null));
        return changes;
    }

    /** 공유자에게 보이는 페이지: 받는 사람이 지금 보는 내용과 공개 보류한 항목 */
    private static Page page(Row row, String baseUrl, List<Change> changes) {
        var held = row.content().entries().stream()
                .filter(e -> row.held().contains(e.materialId()) && !row.excluded().contains(e.materialId())).toList();
        var map = row.content().map();
        return new Page(url(baseUrl, row.token()), row.createdAt(), row.updatedAt(), row.visible(), held, changes,
                map != null && row.hiddenMaps().contains(map.id()));
    }

    private record Row(UUID id, UUID accountId, UUID targetId, String token, String status, int version,
                       Instant createdAt, Instant updatedAt, Content content, Set<UUID> excluded, Set<UUID> held,
                       Set<UUID> hiddenMaps) {

        /** 받는 사람에게 지금 보이는 내용(제외·보류·지도 숨김은 버전과 따로 바로 적용한다) */
        Content visible() {
            var hidden = new HashSet<>(excluded);
            hidden.addAll(held);
            return content.visible(hidden, hiddenMaps);
        }
    }

    private Optional<Row> active(UUID accountId, UUID targetId, boolean lock) {
        return rows("s.account_id = :account and s.target_id = :target and s.status = 'active'",
                Map.of("account", accountId, "target", targetId), lock).stream().findFirst();
    }

    /** 고른 자료 중 하나라도 담은 활성 공유(targetId가 null이면 계정 전체) */
    private List<Row> containing(UUID accountId, UUID targetId, Set<UUID> materialIds, boolean lock) {
        var params = new HashMap<String, Object>(Map.of("account", accountId, "ids", materialIds));
        if (targetId != null) params.put("target", targetId);
        return rows("s.account_id = :account and s.status = 'active'" + (targetId == null ? "" : " and s.target_id = :target")
                + " and exists (select 1 from jsonb_array_elements(s.content -> 'entries') e"
                + " where (e ->> 'materialId')::uuid in (:ids))", params, lock);
    }

    /** 조건만 다른 세 조회(활성 하나·자료를 담은 공유·토큰)가 같은 열과 행 변환을 쓴다. lock: 제약을 바꾸는 경로끼리 겹치지 않게 행을 잠근다(ID 순서). */
    private List<Row> rows(String where, Map<String, ?> params, boolean lock) {
        return db.sql("""
                        select s.id, s.account_id, s.target_id, s.token, s.status, s.content_version, s.created_at,
                               s.updated_at, s.content::text as content, s.excluded_material_ids, s.held_material_ids,
                               s.hidden_map_ids
                        from share_pages s
                        """ + "where " + where + " order by s.id" + (lock ? " for update" : ""))
                .params(params).query(ShareService::row).list();
    }

    private static Row row(ResultSet rs, int n) throws SQLException {
        return new Row(rs.getObject("id", UUID.class), rs.getObject("account_id", UUID.class),
                rs.getObject("target_id", UUID.class), rs.getString("token"), rs.getString("status"),
                rs.getInt("content_version"), rs.getTimestamp("created_at").toInstant(),
                rs.getTimestamp("updated_at").toInstant(), parse(rs.getString("content")),
                uuids(rs.getArray("excluded_material_ids")), uuids(rs.getArray("held_material_ids")),
                uuids(rs.getArray("hidden_map_ids")));
    }

    private static Set<UUID> uuids(Array array) throws SQLException {
        return Set.copyOf(Arrays.asList((UUID[]) array.getArray()));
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

    /** 보완 사진(#59): 다른 자료의 항목을 알아보려고 찍은 사진이라 공유에 넣지 않는다(고를 수 없고 바뀐 내용도 아니다). */
    private Set<UUID> supplements(CurrentAccount account) {
        return new HashSet<>(db.sql("""
                        select id from materials where account_id = :account and supplement_for_item_id is not null
                        """)
                .param("account", account.id()).query(UUID.class).list());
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
