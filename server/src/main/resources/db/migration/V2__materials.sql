-- 실제로 받은 원본 하나. 열 이름은 docs/design/schema-draft.sql을 따른다.
create table materials (
    id              uuid primary key,  -- 앱이 만든 자료 ID = 업로드 멱등 키
    account_id      uuid not null references accounts (id),
    kind            text not null check (kind in ('image', 'link', 'text')),
    input_path      text not null check (input_path in
                        ('camera', 'photo_import', 'share_in', 'link_input', 'text_input')),
    original_key    text not null,     -- 원본 저장소 키
    content_type    text not null,
    byte_size       bigint not null,
    text_body       text,              -- text
    saved_at        timestamptz not null,  -- 사용자가 저장한 시각 = 최근 저장순 기준
    server_saved_at timestamptz not null,
    check (kind <> 'text' or text_body is not null)
);
create index ix_materials_recent on materials (account_id, saved_at desc);
