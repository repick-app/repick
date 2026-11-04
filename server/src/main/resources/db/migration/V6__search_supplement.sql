-- 분석 B: 작업 누적 사용량(한도 판단), 항목별 검색 결과 구분, 값의 검색 근거
alter table jobs
    add column usage_search_count int not null default 0,
    add column usage_cost_usd numeric(10, 6) not null default 0,
    add column usage_elapsed_ms bigint not null default 0;

alter table items
    add column search_outcome text check (search_outcome in
        ('search_no_candidates', 'search_failed', 'search_ambiguous', 'search_resolved'));

-- [{refNo, url, title}]
alter table info_values add column evidence jsonb not null default '[]';
