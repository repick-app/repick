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
 *
 * shortcut: 정규화는 공백 정리·소문자만 한다. pg_trgm 유사도로 비슷한 값을 합치는 규칙은 정리 수정 티켓에서 다듬는다.
 */
@Component
public class ClassValues {

    private final JdbcClient db;
    private final Clock clock;

    ClassValues(JdbcClient db, Clock clock) {
        this.db = db;
        this.clock = clock;
    }

    /** AI 분류 값 하나를 분류값 ID로 바꾼다(없으면 만든다). */
    public UUID resolve(UUID accountId, String axis, String value) {
        if ("region".equals(axis)) {
            var region = Regions.parse(value);
            if (region != null) {
                var sido = upsert(accountId, axis, null, region.sido());
                return region.sigungu() == null ? sido : upsert(accountId, axis, sido, region.sigungu());
            }
        }
        return upsert(accountId, axis, null, value.strip());
    }

    private UUID upsert(UUID accountId, String axis, UUID parentId, String name) {
        var norm = name.strip().replaceAll("\\s+", " ").toLowerCase(Locale.ROOT);
        db.sql("""
                        insert into class_values (id, account_id, axis, name, name_norm, parent_id, created_by, created_at)
                        values (:id, :account, :axis, :name, :norm, :parent, 'ai', :now)
                        on conflict do nothing
                        """)
                .param("id", UUID.randomUUID()).param("account", accountId).param("axis", axis).param("name", name)
                .param("norm", norm).param("parent", parentId).param("now", Timestamp.from(clock.instant()))
                .update();
        return db.sql("""
                        select id from class_values
                        where account_id = :account and axis = :axis and parent_id is not distinct from :parent
                          and name_norm = :norm
                        """)
                .param("account", accountId).param("axis", axis).param("parent", parentId).param("norm", norm)
                .query(UUID.class).single();
    }
}
