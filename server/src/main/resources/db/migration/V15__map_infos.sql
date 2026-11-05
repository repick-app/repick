-- 장소 대상의 지도 정보(#65). 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 초안과 다른 점: ID·시각은 앱이 넣는다(기존 표와 같게 DEFAULT 없음). 제안(proposed) 상태는 쓰지 않는다 —
-- 새 근거가 지금 위치와 다르면 충돌(conflict)로만 남긴다. 자동 값의 근거는 evidence(jsonb) {from, ...}에 둔다.

-- 지도 정보: 확인된 지도 링크 / 근거 있는 좌표 / 미확정 검색 단서. 동일 대상 판단과 무관하다.
create table map_infos (
    id                  uuid primary key,
    account_id          uuid not null,
    target_id           uuid not null,
    source_material_id  uuid,              -- 근거가 된 자료 (확인할 내용을 자료별로 묶는 데 씀)
    kind                text not null check (kind in ('map_link', 'coordinate', 'search_clue')),
    url                 text,
    lat                 double precision,
    lng                 double precision,
    place_name          text,
    address             text,
    region_text         text,
    origin              text not null check (origin in ('auto', 'user')),
    state               text not null check (state in ('current', 'conflict', 'superseded', 'dismissed')),
    input_fingerprint   text,
    evidence            jsonb not null default '{}',
    created_at          timestamptz not null,
    foreign key (account_id, target_id) references targets (account_id, id) on delete cascade,
    foreign key (account_id, source_material_id) references materials (account_id, id)
        on delete set null (source_material_id),
    check (kind <> 'map_link' or url is not null),
    check (kind <> 'coordinate' or (lat is not null and lng is not null)),
    check (kind <> 'search_clue' or coalesce(place_name, address, region_text) is not null),
    check ((origin = 'user') = (input_fingerprint is null))
);
create unique index ux_map_current on map_infos (target_id) where state = 'current';
create index ix_map_target on map_infos (target_id, state);

-- 확인할 내용에 위치 정보 충돌(map_conflict)을 더한다. 근거 자료가 지워진 충돌은 묶을 자료가 없어 빠진다.
create or replace view review_items as
with item_tasks as (
    select v.account_id, v.material_id, v.item_id, 'value_proposal' as kind, v.id::text as ref_id
    from info_values v where v.state in ('proposed', 'conflict')
    union all
    select i.account_id, i.material_id, i.id, 'link_candidates', null
    from items i where i.link_outcome is distinct from 'held'
      and exists (select 1 from item_links l where l.item_id = i.id and l.status = 'candidate')
    union all
    select i.account_id, i.material_id, i.id, 'link_held', null
    from items i where i.link_outcome = 'held'
    union all
    select l.account_id, i.material_id, i.id, 'link_needs_confirmation', l.id::text
    from item_links l join items i on i.id = l.item_id where l.status = 'linked' and l.needs_confirmation
)
select t.account_id, t.material_id, t.item_id, 'confirm' as category, t.kind, t.ref_id,
       coalesce(i.deferred_fingerprint = i.input_fingerprint, false) as deferred
from item_tasks t left join items i on i.id = t.item_id
union all
select m.account_id, m.id, null, 'problem', 'processing_failed', null, false
from materials m join material_processing p on p.material_id = m.id where p.processing_state = 'problem'
union all
select mi.account_id, mi.source_material_id, null, 'confirm', 'map_conflict', mi.id::text, false
from map_infos mi where mi.state = 'conflict' and mi.source_material_id is not null;
