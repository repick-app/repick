package com.nebulaesthetic.repick.search;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.annotation.JsonUnwrapped;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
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
 *
 * shortcut: 계정 안의 후보 값을 모두 훑어 함수로 비교하므로 trgm 인덱스(V9)를 타지 않는다. 보관함이 커져 느려지면
 * value_norm·memo·link_body에 `%`·`<%` 연산자를 써서 인덱스로 후보를 먼저 좁힌다.
 * shortcut: 오타 일치는 여러 단어 검색어의 일부만 닮은 긴 값도 받을 수 있다(근거 띠로 이유를 보인다). 검색어보다
 * 훨씬 짧은 값(검색어 길이의 60% 미만)은 오타 일치로 보지 않는다.
 */
@Service
public class SearchService {

    private final JdbcClient db;
    private final MaterialService materials;
    private final Evaluation evaluation;

    SearchService(JdbcClient db, MaterialService materials, Evaluation evaluation) {
        this.db = db;
        this.materials = materials;
        this.evaluation = evaluation;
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
                            where :organized and v.account_id = :account and v.state = 'current'
                              and v.field in ('target_name', 'identity_unit', 'descriptive_title', 'summary', 'keyword',
                                              'source_title', 'source_author', 'attribute', 'classification')
                            union all
                            -- 출처 URL은 도메인만 찾는다(정리된 출처 URL과 저장한 링크 주소).
                            select v.material_id, null, 'source_domain', '', substring(v.value_text from :domain)
                            from info_values v
                            where :organized and v.account_id = :account and v.state = 'current'
                              and v.field = 'source_url'
                            union all
                            select m.id, null, 'source_domain', '', substring(m.url from :domain)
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
                        normed as (
                            select c.*, regexp_replace(lower(c.value), '\\s', '', 'g') as value_norm
                            from cand c where c.value is not null
                        ),
                        scored as (
                            select c.*, strpos(c.value_norm, q.norm) > 0 as contains,
                                   -- 검색어가 값 안에 있거나, 값이 검색어 안에 있으면(이름에 다른 단어를 덧붙인 검색어) 높다
                                   greatest(word_similarity(q.raw, c.value), word_similarity(c.value, q.raw)) as sim
                            from normed c, q
                        )
                        select distinct on (s.material_id) s.material_id, s.field, s.key,
                               (select n.value_text from info_values n
                                where n.item_id = s.item_id and n.field = 'target_name' and n.state = 'current') as item,
                               s.value
                        from scored s, q
                        where s.contains
                           or (char_length(q.norm) >= 3 and s.sim >= :threshold
                               and char_length(s.value_norm) >= char_length(q.norm) * :minLength)
                        -- 같은 점수면 필드 순서(SCOPE)로 근거를 고른다.
                        order by s.material_id, s.contains desc, s.sim desc, array_position(:scope, s.field)
                        """)
                .param("q", query).param("account", account.id()).param("organized", evaluation.showsOrganization())
                .param("threshold", TYPO_SIMILARITY)
                .param("minLength", TYPO_MIN_LENGTH).param("domain", DOMAIN).param("scope", SCOPE.toArray(String[]::new))
                .query(Row.class).list();
        var matches = new LinkedHashMap<UUID, Match>();
        for (var r : rows) matches.put(r.materialId(), new Match(r.field(), r.key(), r.item(), excerpt(r.value(), query)));
        return materials.summaries(account, matches.keySet()).stream()
                .map(m -> new Hit(m, matches.get(m.id()))).toList();
    }

    private static final int QUICK_TERMS = 8;

    /** 빠른 검색어: 보관함에서 가장 많은 자료에 붙은 키워드(같으면 최근에 붙은 것) */
    public List<String> quickTerms(CurrentAccount account) {
        if (!evaluation.showsOrganization()) return List.of(); // 키워드는 정리 결과다
        return db.sql("""
                        select min(value_text) from info_values
                        where account_id = :account and field = 'keyword' and state = 'current'
                        group by value_norm
                        order by count(distinct material_id) desc, max(created_at) desc, value_norm
                        limit :limit
                        """)
                .param("account", account.id()).param("limit", QUICK_TERMS).query(String.class).list();
    }

    /** 일반 검색어가 찾는 범위(필드). 결과 없음 화면에 ‘찾은 범위’로 보여 준다. 평가의 원본 목록 조건이면 기본 저장 정보만이다. */
    public List<String> scope() {
        return evaluation.showsOrganization() ? SCOPE : SAVED_SCOPE;
    }

    static final List<String> SCOPE = List.of("target_name", "identity_unit", "descriptive_title", "summary",
            "keyword", "memo", "text", "source_title", "source_author", "source_domain", "attribute", "classification",
            "link_body");

    /** 자료에 직접 남은 글(정리 결과가 아닌 기본 저장 정보)만 찾는 범위 */
    private static final List<String> SAVED_SCOPE = List.of("memo", "text", "source_title", "source_domain", "link_body");

    /** 오타로 볼 단어 유사도 하한(pg_trgm word_similarity) */
    static final double TYPO_SIMILARITY = 0.4;

    /** 오타 일치로 볼 값의 최소 길이(검색어 길이 대비) */
    static final double TYPO_MIN_LENGTH = 0.6;

    /** URL에서 도메인만(사용자 정보·포트·경로 제외) */
    static final String DOMAIN = "^[A-Za-z][A-Za-z0-9+.-]*://(?:[^/@]*@)?([^/:?#]+)";

    private static final int EXCERPT = 60;

    /** 긴 값(요약·링크 본문 등)은 맞은 곳 근처만 보여 준다. 검색어 전체가 없으면 처음 맞은 단어 근처다. */
    static String excerpt(String value, String query) {
        if (value.length() <= EXCERPT) return value;
        var lower = value.toLowerCase(Locale.ROOT);
        var at = lower.indexOf(query.toLowerCase(Locale.ROOT));
        for (var word : query.toLowerCase(Locale.ROOT).split("\\s+")) {
            if (at >= 0) break;
            if (word.length() >= 2) at = lower.indexOf(word);
        }
        var start = Math.max(0, at - EXCERPT / 3);
        var end = Math.min(value.length(), start + EXCERPT);
        return (start > 0 ? "…" : "") + value.substring(start, end) + (end < value.length() ? "…" : "");
    }
}
