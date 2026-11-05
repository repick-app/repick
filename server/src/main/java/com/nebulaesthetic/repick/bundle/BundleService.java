package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.sql.Timestamp;
import java.time.Clock;
import java.time.Instant;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;

/**
 * 묶음: 이름만으로 만들고 자료를 직접 담고 뺀다. 같은 대상의 다른 자료를 따라 담지 않는다(고른 자료만).
 * 묶음에서 빼거나 묶음을 지워도 자료와 대상 연결, 다른 묶음은 그대로다.
 */
@Service
public class BundleService {

    private static final int MAX_NAME = 100;
    /** 한 번에 담거나 뺄 수 있는 자료 수(자료 삭제·보관함 목록 한 번 분량과 같다) */
    private static final int MAX_IDS = 200;

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final Clock clock;
    private final MaterialService materials;
    private final SuggestionRules suggestions;

    BundleService(JdbcClient db, TransactionTemplate tx, Clock clock, MaterialService materials,
                  SuggestionRules suggestions) {
        this.db = db;
        this.tx = tx;
        this.clock = clock;
        this.materials = materials;
        this.suggestions = suggestions;
    }

    /** thumbnailMaterialIds: 썸네일이 있는 최근 담은 자료(최대 3개) */
    public record Card(UUID id, String name, long materialCount, int openCount, Instant lastOpenedAt,
                       Instant lastAddedAt, List<UUID> thumbnailMaterialIds) {
    }

    public record BundleList(List<Card> bundles) {
    }

    public record Created(UUID id) {
    }

    /** 묶음 속 자료는 최근 저장순 */
    public record Detail(UUID id, String name, String origin, List<MaterialService.Summary> materials) {
    }

    /** ‘묶음에 담기’에서 고를 묶음. alreadyIn: 고른 자료 중 이미 이 묶음에 있는 수 */
    public record Choice(UUID id, String name, long materialCount, long alreadyIn) {
    }

    /** count: 고른 자료 중 이 계정에서 찾은 수(보내지 못한 자료·지운 자료는 세지 않는다) */
    public record Choices(int count, List<Choice> bundles) {
    }

    public record Added(int added) {
    }

    private record Row(UUID id, String name, String origin) {
    }

    public record Ref(UUID id, String name) {
    }

    public record Refs(List<Ref> bundles) {
    }

    /** 마지막 열람순(열지 않은 묶음은 만든 시각으로 센다) */
    // shortcut: 묶음 수 상한·페이지가 없다. 묶음이 수백 개를 넘으면 페이지로 나눈다.
    public BundleList list(CurrentAccount account) {
        return new BundleList(db.sql("""
                        select b.id, b.name, count(bm.material_id) as material_count, b.open_count,
                               b.last_opened_at, max(bm.added_at) as last_added_at,
                               array(select t.material_id from bundle_materials t join materials m on m.id = t.material_id
                                     where t.bundle_id = b.id and m.thumbnail_key is not null
                                     order by t.added_at desc, t.material_id limit 3) as thumbnail_material_ids
                        from bundles b
                        left join bundle_materials bm on bm.bundle_id = b.id
                        where b.account_id = :account
                        group by b.id
                        order by coalesce(b.last_opened_at, b.created_at) desc, b.id
                        """)
                .param("account", account.id())
                .query((rs, n) -> new Card(rs.getObject("id", UUID.class), rs.getString("name"),
                        rs.getLong("material_count"), rs.getInt("open_count"), instant(rs.getTimestamp("last_opened_at")),
                        instant(rs.getTimestamp("last_added_at")), uuids(rs.getArray("thumbnail_material_ids"))))
                .list());
    }

    /** 이름만으로 만든다. 고른 자료가 있으면 같은 트랜잭션에서 담는다(‘묶음에 담기’의 새 묶음). */
    public Created create(CurrentAccount account, String name, List<UUID> materialIds) {
        return create(account, name, materialIds, "manual");
    }

    /** origin: manual(직접) · suggestion(목적 질문 검토). 자료의 추가 출처도 같다. */
    Created create(CurrentAccount account, String name, List<UUID> materialIds, String origin) {
        var clean = name(name);
        var id = UUID.randomUUID();
        tx.executeWithoutResult(status -> {
            db.sql("""
                            insert into bundles (id, account_id, name, origin, created_at)
                            values (:id, :account, :name, :origin, :now)
                            """)
                    .param("id", id).param("account", account.id()).param("name", clean).param("origin", origin)
                    .param("now", now()).update();
            if (materialIds != null && !materialIds.isEmpty()) insert(account, id, ids(materialIds), origin);
        });
        return new Created(id);
    }

    // shortcut: 담긴 자료를 모두 돌려준다(보관함 목록처럼 200개로 자르지 않는다). 묶음이 커지면 페이지로 나눈다.
    public Detail detail(CurrentAccount account, UUID id) {
        var row = row(account, id);
        var ids = db.sql("select material_id from bundle_materials where bundle_id = :id")
                .param("id", id).query(UUID.class).list();
        return new Detail(row.id(), row.name(), row.origin(), materials.summaries(account, ids));
    }

