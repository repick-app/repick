-- 공유로 사진과 함께 실제로 받은 링크·글(‘함께 받은 링크’ 출처). 열 이름은 docs/design/schema-draft.sql을 따른다.
alter table materials
    add column shared_url  text,
    add column shared_text text,
    add check (kind = 'image' or (shared_url is null and shared_text is null));
