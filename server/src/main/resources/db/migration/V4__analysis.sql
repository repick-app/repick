-- 분석 A: 작업 큐, 모델 호출 기록, 자료 속 대상 항목, 정보값. 열 이름은 docs/design/schema-draft.sql을 따른다.

alter table materials add unique (account_id, id);

create table jobs (
    id                  bigint generated always as identity primary key,
    account_id          uuid not null references accounts (id),
    kind                text not null check (kind in
                            ('organize_material', 'enrich_item', 'reanalyze_material', 'delete_account_data')),
    material_id         uuid,                   -- 소프트 참조 (적용 직전 존재 확인)
    status              text not null default 'queued' check (status in
                            ('queued', 'running', 'succeeded', 'retry_wait', 'failed', 'waiting_budget', 'cancelled')),
    attempts            int not null default 0,
    run_after           timestamptz not null,
    lease_owner         text,
    lease_expires_at    timestamptz,
    error_stage         text,
    error_class         text check (error_class in ('transient', 'permanent', 'budget_exhausted', 'schema_violation')),
    error_message       text,
    created_at          timestamptz not null,
    finished_at         timestamptz,
    check ((status = 'running') = (lease_owner is not null and lease_expires_at is not null)),
    check (kind = 'delete_account_data' or material_id is not null)
);
create index ix_jobs_ready on jobs (run_after, id) where status in ('queued', 'retry_wait');
create index ix_jobs_lease on jobs (lease_expires_at) where status = 'running';
create index ix_jobs_material on jobs (material_id, id desc);

-- 모델 호출 한 번 = 한 행
create table analysis_runs (
    id              bigint generated always as identity primary key,
    job_id          bigint not null references jobs (id),
    attempt         int not null,
    stage           text not null check (stage in ('A', 'B1', 'B2', 'LINK', 'LINK_FETCH')),
    model           text,
    prompt_version  text,
    schema_version  text,
    input_transform jsonb not null default '{}',
    input_tokens    int,
    output_tokens   int,
    search_count    int not null default 0,
    cost_usd        numeric(10, 6),
    latency_ms      int,
    outcome         text not null check (outcome in
                        ('ok', 'transient_error', 'permanent_error', 'budget_exhausted', 'schema_violation', 'fetch_failed')),
    canned_response boolean not null default false,
    started_at      timestamptz not null,
    output          jsonb
);
create index ix_runs_job on analysis_runs (job_id, attempt);

create table items (
    id                uuid primary key,
    account_id        uuid not null,
    material_id       uuid not null,
    mention_no        int not null,           -- 표시 순서
    clues             jsonb not null default '[]',  -- [{text, location, basis}]
    identification    text not null check (identification in
                          ('identified', 'candidate', 'undeterminable', 'not_needed')),
    supplement_needed text not null default 'none' check (supplement_needed in
                          ('none', 'missing_clues', 'conflicting_clues', 'hard_to_read')),
    reason            text not null default '',
    created_at        timestamptz not null,
    unique (account_id, id),
    foreign key (account_id, material_id) references materials (account_id, id) on delete cascade
);
create index ix_items_material on items (material_id, mention_no);

create table info_values (
    id          uuid primary key,
    account_id  uuid not null,
    material_id uuid not null,
    item_id     uuid,                   -- null = 자료 전체에 대한 값
    field       text not null check (field in
                    ('descriptive_title', 'summary', 'page_kind', 'source_title', 'source_author', 'source_url',
                     'target_name', 'identity_unit', 'target_type',
                     'keyword', 'classification', 'attribute')),
    key         text not null default '',   -- attribute: 속성 이름 / classification: kind|topic|region
    value_text  text not null,
    value_norm  text not null,
    basis       text not null check (basis in ('original', 'inferred', 'searched', 'user')),
    state       text not null check (state in ('current', 'conflict', 'proposed', 'superseded', 'dismissed', 'removed')),
    job_id      bigint,                 -- 소프트 참조
    created_at  timestamptz not null,
    foreign key (account_id, material_id) references materials (account_id, id) on delete cascade,
    foreign key (account_id, item_id) references items (account_id, id) on delete cascade
);
-- 단일값 칸의 현재값은 하나, 다중값 칸은 같은 값이 하나
create unique index ux_info_single_current on info_values (material_id, item_id, field, key) nulls not distinct
    where state = 'current' and field not in ('keyword', 'classification', 'attribute');
create unique index ux_info_multi_current on info_values (material_id, item_id, field, key, value_norm) nulls not distinct
    where state = 'current';
create index ix_info_material on info_values (material_id, field);

-- 자료 처리 상태 = 그 자료의 가장 최근 작업 상태
create view material_processing as
select m.id as material_id,
       case
           when j.id is null or j.status in ('succeeded', 'cancelled') then 'done'
           when j.status = 'waiting_budget' then 'waiting_budget'
           when j.status = 'failed' then 'problem'
           else 'processing'
       end as processing_state,
       j.error_stage, j.error_class
from materials m
left join lateral (
    select * from jobs where jobs.material_id = m.id and jobs.kind <> 'delete_account_data'
    order by id desc limit 1) j on true;
