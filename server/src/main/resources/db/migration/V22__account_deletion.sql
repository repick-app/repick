-- 계정 삭제(#72): 접근 차단(deleting) 시각과 자료 삭제 완료(deleted) 시각을 따로 남긴다.
alter table accounts
    add column blocked_at timestamptz,
    add column deleted_at timestamptz,
    add check ((status = 'active') = (blocked_at is null)),
    add check ((status = 'deleted') = (deleted_at is not null));

-- 같은 신원(공급자, 주체 ID)은 활성 계정 하나만 막는다. 삭제 중·삭제된 계정의 신원으로 다시 로그인하면 새 빈 계정이다.
-- 공급자와 상관없이 상태로만 거른다(카카오 등 새 공급자도 그대로).
alter table accounts drop constraint accounts_provider_subject_key;
create unique index ux_accounts_identity on accounts (provider, subject) where status = 'active';
