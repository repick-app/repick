package com.nebulaesthetic.repick.map;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.net.URI;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.Comparator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.regex.Pattern;

/**
 * 장소 대상의 지도 정보. 대상마다 지금 위치(current)는 하나이고, 근거 수준에 따라 종류가 다르다:
 * 원본·사용자 제공 네이버 지도 링크 → map_link, 좌표 → coordinate, 이름·지역·주소만 → search_clue.
 * 이름 일치·검색 결과로는 map_link를 만들지 않고, 업체 ID URL을 만들어 내지 않는다(#17 조사).
 *
 * <p>자동 값은 지금 위치보다 근거가 강할 때만 바꾼다. 사용자 값은 덮지 않는다. 새 근거가 다른 지점을 가리키면
 * 충돌(conflict)로 남겨 ‘위치 정보 충돌’ 할 일이 되고, ‘지금 위치 유지’(dismissed)한 같은 값은 다시 묻지 않는다.
 */
@Service
public class MapInfos {

    /** 원본에서 지도 링크로 보는 주소: 네이버 지도 웹(map.naver.com과 그 하위 도메인)만. */
    private static final Pattern MAP_URL = Pattern.compile(
            "https?://(?:[a-z0-9-]+\\.)*map\\.naver\\.com(?:/[^\\s\"'<>()\\[\\]]*)?", Pattern.CASE_INSENSITIVE);
    private static final Pattern COORDINATE = Pattern.compile("^\\s*(-?\\d{1,2}(?:\\.\\d+)?)\\s*,\\s*(-?\\d{1,3}(?:\\.\\d+)?)\\s*$");
    private static final Set<String> USER_HOSTS = Set.of("map.naver.com", "naver.me");
    private static final Set<String> KINDS = Set.of("map_link", "coordinate", "search_clue");
    private static final ObjectMapper JSON = new ObjectMapper();
    private static final Set<String> EVENTS = Set.of("open_app", "open_web", "search", "copy", "open_failed");
    static final int MAX_TEXT = 500;

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final ApplicationEventPublisher events;