    public Choices choices(CurrentAccount account, List<UUID> materialIds) {
        var found = owned(account, ids(materialIds));
        var list = db.sql("""
                        select b.id, b.name, count(bm.material_id) as material_count,
                               count(bm.material_id) filter (where bm.material_id in (:ids)) as already_in
                        from bundles b left join bundle_materials bm on bm.bundle_id = b.id
                        where b.account_id = :account
                        group by b.id
                        order by coalesce(b.last_opened_at, b.created_at) desc, b.id
                        """)
                // 빈 목록이면 in ()가 문법 오류라 없는 ID 하나로 채운다.
                .param("account", account.id()).param("ids", found.isEmpty() ? Set.of(new UUID(0, 0)) : found)
                .query(Choice.class).list();
        return new Choices(found.size(), list);
    }

    /** 고른 자료만 담는다. 이미 있는 자료·다른 계정의 자료·없는 자료는 건너뛴다. 담은 수를 돌려준다. */
    public Added add(CurrentAccount account, UUID id, List<UUID> materialIds) {
        return add(account, id, materialIds, "manual");
    }

    /** via: manual(직접) · suggestion(추가 후보) */
    Added add(CurrentAccount account, UUID id, List<UUID> materialIds, String via) {
        var request = ids(materialIds);
        return tx.execute(status -> {
            row(account, id);
            return new Added(insert(account, id, request, via));
        });
    }

    public void rename(CurrentAccount account, UUID id, String name) {
        var clean = name(name);
        if (db.sql("update bundles set name = :name where account_id = :account and id = :id")
                .param("name", clean).param("account", account.id()).param("id", id).update() == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "bundle_not_found");
        }
    }

    /**
     * 이 묶음에서만 뺀다. 자료·다른 묶음·대상 연결은 그대로다. 이미 빠진 자료는 건너뛴다.
     * 뺀 자료는 같은 근거로 이 묶음의 추가 후보에 다시 나오지 않는다(억제 기록).
     */
    public void remove(CurrentAccount account, UUID id, List<UUID> materialIds) {
        var request = ids(materialIds);
        tx.executeWithoutResult(status -> {
            row(account, id);
            var removed = Set.copyOf(db.sql("""
                            delete from bundle_materials where bundle_id = :id and material_id in (:ids) returning material_id
                            """)
                    .param("id", id).param("ids", request).query(UUID.class).list());
            if (!removed.isEmpty()) suggestions.suppressRemoved(account.id(), id, removed);
        });
    }

    /**
     * 묶음만 지운다(담긴 관계는 외래키로 함께). 자료는 보관함에 남는다.
     * 이 묶음의 단서로 묻는 목적 질문은 같은 근거로 다시 나오지 않는다(억제 기록).
     */
    public void delete(CurrentAccount account, UUID id) {
        tx.executeWithoutResult(status -> {
            row(account, id);
            suggestions.suppressDeleted(account.id(), id);
            db.sql("delete from bundles where account_id = :account and id = :id")
                    .param("account", account.id()).param("id", id).update();
        });
    }

    /** 묶음 상세를 연 기록: 묶음 탭 마지막 열람순과 홈 ‘자주 여는 묶음’에 쓴다. */
    public void opened(CurrentAccount account, UUID id) {
        if (db.sql("""
                        update bundles set open_count = open_count + 1, last_opened_at = :now
                        where account_id = :account and id = :id
                        """)
                .param("now", now()).param("account", account.id()).param("id", id).update() == 0) {
            throw new ApiException(HttpStatus.NOT_FOUND, "bundle_not_found");
        }
    }

    /** 이 자료가 들어 있는 묶음(이름순) */
    public Refs of(CurrentAccount account, Set<UUID> materialIds) {
        return new Refs(db.sql("""
                        select distinct b.id, b.name from bundles b join bundle_materials bm on bm.bundle_id = b.id
                        where b.account_id = :account and bm.material_id in (:ids)
                        order by b.name, b.id
                        """)
                .param("account", account.id()).param("ids", materialIds).query(Ref.class).list());
    }

    private int insert(CurrentAccount account, UUID bundle, Set<UUID> materialIds, String via) {
        return db.sql("""
                        insert into bundle_materials (account_id, bundle_id, material_id, added_via, added_at)
                        select :account, :bundle, m.id, :via, :now from materials m
                        where m.account_id = :account and m.id in (:ids)
                        on conflict (bundle_id, material_id) do nothing
                        """)
                .param("account", account.id()).param("bundle", bundle).param("ids", materialIds)
                .param("via", via).param("now", now()).update();
    }

    private Set<UUID> owned(CurrentAccount account, Set<UUID> ids) {
        return Set.copyOf(db.sql("select id from materials where account_id = :account and id in (:ids)")
                .param("account", account.id()).param("ids", ids).query(UUID.class).list());
    }

    private Row row(CurrentAccount account, UUID id) {
        return db.sql("select id, name, origin from bundles where account_id = :account and id = :id")
                .param("account", account.id()).param("id", id).query(Row.class).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "bundle_not_found"));
    }

    static Set<UUID> ids(List<UUID> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > MAX_IDS || ids.stream().anyMatch(Objects::isNull)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "bundle_invalid");
        }
        return new LinkedHashSet<>(ids);
    }

    private static String name(String name) {
        var clean = name == null ? "" : name.strip();
        if (clean.isEmpty() || clean.length() > MAX_NAME) throw new ApiException(HttpStatus.BAD_REQUEST, "bundle_invalid");
        return clean;
    }

    private Timestamp now() {
        return Timestamp.from(clock.instant());
    }

    private static Instant instant(Timestamp t) {
        return t == null ? null : t.toInstant();
    }

    private static List<UUID> uuids(java.sql.Array array) throws java.sql.SQLException {
        return array == null ? List.of() : List.of((UUID[]) array.getArray());
    }
}
