-- =============================================================================
-- repick 기기 SQLite 스키마 초안 v1 — 최소 설계 (2026-11-03) — 기기 보관 코어(S2)
-- 원본 파일은 앱 관리 파일 공간(Expo FileSystem), 세션 토큰은 SecureStore에 둔다.
-- 여기에는 계정 귀속·전송 대기·최근 본 사본만 둔다. (오프라인 수정·검색은 범위 밖)
-- '모바일 데이터로도 원본 보내기' 설정은 키-값 저장, 전송 재개 알림의 '한 번만'은 메모리로 처리한다.
-- =============================================================================
PRAGMA foreign_keys = ON;

-- 이 기기에서 로그인했던 계정 (표시 정보는 로그아웃 뒤에도 남김: "그 계정으로 로그인하면 이어서 보내요")
CREATE TABLE local_accounts (
    account_id     TEXT PRIMARY KEY,
    provider       TEXT NOT NULL CHECK (provider IN ('email', 'google', 'kakao')),
    display_name   TEXT,
    auth_state     TEXT NOT NULL CHECK (auth_state IN ('logged_in', 'reauth_required', 'logged_out')),
    is_current     INTEGER NOT NULL DEFAULT 0 CHECK (is_current IN (0, 1)),
    pending_session_revoke INTEGER NOT NULL DEFAULT 0,  -- 오프라인 로그아웃: 다음 연결 때 폐기 요청
    deleted_cleanup_at TEXT,                            -- account_deleted 정리 완료 시각
    last_login_at  TEXT
);
CREATE UNIQUE INDEX ux_local_current ON local_accounts (is_current) WHERE is_current = 1;

-- 기기에 보관한 자료와 전송 상태
CREATE TABLE local_materials (
    id                 TEXT PRIMARY KEY,          -- 앱이 만든 자료 ID (서버 업로드 멱등 키)
    account_id         TEXT NOT NULL REFERENCES local_accounts (account_id),
    kind               TEXT NOT NULL CHECK (kind IN ('image', 'link', 'text')),
    input_path         TEXT NOT NULL CHECK (input_path IN
                           ('camera', 'photo_import', 'share_in', 'link_input', 'text_input')),
    original_path      TEXT,                      -- 확정 경로 (image). 서버 보관 뒤 NULL로 정리
    content_type       TEXT,
    url                TEXT,
    text_body          TEXT,
    accompanying_url   TEXT,
    accompanying_text  TEXT,
    memo               TEXT,
    supplement_for_item_id TEXT,                  -- 보완 사진이면 원래 항목 ID
    saved_at           TEXT NOT NULL,
    captured_at        TEXT,
    capture_lat        REAL,
    capture_lng        REAL,
    location_enabled   INTEGER NOT NULL DEFAULT 0,
    transfer_state     TEXT NOT NULL DEFAULT 'device_saved'
                       CHECK (transfer_state IN ('device_saved', 'sending', 'server_saved')),
    wait_reason        TEXT CHECK (wait_reason IN
                           ('waiting_network', 'waiting_wifi', 'waiting_server_space',
                            'waiting_login', 'failed_retryable')),
    attempts           INTEGER NOT NULL DEFAULT 0,
    next_retry_at      TEXT,
    last_error         TEXT,
    original_lost      INTEGER NOT NULL DEFAULT 0,  -- 시작 점검에서 파일 없는 행
    server_saved_at    TEXT,
    CHECK (transfer_state <> 'server_saved' OR wait_reason IS NULL),
    CHECK (kind <> 'image' OR original_path IS NOT NULL OR transfer_state = 'server_saved' OR original_lost = 1)
);
CREATE INDEX ix_local_pending ON local_materials (account_id, transfer_state, next_retry_at)
    WHERE transfer_state <> 'server_saved';

-- 최근 본 사본 (온라인에서 상세를 열 때 기록, 읽기 전용 오프라인 열람)
CREATE TABLE recent_views (
    material_id     TEXT NOT NULL,
    account_id      TEXT NOT NULL REFERENCES local_accounts (account_id),
    title           TEXT,
    thumbnail_path  TEXT,
    snapshot_json   TEXT NOT NULL,              -- 정리 내용 스냅샷
    byte_size       INTEGER NOT NULL,           -- 총 용량 상한 계산
    last_viewed_at  TEXT NOT NULL,
    PRIMARY KEY (account_id, material_id)
);
CREATE INDEX ix_recent_lru ON recent_views (last_viewed_at);
