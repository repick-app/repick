-- 연결 확인·수정(#58): '나중에 확인' 지문, 확인할 내용에 연결 확인 필요와 미룬 상태를 더한다.

-- '나중에 확인' 당시 항목의 입력 지문. 지금 지문과 같으면 미룬 상태다(새 근거로 지문이 바뀌면 다시 미해결).
alter table items add column deferred_fingerprint text;

-- 확인할 내용: 항목 범위 할 일은 그 항목을 미뤘으면 deferred다(홈 배지에서 빠지고 목록에는 남는다).
-- 연결 확인 필요(link_needs_confirmation) = 연결된 항목에 반대 근거가 나와 연결을 유지한 채 확인을 기다림.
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
       coalesce(i.deferred_fingerprint = coalesce(i.input_fingerprint, 'before-v11'), false) as deferred
from item_tasks t left join items i on i.id = t.item_id
union all
select m.account_id, m.id, null, 'problem', 'processing_failed', null, false
from materials m join material_processing p on p.material_id = m.id where p.processing_state = 'problem';
