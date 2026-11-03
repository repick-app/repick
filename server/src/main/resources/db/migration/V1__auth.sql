create table accounts (
    id uuid primary key,
    provider text not null,
    subject text not null,
    status text not null check (status in ('active', 'deleting', 'deleted')),
    created_at timestamptz not null,
    unique (provider, subject)
);

-- 이메일마다 최신 코드 하나만 둔다. 코드는 해시로만 보관한다.
create table email_login_codes (
    email text primary key,
    code_hash text not null,
    created_at timestamptz not null,
    expires_at timestamptz not null,
    attempts int not null,
    consumed_at timestamptz
);

create table sessions (
    id uuid primary key,
    account_id uuid not null references accounts (id),
    token_hash text not null unique,
    device_install_id text not null,
    login_method text not null,
    created_at timestamptz not null,
    last_used_at timestamptz not null,
    revoked_at timestamptz
);
