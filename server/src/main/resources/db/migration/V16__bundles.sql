-- 목적별 묶음(#61). 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 초안과 다른 점: ID·시각은 앱이 넣는다(기존 표와 같게 DEFAULT 없음). 제안(suggestions)은 #62에서 더한다.
-- 묶음은 자료 단위다. 한 자료가 여러 묶음에 들어갈 수 있고, 같은 묶음에는 한 번만 들어간다(기본키).
-- 자료를 지우면 모든 묶음에서 빠지고(외래키), 묶음을 지워도 자료는 남는다.
create table bundles (
    id              uuid primary key,
    account_id      uuid not null references accounts (id),
    name            text not null,
    origin          text not null check (origin in ('manual', 'suggestion')),
    open_count      int not null default 0,   -- 홈 ‘자주 여는 묶음’
    last_opened_at  timestamptz,              -- 묶음 탭 마지막 열람순
    created_at      timestamptz not null,
    unique (account_id, id)
);

create table bundle_materials (
    account_id   uuid not null,
    bundle_id    uuid not null,
    material_id  uuid not null,
    added_via    text not null check (added_via in ('manual', 'suggestion')),
    added_at     timestamptz not null,
    primary key (bundle_id, material_id),
    foreign key (account_id, bundle_id) references bundles (account_id, id) on delete cascade,
    foreign key (account_id, material_id) references materials (account_id, id) on delete cascade
);
create index ix_bundle_materials_mat on bundle_materials (material_id);
