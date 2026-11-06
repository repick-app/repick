-- 공급자가 알려 준 이메일(표시용). 계정은 (provider, subject)로만 찾고 이메일로 합치지 않는다.
alter table accounts add column email text;
update accounts set email = subject where provider = 'email';
