-- 이메일 인증 코드 로그인 제거(#71). 남은 이메일 계정(개발용 자료)은 계정 삭제를 시작한 상태로 바꾼다.
-- AccountDeletion.start와 같은 결과다: 접근 차단(deleting), 세션 폐기, 활성 공유 종료, 대기 작업 취소, 자료 삭제 작업 등록.
-- 자료·원본 파일은 서버가 뜨면 자료 삭제 작업(delete_account_data)이 지운다. 앱은 다음 요청에서 account_deleted를 받아 정리한다.
create temporary table email_accounts on commit drop as
    select id from accounts where provider = 'email' and status = 'active';

update accounts set status = 'deleting', blocked_at = now()
where id in (select id from email_accounts);

update sessions set revoked_at = now()
where account_id in (select id from email_accounts) and revoked_at is null;

update share_pages set status = 'ended', end_reason = 'account_deleted', ended_at = now()
where account_id in (select id from email_accounts) and status = 'active';

update jobs set status = 'cancelled', finished_at = now(), lease_owner = null, lease_expires_at = null
where account_id in (select id from email_accounts)
  and status in ('queued', 'retry_wait', 'running', 'waiting_budget');

insert into jobs (account_id, kind, material_id, run_after, created_at)
select id, 'delete_account_data', null, now(), now() from email_accounts;

drop table email_login_codes;
