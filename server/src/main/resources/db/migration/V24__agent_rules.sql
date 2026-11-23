-- 내 정리 기준(기능 스위치 repick.features.my-rules): 사용자가 자기 말로 적은 정리 기준. 계정에 하나다.
-- 정리 A·검색 보완 B2의 시스템 프롬프트 뒤에 붙는다(자료 입력이 아니라 입력 지문을 바꾸지 않는다).
-- docs/design/schema-draft.sql에는 없는 표다. 계정을 지울 때 함께 지운다(AccountDataDeletion).
create table agent_rules (
    account_id  uuid primary key references accounts (id),
    rules       text not null,
    updated_at  timestamptz not null
);
