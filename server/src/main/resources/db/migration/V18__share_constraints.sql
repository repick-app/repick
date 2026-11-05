-- 공유 페이지의 공개 제약과 갱신 시각(#64). 제약은 버전(content)과 따로 두어 갱신이 되돌리지 않는다.
--   excluded_material_ids: 영구 제외(자료 삭제·연결 해제·재연결). 다시 넣을 수 없다.
--   held_material_ids: 공개 보류(연결 확인 필요). 갱신 미리보기에서 다시 넣고 갱신해야 풀린다.
--   updated_at: 지금 버전을 만든 시각(처음 만들 때·갱신할 때). 제약이 바뀌어도 그대로다.
alter table share_pages
    add column excluded_material_ids uuid[] not null default '{}',
    add column held_material_ids     uuid[] not null default '{}',
    add column updated_at            timestamptz;
update share_pages set updated_at = created_at;
alter table share_pages alter column updated_at set not null;
