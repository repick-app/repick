-- 사진·촬영·링크 입력. 링크는 원본 파일 없이 URL만 받는다.
alter table materials
    alter column original_key drop not null,
    alter column content_type drop not null,
    alter column byte_size drop not null,
    add column thumbnail_key text,
    add column url text,                 -- link
    add column memo text,                -- 링크 입력의 ‘메모 덧붙이기’
    add column captured_at timestamptz,
    add column capture_lat double precision,
    add column capture_lng double precision,
    add column location_enabled boolean not null default false,  -- 사진별 위치 사용(기본 꺼짐)
    add check (kind <> 'image' or original_key is not null),
    add check (kind <> 'link' or url is not null),
    add check (not location_enabled or (capture_lat is not null and capture_lng is not null));