    MapInfos(JdbcClient db, TransactionTemplate tx, Clock clock, ApplicationEventPublisher events) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.events = events;
    }

    /**
     * 지도 정보 오류 확정: 사용자가 지금 위치를 다른 값으로 고쳤거나 위치 정보 충돌에서 새 위치로 바꿨다(mapId는 잘못된 것으로 본 지금 위치).
     * 바꾸는 곳이 트랜잭션 안에서 내고, 공유가 같은 트랜잭션에서 그 지도 정보를 숨긴다.
     */
    public record WrongConfirmed(UUID accountId, UUID targetId, UUID mapId) {
    }

    /** evidence: 자동 값의 근거(map_url 원본 지도 링크 / address 원본 주소 / name 이름·지역만), 사용자 값은 null */
    public record MapInfo(UUID id, String kind, String url, Double lat, Double lng, String placeName, String address,
                          String regionText, String origin, String evidence, UUID sourceMaterialId,
                          Instant createdAt) {
    }

    /** current: 지금 위치(없으면 null), conflicts: 지금 위치와 다른 새 근거(사용자가 정할 때까지 지금 위치를 쓴다) */
    public record TargetMap(String targetType, MapInfo current, List<MapInfo> conflicts) {
    }

    private static final String COLUMNS = """
            id, kind, url, lat, lng, place_name, address, region_text, origin, evidence ->> 'from' as evidence,
            source_material_id, created_at
            """;

    public TargetMap read(CurrentAccount account, UUID targetId) {
        var type = db.sql("select target_type from targets where account_id = :account and id = :id")
                .param("account", account.id()).param("id", targetId).query(String.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "target_not_found"));
        var rows = db.sql("select " + COLUMNS + ", state from map_infos where target_id = :id"
                        + " and state in ('current', 'conflict') order by created_at, id")
                .param("id", targetId).query((rs, n) -> new Stated(row(rs), rs.getString("state"))).list();
        return new TargetMap(type,
                rows.stream().filter(r -> r.state().equals("current")).map(Stated::info).findFirst().orElse(null),
                rows.stream().filter(r -> r.state().equals("conflict")).map(Stated::info).toList());
    }

    private record Stated(MapInfo info, String state) {
    }

    /** 지울 자료에서 나온 자동 지금 위치가 있는 대상(삭제 미리보기의 ‘지도 정보’ 영향) */
    public Set<UUID> locationFrom(CurrentAccount account, Set<UUID> materialIds) {
        return Set.copyOf(db.sql("""
                        select target_id from map_infos where account_id = :account and origin = 'auto'
                          and state = 'current' and source_material_id in (:ids)
                        """)
                .param("account", account.id()).param("ids", materialIds).query(UUID.class).list());
    }

    /** 계정의 대상 행을 잠근다(같은 대상의 지도 정보 변경끼리 겹치지 않게). 없으면 target_not_found. */
    private void lockTarget(UUID accountId, UUID targetId) {
        db.sql("select id from targets where account_id = :account and id = :id for update")
                .param("account", accountId).param("id", targetId).query(UUID.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "target_not_found"));
    }

    private static final String EXISTING = """
            select id, kind, url, lat, lng, place_name, address, region_text, origin, state from map_infos
            """;

    private static MapInfo row(java.sql.ResultSet rs) throws java.sql.SQLException {
        return new MapInfo(rs.getObject("id", UUID.class), rs.getString("kind"), rs.getString("url"),
                (Double) rs.getObject("lat"), (Double) rs.getObject("lng"), rs.getString("place_name"),
                rs.getString("address"), rs.getString("region_text"), rs.getString("origin"),
                rs.getString("evidence"), rs.getObject("source_material_id", UUID.class),
                rs.getTimestamp("created_at").toInstant());
    }

    /** 새 위치 후보(아직 저장하지 않음) */
    record Candidate(String kind, String url, Double lat, Double lng, String placeName, String address,
                     String regionText, String evidence) {

        /** 근거 수준: 지도 링크 > 좌표 > 주소 > 이름·지역만 */
        int rank() {
            return switch (kind) {
                case "map_link" -> 3;
                case "coordinate" -> 2;
                default -> address == null ? 0 : 1;
            };
        }
    }

    private record Existing(UUID id, String kind, String url, Double lat, Double lng, String placeName,
                            String address, String regionText, String origin, String state) {
        Candidate candidate() {
            return new Candidate(kind, url, lat, lng, placeName, address, regionText, null);
        }
    }

    private record PlaceItem(UUID targetId, String fingerprint, String name, String address, String region) {
    }

    private record Source(String textBody, String url, String memo, String linkBody, String sourceUrl,
                          long placeItems) {
    }

    /**
     * 정리·연결을 마친 자료에서 그 자료의 항목이 연결된 장소 대상의 지도 정보를 정한다. 자료에 장소 항목이 하나뿐이고
     * 원본(글·링크·메모·링크 본문·읽은 출처 URL)에 네이버 지도 링크가 하나뿐일 때만 지도 링크로 본다.
     * 아니면 원본에서 읽은 주소·이름·지역으로 검색 단서를 만든다. 연결 판단에는 쓰지 않는다.
     * shortcut: 링크를 열어 그 장소를 가리키는지 보지 않고 ‘자료에 장소 하나·링크 하나’로만 잇는다, 다른 장소의 링크가 섞인 자료가 문제되면 링크의 주소·이름과 견준다.
     * shortcut: 사용자가 직접 연결한 항목(연결 결정 API)은 다음 정리 때 반영된다, 바로 필요하면 연결 결정에서도 부른다.
     */
    public void fromMaterial(UUID accountId, UUID materialId) {
        tx.executeWithoutResult(status -> {
            var source = db.sql("""
                            select m.text_body, m.url, m.memo, m.link_body,
                                   (select value_text from info_values where material_id = m.id and item_id is null
                                      and field = 'source_url' and state = 'current' limit 1) as source_url,
                                   (select count(*) from info_values where material_id = m.id and field = 'target_type'
                                      and value_text = 'place' and state = 'current') as place_items
                            from materials m where m.account_id = :account and m.id = :material
                            """)
                    .param("account", accountId).param("material", materialId).query(Source.class).optional();
            if (source.isEmpty()) return;
            var items = db.sql("""
                            select l.target_id, i.input_fingerprint as fingerprint,
                                   (select value_text from info_values where item_id = i.id and field = 'target_name'
                                      and state = 'current' limit 1) as name,
                                   (select value_text from info_values where item_id = i.id and field = 'attribute'
                                      and key = '주소' and basis in ('original', 'user') and state = 'current'
                                    order by created_at limit 1) as address,
                                   (select value_text from info_values where material_id = i.material_id
                                      and (item_id = i.id or item_id is null) and field = 'classification'
                                      and key = 'region' and state = 'current' order by created_at limit 1) as region
                            from items i
                            join item_links l on l.item_id = i.id and l.status = 'linked'
                            join targets t on t.id = l.target_id and t.target_type = 'place'
                            where i.material_id = :material
                            order by i.mention_no
                            """)
                    .param("material", materialId).query(PlaceItem.class).list();
            var links = mapUrls(source.get());
            var now = Timestamp.from(clock.instant());
            // 대상 행을 id 순서로 잠근다(자료 삭제와 같은 순서). UUID.compareTo는 부호 있는 비교라 PostgreSQL 순서와 같은 문자열로 정렬한다.
            for (var item : items.stream().sorted(Comparator.comparing((PlaceItem i) -> i.targetId().toString())).toList()) {
                var link = links.size() == 1 && source.get().placeItems() == 1 ? links.iterator().next() : null;
                var candidate = link != null
                        ? new Candidate("map_link", link, null, null, item.name(), item.address(), item.region(), "map_url")
                        : new Candidate("search_clue", null, null, null, item.name(), item.address(), item.region(),
                        item.address() != null ? "address" : "name");
                if (candidate.kind().equals("search_clue")
                        && candidate.placeName() == null && candidate.address() == null && candidate.regionText() == null) {
                    continue;
                }
                offer(accountId, item.targetId(), materialId, item.fingerprint(), candidate, now);
            }
        });
    }

    private static Set<String> mapUrls(Source s) {
        var found = new LinkedHashSet<String>();
        for (var text : new String[]{s.url(), s.textBody(), s.memo(), s.linkBody(), s.sourceUrl()}) {
            if (text == null) continue;
            var m = MAP_URL.matcher(text);
            while (m.find()) found.add(m.group().replaceAll("[.,;:!?]+$", ""));
        }
        return found;
    }

    /**
     * 자동 후보 하나를 대상의 지도 정보에 반영한다. 이름·지역만 있는 단서는 지점을 가리키지 않아 지금 위치를 바꾸거나 묻지 않는다.
     * 다른 지점이면 충돌이다. 견줄 수 없으면(링크 대 주소 등) 더 강한 근거일 때만: 자동 값은 바꾸고, 사용자 값은 덮지 않고 묻는다.
     */
    private void offer(UUID accountId, UUID targetId, UUID materialId, String fingerprint, Candidate c, Timestamp now) {
        lockTarget(accountId, targetId);
        var rows = db.sql(EXISTING + "where target_id = :target").param("target", targetId).query(Existing.class)
                .list();
        // ‘지금 위치 유지’로 거른 값이나 이미 기다리는 충돌과 같은 값은 다시 묻지 않는다.
        if (rows.stream().anyMatch(r -> (r.state().equals("dismissed") || r.state().equals("conflict"))
                && sameValue(r.candidate(), c))) {
            return;
        }
        var current = rows.stream().filter(r -> r.state().equals("current")).findFirst().orElse(null);
        if (current == null) {
            insert(accountId, targetId, materialId, fingerprint, c, "current", now);
            return;
        }
        if (sameValue(current.candidate(), c) || c.rank() == 0) return;
        var spot = sameSpot(current.candidate(), c);
        var stronger = c.rank() > current.candidate().rank();
        var mine = current.origin().equals("user");
        if (spot == Boolean.FALSE || (spot == null && stronger && mine)) {
            insert(accountId, targetId, materialId, fingerprint, c, "conflict", now);
        } else if (stronger && !mine) {
            db.sql("update map_infos set state = 'superseded' where id = :id").param("id", current.id()).update();
            insert(accountId, targetId, materialId, fingerprint, c, "current", now);
        }
    }

    private void insert(UUID accountId, UUID targetId, UUID materialId, String fingerprint, Candidate c, String state,
                        Timestamp now) {
        db.sql("""
                        insert into map_infos (id, account_id, target_id, source_material_id, kind, url, lat, lng,
                                               place_name, address, region_text, origin, state, input_fingerprint,
                                               evidence, created_at)
                        values (:id, :account, :target, :material, :kind, :url, :lat, :lng, :name, :address, :region,
                                :origin, :state, :fingerprint, cast(:evidence as jsonb), :now)
                        """)
                .param("id", UUID.randomUUID()).param("account", accountId).param("target", targetId)
                .param("material", materialId).param("kind", c.kind()).param("url", c.url()).param("lat", c.lat())
                .param("lng", c.lng()).param("name", c.placeName()).param("address", c.address())
                .param("region", c.regionText()).param("origin", fingerprint == null ? "user" : "auto")
                .param("state", state).param("fingerprint", fingerprint)
                .param("evidence", json(c.evidence() == null ? Map.of() : Map.of("from", c.evidence())))
                .param("now", now).update();
    }

    private static String norm(String s) {
        return s == null ? null : s.replaceAll("(?U)\\s+", "").toLowerCase(Locale.ROOT);
    }

    /** 같은 위치 값(종류와 링크·좌표·주소, 이름·지역)인가 */
    private static boolean sameValue(Candidate a, Candidate b) {
        return a.kind().equals(b.kind()) && Objects.equals(a.url(), b.url()) && Objects.equals(a.lat(), b.lat())
                && Objects.equals(a.lng(), b.lng()) && Objects.equals(norm(a.address()), norm(b.address()))
                && (a.rank() > 0 || (Objects.equals(norm(a.placeName()), norm(b.placeName()))
                && Objects.equals(norm(a.regionText()), norm(b.regionText()))));
    }

    /**
     * 같은 지점을 가리키는가: 둘 다 링크·주소·좌표가 있으면 견주고, 견줄 것이 없으면 null(알 수 없음).
     * 링크는 글자 그대로 견준다(단축 주소와 원래 주소는 다른 값으로 본다).
     */
    private static Boolean sameSpot(Candidate a, Candidate b) {
        if (a.url() != null && b.url() != null) return a.url().equals(b.url());
        if (a.address() != null && b.address() != null) return norm(a.address()).equals(norm(b.address()));
        if (a.lat() != null && b.lat() != null) return a.lat().equals(b.lat()) && a.lng().equals(b.lng());
        return null;
    }

    /**
     * 지도 정보 직접 추가·수정: 링크나 주소 하나로 저장한다(둘 다 주면 주소를 덧붙인 링크). 주소 칸에 ‘위도, 경도’를 넣으면 좌표다.
     * 사용자 값은 재분석이 덮지 않는다. 같은 지점의 기다리는 충돌은 함께 거둔다.
     */
    public TargetMap save(CurrentAccount account, UUID targetId, String link, String address) {
        var url = blankToNull(link);
        var text = blankToNull(address);
        if (url == null && text == null) throw new ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
        if ((url != null && (url.length() > MAX_TEXT || !userLink(url))) || (text != null && text.length() > MAX_TEXT)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
        }
        var coordinate = text == null || url != null ? null : COORDINATE.matcher(text);
        Double lat = null;
        Double lng = null;
        if (coordinate != null && coordinate.matches()) {
            lat = Double.valueOf(coordinate.group(1));
            lng = Double.valueOf(coordinate.group(2));
            if (Math.abs(lat) > 90 || Math.abs(lng) > 180) throw new ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
            text = null;
        }
        var kind = url != null ? "map_link" : lat != null ? "coordinate" : "search_clue";
        var finalLat = lat;
        var finalLng = lng;
        var finalText = text;
        tx.executeWithoutResult(status -> {
            lockTarget(account.id(), targetId);
            var name = db.sql("select name from target_summary where target_id = :id").param("id", targetId)
                    .query(String.class).optional().orElse(null);
            var c = new Candidate(kind, url, finalLat, finalLng, name, finalText, null, null);
            var conflicts = db.sql(EXISTING + "where target_id = :target and state = 'conflict'")
                    .param("target", targetId).query(Existing.class).list().stream()
                    .filter(r -> sameSpot(r.candidate(), c) == Boolean.TRUE).map(Existing::id).toList();
            if (!conflicts.isEmpty()) {
                db.sql("update map_infos set state = 'superseded' where id in (:ids)").param("ids", conflicts).update();
            }
            var current = db.sql(EXISTING + "where target_id = :target and state = 'current'")
                    .param("target", targetId).query(Existing.class).optional();
            db.sql("update map_infos set state = 'superseded' where target_id = :target and state = 'current'")
                    .param("target", targetId).update();
            insert(account.id(), targetId, null, null, c, "current", Timestamp.from(clock.instant()));
            // 같은 값을 다시 저장한 것은 고친 것이 아니다.
            current.filter(r -> !sameValue(r.candidate(), c))
                    .ifPresent(r -> events.publishEvent(new WrongConfirmed(account.id(), targetId, r.id())));
        });
        return read(account, targetId);
    }

    /** 사용자가 붙여 넣을 수 있는 지도 링크: https의 네이버 지도(map.naver.com과 하위 도메인)나 네이버 공유 단축 주소 */
    static boolean userLink(String url) {
        try {
            var uri = URI.create(url);
            var host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.ROOT);
            return "https".equalsIgnoreCase(uri.getScheme())
                    && USER_HOSTS.stream().anyMatch(h -> host.equals(h) || host.endsWith("." + h));
        } catch (IllegalArgumentException e) {
            return false;
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.strip();
    }

    /**
     * 위치 정보 충돌 정하기: keep(지금 위치 유지 — 같은 값은 다시 묻지 않음) / apply(새 위치로 바꾸기).
     * 지도 정보만 바뀌고 자료 연결은 그대로다. 응답은 activity_events(map_conflict)에 남긴다.
     */
    public TargetMap decide(CurrentAccount account, UUID targetId, UUID mapId, String decision) {
        if (!"keep".equals(decision) && !"apply".equals(decision)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
        }
        tx.executeWithoutResult(status -> {
            lockTarget(account.id(), targetId);
            var conflict = db.sql("select id from map_infos where id = :id and target_id = :target and state = 'conflict'")
                    .param("id", mapId).param("target", targetId).query(UUID.class).optional();
            if (conflict.isEmpty()) throw new ApiException(HttpStatus.NOT_FOUND, "map_not_found");
            if (decision.equals("apply")) {
                db.sql("select id from map_infos where target_id = :target and state = 'current'")
                        .param("target", targetId).query(UUID.class).optional()
                        .ifPresent(id -> events.publishEvent(new WrongConfirmed(account.id(), targetId, id)));
                db.sql("update map_infos set state = 'superseded' where target_id = :target and state = 'current'")
                        .param("target", targetId).update();
            }
            db.sql("update map_infos set state = :state where id = :id")
                    .param("state", decision.equals("apply") ? "current" : "dismissed").param("id", mapId).update();
            event(account.id(), "map_conflict", targetId, Map.of("decision", decision, "map_info_id", mapId.toString()));
        });
        return read(account, targetId);
    }

    /** 지도 열기·검색·복사 기록. 외부 이동의 시도일 뿐 위치를 확인한 것으로 기록하지 않는다. */
    public void record(CurrentAccount account, UUID targetId, String action, String kind) {
        if (targetId == null || !EVENTS.contains(action) || (kind != null && !KINDS.contains(kind))) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
        }
        db.sql("select id from targets where account_id = :account and id = :id")
                .param("account", account.id()).param("id", targetId).query(UUID.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "target_not_found"));
        event(account.id(), "map_" + action, targetId, kind == null ? Map.of() : Map.of("kind", kind));
    }

    private void event(UUID accountId, String type, UUID targetId, Map<String, String> payload) {
        db.sql("""
                        insert into activity_events (account_id, event_type, subject_id, payload, occurred_at)
                        values (:account, :type, :subject, cast(:payload as jsonb), :now)
                        """)
                .param("account", accountId).param("type", type).param("subject", targetId.toString())
                .param("payload", json(payload)).param("now", Timestamp.from(clock.instant())).update();
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }
}
