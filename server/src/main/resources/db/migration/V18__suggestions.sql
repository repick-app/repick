-- 묶음 제안(#62): 목적 질문과 기존 묶음 추가 후보. 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 초안과 다른 점: ID·시각은 앱이 넣는다(기존 표와 같게 DEFAULT 없음).
--   목적 질문은 근거 자료 집합 하나에 한 행, 추가 후보는 (묶음, 자료) 하나에 한 행이다(고른 후보만 상태가 바뀐다).
--   응답: 묶음 만들기 검토 → accepted / 확인만 → confirmed_only / 아니에요 → rejected / 나중에 → deferred.
--   자료 빼기·묶음 삭제 → suppressed. 같은 kind + fingerprint의 rejected·suppressed 행이 있으면 다시 제안하지 않는다.
create table suggestions (
    id            uuid primary key,
    account_id    uuid not null references accounts (id),
    kind          text not null check (kind in ('purpose_question', 'bundle_addition')),
    bundle_id     uuid,
    purpose_text  text,                        -- 확인된 목적
    common_clues  jsonb not null default '[]', -- [{id, axis, name}] 분류값(지역·주제)
    material_ids  uuid[] not null,             -- 근거 자료 / 추가 후보 (소프트 참조)
    fingerprint   text not null,               -- 근거 자료 집합 + 공통 단서
    status        text not null check (status in
                      ('shown', 'accepted', 'confirmed_only', 'rejected', 'deferred', 'suppressed')),
    apply_error   text,                        -- 묶음 만들기·추가 실패 → 확인할 내용의 처리 문제
    created_at    timestamptz not null,
    responded_at  timestamptz,
    -- 묶음을 지우면 그 묶음의 추가 후보 행은 앱이 먼저 지우고, 목적 질문은 suppressed로 남는다.
    foreign key (account_id, bundle_id) references bundles (account_id, id) on delete set null (bundle_id)
);
create index ix_suggestions_lookup on suggestions (account_id, kind, fingerprint);
create index ix_suggestions_bundle on suggestions (bundle_id) where bundle_id is not null;

-- 확인할 내용에 묶음 제안 적용 실패(suggestion_apply_failed)를 처리 문제로 더한다. 자료 하나에 묶이지 않아 material_id가 없다.
-- V15 정의의 모든 갈래를 그대로 둔다.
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
from map_infos mi where mi.state = 'conflict' and mi.source_material_id is not null
union all
select s.account_id, null, null, 'problem', 'suggestion_apply_failed', s.id::text, false
from suggestions s where s.apply_error is not null;
