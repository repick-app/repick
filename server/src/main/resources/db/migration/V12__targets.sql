-- 동일 대상 연결(#57): 대상, 항목↔대상 관계, 항목의 연결 판단 결과. 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 초안과 다른 점: ID·시각은 앱이 넣는다(기존 표와 같게 DEFAULT 없음). target_summary는 대상 탭에 필요한 열만 두고
-- (대표 이름·이름 수·자료 수), 종류·출처는 대상 서비스가 값에서 계산한다. review_items의 연결 확인 필요(needs_confirmation)와
-- '나중에 확인'(deferred)은 #58에서 더한다.

-- 대상에는 사용자 직접 값만 둔다. 이름·종류 같은 대표 정보는 연결된 항목의 값에서 계산한다.
create table targets (
    id              uuid primary key,
    account_id      uuid not null references accounts (id),
    target_type     text not null check (target_type in ('place', 'product', 'content', 'general', 'other')),
    memo            text,
    last_viewed_at  timestamptz,
    created_at      timestamptz not null,
    unique (account_id, id)
);

-- 항목 ↔ 대상의 모든 관계: 후보·현재 연결·거절·해제·대상 삭제를 한 표의 상태로.
-- 같은 근거 억제: (item_id, target_id, input_fingerprint)에 rejected·unlinked가 있으면 다시 붙이거나 제안하지 않는다.
create table item_links (
    id                  uuid primary key,
    account_id          uuid not null,
    item_id             uuid not null,
    target_id           uuid,
    status              text not null check (status in ('candidate', 'linked', 'rejected', 'unlinked', 'target_deleted')),
    origin              text check (origin in ('auto', 'user')),
    judgment            text check (judgment in ('same', 'different', 'hold')),
    needs_confirmation  boolean not null default false,
    detail              jsonb not null default '{}',   -- {deciding_clues, reason}
    input_fingerprint   text not null,                 -- 당시 그 항목의 입력 지문
    created_at          timestamptz not null,
    ended_at            timestamptz,
    foreign key (account_id, item_id) references items (account_id, id) on delete cascade,
    foreign key (account_id, target_id) references targets (account_id, id) on delete set null (target_id),
    check (target_id is not null or status = 'target_deleted'),
    check (status <> 'linked' or origin is not null),
    check (not needs_confirmation or status = 'linked')
);
create unique index ux_links_current on item_links (item_id) where status = 'linked';
create unique index ux_links_candidate on item_links (item_id, target_id) where status = 'candidate';
create index ix_links_target on item_links (target_id) where status = 'linked';
create index ix_links_suppress on item_links (item_id, input_fingerprint)
    where status in ('rejected', 'unlinked', 'target_deleted');

-- 연결 판단 중 item_links로 표현되지 않는 결과. held = 구분 단서 누락으로 보류, no_match = 모두 다름·후보 없음(미확인)
alter table items add column link_outcome text check (link_outcome in ('held', 'no_match'));

-- 확인할 내용에 연결 할 일을 더한다: 후보 확인(link_candidates), 구분 단서 누락 보류(link_held — 후보 행이 있어도 보류로 센다).
create or replace view review_items as
select v.account_id, v.material_id, v.item_id, 'confirm' as category, 'value_proposal' as kind, v.id::text as ref_id,
       false as deferred
from info_values v where v.state in ('proposed', 'conflict')
union all
select m.account_id, m.id, null, 'problem', 'processing_failed', null, false
from materials m join material_processing p on p.material_id = m.id where p.processing_state = 'problem'
union all
select i.account_id, i.material_id, i.id, 'confirm', 'link_candidates', null, false
from items i where i.link_outcome is distinct from 'held'
  and exists (select 1 from item_links l where l.item_id = i.id and l.status = 'candidate')
union all
select i.account_id, i.material_id, i.id, 'confirm', 'link_held', null, false
from items i where i.link_outcome = 'held';

-- 대상 대표 요약: 연결된 항목 수·자료 수·마지막 연결 시각, 대표 이름(연결 항목의 현재 이름 중 가장 많은 것, 같으면 먼저 연결된 것)과
-- 서로 다른 이름 수(둘 이상이면 이름 충돌 — 확정하지 않고 표시한다). 띄어쓰기만 다른 이름은 같은 이름으로 센다
-- (TargetService.sameValue와 같은 규칙: 공백 문자를 모두 뺀다).
create view target_summary as
select t.id as target_id, t.account_id,
       count(l.item_id) as linked_count,
       count(distinct i.material_id) as material_count,
       max(l.created_at) as last_linked_at,
       (select (array_agg(v.value_text order by nl.created_at, v.value_text))[1] from item_links nl
        join info_values v on v.item_id = nl.item_id and v.field = 'target_name' and v.state = 'current'
        where nl.target_id = t.id and nl.status = 'linked'
        group by regexp_replace(v.value_norm, '\s+', '', 'g') order by count(*) desc, min(nl.created_at) limit 1) as name,
       (select count(distinct regexp_replace(v.value_norm, '\s+', '', 'g')) from item_links nl
        join info_values v on v.item_id = nl.item_id and v.field = 'target_name' and v.state = 'current'
        where nl.target_id = t.id and nl.status = 'linked') as name_count
from targets t
left join item_links l on l.target_id = t.id and l.status = 'linked'
left join items i on i.id = l.item_id
group by t.id, t.account_id;
