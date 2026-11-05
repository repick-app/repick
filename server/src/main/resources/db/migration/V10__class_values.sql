-- 좁혀 찾기: 분류값(종류·주제·지역). 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 지역은 상위 지역(parent_id)을 가리킨다. 시·도/시·군·구는 resources/regions/kr-sigungu.tsv에서 필요할 때 만든다.
create table class_values (
    id          uuid primary key,
    account_id  uuid not null references accounts (id),
    axis        text not null check (axis in ('kind', 'topic', 'region')),
    name        text not null,
    name_norm   text not null,
    parent_id   uuid,
    created_by  text not null check (created_by in ('ai', 'user')),
    created_at  timestamptz not null,
    unique (account_id, id),
    unique nulls not distinct (account_id, axis, parent_id, name_norm),
    foreign key (account_id, parent_id) references class_values (account_id, id),
    check (axis = 'region' or parent_id is null)
);

create index ix_class_values_trgm on class_values using gin (name_norm gin_trgm_ops);

-- 분류 값이 가리키는 분류값. 기존 행은 앱 시작 때 채운다(ClassValueBackfill).
alter table info_values add column class_value_id uuid;
alter table info_values add foreign key (account_id, class_value_id) references class_values (account_id, id);
-- 새 행부터 지킨다. 기존 행은 ClassValueBackfill이 채운 뒤에 validate constraint로 확인할 수 있다.
alter table info_values add constraint ck_info_class_value
    check ((field = 'classification') = (class_value_id is not null)) not valid;
create index ix_info_class on info_values (class_value_id) where state = 'current';
-- 앱 시작 때 이을 행을 찾는다.
create index ix_info_class_unlinked on info_values (id) where field = 'classification' and class_value_id is null;
