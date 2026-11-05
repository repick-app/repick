package com.nebulaesthetic.repick.linking;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.Locale;

/**
 * pg_trgm 후보 생성: 정규화한 ‘이름 + 구분 단위’를 연결된 항목들의 같은 글과 유사도로 비교해 대상별 최고 점수로 고른다.
 * shortcut: 별칭은 아직 없고 핵심 속성은 비교하지 않는다. 계정 안의 연결 항목을 모두 훑는다(인덱스 미사용).
 * 보관함이 커지면 이름 trgm 인덱스로 먼저 좁힌다.
 */
@Component
class TrigramLinkCandidates implements LinkCandidates {

    private final JdbcClient db;
    private final int limit;
    private final double minSimilarity;

    TrigramLinkCandidates(JdbcClient db, @Value("${repick.linking.candidates}") int limit,
                          @Value("${repick.linking.min-similarity}") double minSimilarity) {
        this.db = db;
        this.limit = limit;
        this.minSimilarity = minSimilarity;
    }

    @Override
    public List<Candidate> find(Query q) {
        var text = (q.name() + " " + q.unit()).strip().toLowerCase(Locale.ROOT);
        if (q.name().isBlank()) return List.of();
        return db.sql("""
                        with linked as (
                            select l.target_id,
                                   string_agg(v.value_norm, ' ' order by v.field desc, v.value_norm) as text
                            from item_links l
                            join items i on i.id = l.item_id
                            join info_values v on v.item_id = i.id and v.state = 'current'
                                              and v.field in ('target_name', 'identity_unit')
                            where l.account_id = :account and l.status = 'linked' and i.material_id <> :material
                            group by l.target_id, i.id
                        )
                        select target_id, max(similarity(text, :text)) as score
                        from linked
                        where similarity(text, :text) >= :min
                          and not exists (select 1 from item_links s
                                          where s.item_id = :item and s.input_fingerprint = :fingerprint
                                            and ((s.target_id = linked.target_id and s.status in ('rejected', 'unlinked'))
                                                 or s.status = 'target_deleted'))
                        group by target_id
                        order by score desc, target_id
                        limit :limit
                        """)
                .param("account", q.accountId()).param("material", q.materialId()).param("item", q.itemId())
                .param("fingerprint", q.fingerprint()).param("text", text).param("min", minSimilarity)
                .param("limit", limit).query(Candidate.class).list();
    }
}
