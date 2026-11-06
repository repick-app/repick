-- 공급자가 알려 준 이메일(표시용). 계정은 (provider, subject)로만 찾고 이메일로 합치지 않는다.
alter table accounts add column email text;
update accounts set email = subject where provider = 'email';

-- 소셜 로그인 nonce. 서버가 주고 ID 토큰의 nonce와 맞춰 한 번만 쓴다(토큰 재사용 방지). 해시로만 둔다.
create table login_nonces (
    nonce_hash text primary key,
    expires_at timestamptz not null
);
