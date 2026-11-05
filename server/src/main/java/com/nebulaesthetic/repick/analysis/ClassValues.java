package com.nebulaesthetic.repick.analysis;

import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.sql.Timestamp;
import java.time.Clock;
import java.util.Locale;
import java.util.UUID;

/**
 * 분류값(종류·주제·지역)을 보관함마다 하나씩 둔다. 같은 기준의 같은 정규화 이름이면 기존 값을 쓴다.
 * 지역은 시·도/시·군·구 목록으로 읽어 확인한 수준까지만 만들고, 목록에 없는 지역 글은 상위 없는 값으로 둔다.
 * AI 값은 띄어쓰기만 다르거나 매우 비슷한(pg_trgm) AI 값에 합친다. 사용자가 만든 값에는 비슷하다는 이유로 합치지 않는다.
 */
@Component
public class ClassValues {

    /** AI 값끼리 합칠 만큼 ‘매우 높은’ 유사도(pg_trgm similarity) */
    static final double MERGE_SIMILARITY = 0.8;

    private final JdbcClient db;
    private final Clock clock;

    ClassValues(JdbcClient db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    /** 이름 정규화: 전각 영숫자·기호와 전각 공백을 반각으로, 공백을 하나로, 소문자로 */
    public static String norm(String name) {
        var half = new StringBuilder(name.length());
        name.codePoints().forEach(c -> half.appendCodePoint(
                c >= 0xFF01 && c <= 0xFF5E ? c - 0xFEE0 : c == 0x3000 ? ' ' : c));
        return half.toString().strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
    }

    /** AI 분류 값 하나를 분류값 ID로 바꾼다(없으면 만든다). */
    public UUID resolve(UUID accountId, String axis, String value) {
        return resolve(accountId, axis, value, "ai");
    }

    /** 사용자가 고른·입력한 분류 값. 정규화 이름이 같은 값만 같은 값으로 본다. */
    public UUID resolveUser(UUID accountId, String axis, String value) {
        return resolve(accountId, axis, value, "user");
    }

    private UUID resolve(UUID accountId, String axis, String value, String by) {
        if ("region".equals(axis)) {
            var region = Regions.parse(value);
            if (region != null) {
                var sido = upsert(accountId, axis, null, region.sido(), by);
                return region.sigungu() == null ? sido : upsert(accountId, axis, sido, region.sigungu(), by);
            }
        }
        return upsert(accountId, axis, null, value.strip(), by);
    }

    private UUID upsert(UUID accountId, String axis, UUID parentId, String name, String by) {
        var norm = norm(name);
        if (by.equals("ai")) {
            var similar = db.sql("""
                            select id from class_values
                            where account_id = :account and axis = :axis and parent_id is not distinct from :parent
                              and created_by = 'ai' and name_norm <> :norm
                              and (replace(name_norm, ' ', '') = replace(:norm, ' ', '')
                                   or similarity(name_norm, :norm) >= :similarity)
                            order by similarity(name_norm, :norm) desc, created_at limit 1
                            """)
                    .param("account", accountId).param("axis", axis).param("parent", parentId).param("norm", norm)
                    .param("similarity", MERGE_SIMILARITY).query(UUID.class).optional();
            // 정확히 같은 이름이 있으면 그 값을 쓴다(아래). 없을 때만 비슷한 AI 값에 합친다.
            if (similar.isPresent() && !exists(accountId, axis, parentId, norm)) return similar.get();
        }
        db.sql("""
                        insert into class_values (id, account_id, axis, name, name_norm, parent_id, created_by, created_at)
                        values (:id, :account, :axis, :name, :norm, :parent, :by, :now)
                        on conflict do nothing
                        """)
                .param("id", UUID.randomUUID()).param("account", accountId).param("axis", axis).param("name", name)
                .param("norm", norm).param("parent", parentId).param("by", by)
                .param("now", Timestamp.from(clock.instant())).update();
        return find(accountId, axis, parentId, norm);
    }

    private boolean exists(UUID accountId, String axis, UUID parentId, String norm) {
        return db.sql("""
                        select count(*) from class_values
                        where account_id = :account and axis = :axis and parent_id is not distinct from :parent
                          and name_norm = :norm
                        """)
                .param("account", accountId).param("axis", axis).param("parent", parentId).param("norm", norm)
                .query(Long.class).single() > 0;
    }

    private UUID find(UUID accountId, String axis, UUID parentId, String norm) {
        return db.sql("""
                        select id from class_values
                        where account_id = :account and axis = :axis and parent_id is not distinct from :parent
                          and name_norm = :norm
                        """)
                .param("account", accountId).param("axis", axis).param("parent", parentId).param("norm", norm)
                .query(UUID.class).single();
    }
}
