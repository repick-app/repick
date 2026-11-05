-- 대상 공유 페이지(#63). 열 이름은 docs/design/schema-draft.sql을 따른다.
-- 초안과 다른 점: ID·시각은 앱이 넣는다(기존 표와 같게 DEFAULT 없음). 공개 제약 배열(제외·보류·지도 숨김)과
-- updated_at은 그것을 쓰는 #64·#66에서 더한다.
--   content: 미리보기로 확인한 공개 내용 버전(스냅샷). 받는 사람 페이지는 이것만 그린다.
--   token: 추측할 수 없는 링크 토큰. ‘공유 관리’에서 링크를 다시 보여 주려고 원문으로 둔다.
create table share_pages (
    id               uuid primary key,
    account_id       uuid not null,
    target_id        uuid,
    token            text not null unique,
    status           text not null check (status in ('active', 'ended')),
    end_reason       text check (end_reason in ('user_ended', 'target_deleted', 'no_public_materials', 'account_deleted')),
    content          jsonb not null,
    content_version  int not null,
    created_at       timestamptz not null,
    ended_at         timestamptz,
    foreign key (account_id, target_id) references targets (account_id, id) on delete set null (target_id),
    check ((status = 'ended') = (end_reason is not null)),
    check ((status = 'ended') = (ended_at is not null)),
    check (status = 'ended' or target_id is not null)
);
-- 대상마다 활성 공유 페이지는 하나다.
create unique index ux_share_active on share_pages (target_id) where status = 'active';
