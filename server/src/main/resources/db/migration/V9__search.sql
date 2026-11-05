-- 다시 찾기: 표기 차이(띄어쓰기·오타)에도 찾도록 pg_trgm을 쓴다. 인덱스 이름·대상은 docs/design/schema-draft.sql을 따른다.
create extension if not exists pg_trgm;
create index ix_info_trgm on info_values using gin (value_norm gin_trgm_ops) where state = 'current';
create index ix_materials_memo_trgm on materials using gin (memo gin_trgm_ops);
create index ix_materials_link_trgm on materials using gin ((left(link_body, 2000)) gin_trgm_ops);
