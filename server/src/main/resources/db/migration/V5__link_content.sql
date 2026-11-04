-- 확보한 외부 내용(link). URL 보관(materials.url)과 따로 둔다. 열 이름은 docs/design/schema-draft.sql을 따른다.
alter table materials
    add column link_fetch_status text check (link_fetch_status in ('fetched', 'failed')),
    add column link_fetch_error  text check (link_fetch_error in ('timeout', 'access_denied', 'too_large', 'unsupported_format')),
    add column link_title        text,
    add column link_body         text,
    add column link_image_key    text,
    add column link_content_hash text,  -- 제목 + 본문 앞부분 해시
    add check ((link_fetch_status = 'failed') = (link_fetch_error is not null));
