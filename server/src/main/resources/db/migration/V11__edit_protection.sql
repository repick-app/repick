-- 정리 수정(#56): 입력 지문, 사용자 결정 시각, 행동 기록, 확인할 내용. 열 이름은 docs/design/schema-draft.sql을 따른다.

-- 마지막으로 적용한 분석의 입력 지문(AI에 들어간 입력만 해시). 같은 지문 + 같은 근거 종류면 제안을 다시 만들지 않는다.
alter table items add column input_fingerprint text;
alter table info_values
    add column input_fingerprint text,
    add column decided_at timestamptz;
create index ix_info_item on info_values (item_id) where item_id is not null;

-- 제안 응답 등 행동 기록
create table activity_events (
    id              bigint generated always as identity primary key,
    account_id      uuid not null,            -- 소프트 참조
    event_type      text not null,
    subject_id      text,
    payload         jsonb not null default '{}',
    eval_condition  text check (eval_condition in ('raw_list', 'ai_organize', 'with_linking')),
    occurred_at     timestamptz not null
);
create index ix_activity_time on activity_events (account_id, occurred_at);

-- 확인할 내용: confirm(확인 필요) = 값 변경 제안·충돌, problem(처리 문제) = 정리 실패.
-- 연결 후보·'나중에 확인'(deferred)은 #58에서 더한다.
create view review_items as
select v.account_id, v.material_id, v.item_id, 'confirm' as category, 'value_proposal' as kind, v.id::text as ref_id,
       false as deferred
from info_values v where v.state in ('proposed', 'conflict')
union all
select m.account_id, m.id, null, 'problem', 'processing_failed', null, false
from materials m join material_processing p on p.material_id = m.id where p.processing_state = 'problem';
