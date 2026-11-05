-- 공유 페이지의 지도 정보 숨김(#66). 오류가 확정된 지도 정보(map_infos.id)를 버전과 따로 두어 갱신이 되돌리지 않는다.
-- 사용자 수정·위치 정보 충돌의 ‘새 위치로 바꾸기’가 같은 트랜잭션에서 지금 공개 중인 지도 정보를 여기에 더한다.
alter table share_pages add column hidden_map_ids uuid[] not null default '{}';
