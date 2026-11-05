package com.nebulaesthetic.repick.search;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.UUID;

/**
 * 일반 검색어 다시 찾기. 결과 단위는 자료, 최근 저장순이며 자료마다 가장 잘 맞은 한 곳(항목·필드·값)을 근거로 붙인다.
 * 띄어쓰기·대소문자를 뺀 부분 일치를 먼저 보고, 없으면 pg_trgm 단어 유사도로 오타를 받아 준다.
 */
@Service
public class SearchService {

    private final JdbcClient db;
    private final MaterialService materials;

    SearchService(JdbcClient db, MaterialService materials) {
        this.db = db;
        this.materials = materials;
    }

    /**
     * 단어 일치 근거: 어느 항목(이름, 자료 전체면 없음)의 어느 필드(속성이면 속성 이름, 분류면 분류 기준이 key)에서
     * 어떤 값이 맞았는지
     */
    public record Match(String field, @JsonInclude(JsonInclude.Include.NON_EMPTY) String key,
                        @JsonInclude(JsonInclude.Include.NON_NULL) String item, String value) {
    }

    /** 보관함 목록과 같은 카드 요약에 일치 근거를 더한다. */
    public record Hit(@JsonUnwrapped MaterialService.Summary material, Match match) {
    }

    private record Row(UUID materialId, String field, String key, String item, String value) {
    }

    public List<Hit> search(CurrentAccount account, String rawQuery) {
        var query = rawQuery == null ? "" : rawQuery.strip();
        if (query.isEmpty()) return List.of();
        var rows = db.sql("""
                        with q as (select :q as raw, regexp_replace(lower(:q), '\\s', '', 'g') as norm),
                        cand as (
                            select v.material_id, v.item_id, v.field, v.key, v.value_text as value
                            from info_values v
                            where v.account_id = :account and v.state = 'current'
                              and v.field in ('target_name', 'identity_unit', 'descriptive_title', 'summary', 'keyword',
                                              'source_title', 'source_author', 'attribute', 'classification')
                            union all
                            -- 출처 URL은 도메인만 찾는다(정리된 출처 URL과 저장한 링크 주소).
                            select v.material_id, null, 'source_domain', '', substring(v.value_text from '^[A-Za-z]+://([^/:?#]+)')
                            from info_values v
                            where v.account_id = :account and v.state = 'current' and v.field = 'source_url'
                            union all
                            select m.id, null, 'source_domain', '', substring(m.url from '^[A-Za-z]+://([^/:?#]+)')
                            from materials m where m.account_id = :account and m.url is not null
                            union all
                            -- 자료에 직접 남은 글: 메모, 텍스트 메모 본문, 확보한 링크 제목·본문 앞부분
                            select m.id, null, f.field, '', f.value
                            from materials m
                            cross join lateral (values ('memo', m.memo), ('text', m.text_body),
                                                       ('source_title', m.link_title),
                                                       ('link_body', left(m.link_body, 2000))) f (field, value)
                            where m.account_id = :account
                        ),
                        scored as (
                            select c.*, strpos(regexp_replace(lower(c.value), '\\s', '', 'g'), q.norm) > 0 as contains,
                                   -- 검색어가 값 안에 있거나(긴 값), 값이 검색어 안에 있으면(짧은 이름) 높다
                                   greatest(word_similarity(q.raw, c.value), word_similarity(c.value, q.raw)) as sim
                            from cand c, q
                            where c.value is not null
                        )
                        select distinct on (s.material_id) s.material_id, s.field, s.key,
                               (select n.value_text from info_values n
                                where n.item_id = s.item_id and n.field = 'target_name' and n.state = 'current') as item,
                               s.value
                        from scored s, q
                        where s.contains or (char_length(q.norm) >= 3 and s.sim >= :threshold)
                        order by s.material_id, s.contains desc, s.sim desc
                        """)
                .param("q", query).param("account", account.id()).param("threshold", TYPO_SIMILARITY)
                .query(Row.class).list();
        var matches = new LinkedHashMap<UUID, Match>();
        for (var r : rows) matches.put(r.materialId(), new Match(r.field(), r.key(), r.item(), excerpt(r.value(), query)));
        return materials.summaries(account, matches.keySet()).stream()
                .map(m -> new Hit(m, matches.get(m.id()))).toList();
    }

    private static final int QUICK_TERMS = 8;

    /** 빠른 검색어: 보관함에서 가장 많은 자료에 붙은 키워드(같으면 최근에 붙은 것) */
    public List<String> quickTerms(CurrentAccount account) {
        return db.sql("""
                        select min(value_text) from info_values
                        where account_id = :account and field = 'keyword' and state = 'current'
                        group by value_norm
                        order by count(distinct material_id) desc, max(created_at) desc, value_norm
                        limit :limit
                        """)
                .param("account", account.id()).param("limit", QUICK_TERMS).query(String.class).list();
    }

    /** 일반 검색어가 찾는 범위(필드). 결과 없음 화면에 ‘찾은 범위’로 보여 준다. */
    public static final List<String> SCOPE = List.of("target_name", "identity_unit", "descriptive_title", "summary",
            "keyword", "memo", "text", "source_title", "source_author", "source_domain", "attribute", "classification",
            "link_body");

    /** 오타로 볼 단어 유사도 하한(pg_trgm word_similarity) */
    static final double TYPO_SIMILARITY = 0.4;

    private static final int EXCERPT = 60;

    /** 긴 값(요약·링크 본문 등)은 맞은 곳 근처만 보여 준다. */
    static String excerpt(String value, String query) {
        if (value.length() <= EXCERPT) return value;
        var at = value.toLowerCase(Locale.ROOT).indexOf(query.toLowerCase(Locale.ROOT));
        var start = Math.max(0, at - EXCERPT / 3);
        var end = Math.min(value.length(), start + EXCERPT);
        return (start > 0 ? "…" : "") + value.substring(start, end) + (end < value.length() ? "…" : "");
    }
}
