-- =============================================================================
-- repick 서버 스키마 초안 v1 — 최소 설계 (2026-11-03)
-- 근거: #43 구현 명세, #10 데이터 구조 결정, 2026-11-03 Q1~Q3 결정
-- 대상: PostgreSQL 15 이상 (NULLS NOT DISTINCT, ON DELETE SET NULL (열) 사용)
--
-- 최소 설계 원칙
--  1. 명세가 요구하는 동작만 저장한다.
--  2. 다른 데이터에서 계산할 수 있는 것은 저장하지 않고 뷰로 둔다
--     (확인할 내용, 처리 상태, 대상 대표 정보).
--  3. 이력·목록성 데이터는 jsonb·배열 열로 접는다 (근거, 단서, 공유 스냅샷, 공유 제외 목록).
--  4. 사용자 응답·적용 결과는 서버가 한 트랜잭션에서 바로 처리하고,
--     평가용 기록은 activity_events에 남긴다.
--
-- 규칙: 열거형은 text + CHECK. 보관함 안의 관계는 (account_id, id) 복합 FK로 강제.
-- '소프트 참조'라고 적은 열은 일부러 FK를 두지 않는다(삭제 뒤에도 ID를 기억해야 함).
-- =============================================================================

CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- =============================================================================
-- 1. 인증
-- =============================================================================

-- 계정 = (공급자, 공급자 주체 ID)와 1:1. 삭제된 계정의 신원으로 다시 로그인하면 새 빈 계정.
CREATE TABLE accounts (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    status        text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'deleting', 'deleted')),
    provider      text NOT NULL CHECK (provider IN ('email', 'google', 'kakao')),
    subject       text NOT NULL,          -- email: 정규화한 이메일 / google: sub / kakao: 회원번호
    display_name  text,
    created_at    timestamptz NOT NULL DEFAULT now(),
    deleted_at    timestamptz
);
CREATE UNIQUE INDEX ux_accounts_identity ON accounts (provider, subject) WHERE status <> 'deleted';

-- 핵심 기능 개발 동안만 쓰는 이메일 인증 코드. Google·카카오 도입 때 테이블째 제거.
CREATE TABLE email_login_codes (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    email_norm  text NOT NULL,
    code_hash   text NOT NULL,
    attempts    int NOT NULL DEFAULT 0,
    expires_at  timestamptz NOT NULL,
    used_at     timestamptz,              -- 한 번 쓰면 무효
    created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_email_codes_recent ON email_login_codes (email_norm, created_at DESC);

-- 로그인마다 하나. 인증 실패 코드는 계정 상태로 가린다:
-- 세션 없음·폐기·만료 → session_invalid / 계정 deleting·deleted → account_deleted
CREATE TABLE device_sessions (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id         uuid NOT NULL REFERENCES accounts(id),
    device_install_id  text NOT NULL,
    token_hash         bytea NOT NULL UNIQUE,
    created_at         timestamptz NOT NULL DEFAULT now(),
    last_used_at       timestamptz NOT NULL DEFAULT now(),
    expires_at         timestamptz NOT NULL,
    revoked_at         timestamptz
);

-- =============================================================================
-- 2. 저장 자료
-- =============================================================================

-- 실제로 받은 원본 하나. 확보한 링크 내용도 여기 둔다.
CREATE TABLE materials (
    id                      uuid PRIMARY KEY,       -- 앱이 만든 자료 ID = 업로드 멱등 키
    account_id              uuid NOT NULL REFERENCES accounts(id),
    kind                    text NOT NULL CHECK (kind IN ('image', 'link', 'text')),
    input_path              text NOT NULL CHECK (input_path IN
                                ('camera', 'photo_import', 'share_in', 'link_input', 'text_input')),
    -- 원본 (받은 그대로)
    original_key            text,                   -- 원본 저장소 키 (image)
    original_sha256         text,                   -- 입력 지문 재료
    content_type            text,
    byte_size               bigint,
    thumbnail_key           text,
    url                     text,                   -- link
    text_body               text,                   -- text
    shared_url              text,                   -- 공유로 함께 받은 링크 (실제로 받은 것만)
    shared_text             text,
    -- 기기에서 온 기록
    saved_at                timestamptz NOT NULL,   -- 사용자가 저장한 시각 = 최근 저장순 기준
    captured_at             timestamptz,
    capture_lat             double precision,
    capture_lng             double precision,
    location_enabled        boolean NOT NULL DEFAULT false,  -- 사진별 위치 사용 (기본 꺼짐)
    memo                    text,
    supplement_for_item_id  uuid,                   -- 보완 사진이면 원래 항목
    -- 확보한 링크 내용 (link)
    link_fetch_status       text CHECK (link_fetch_status IN ('fetched', 'failed')),
    link_fetch_error        text,
    link_title              text,
    link_body               text,
    link_image_key          text,
    link_content_hash       text,                   -- 제목 + 본문 앞부분 해시 (입력 지문 재료)
    -- 서버
    server_saved_at         timestamptz NOT NULL DEFAULT now(),
    last_viewed_at          timestamptz,
    UNIQUE (account_id, id),
    CHECK (   (kind = 'image' AND original_key IS NOT NULL)
           OR (kind = 'link'  AND url IS NOT NULL)
           OR (kind = 'text'  AND text_body IS NOT NULL)),
    CHECK (NOT location_enabled OR (capture_lat IS NOT NULL AND capture_lng IS NOT NULL)),
    CHECK ((link_fetch_status = 'failed') = (link_fetch_error IS NOT NULL))
);
CREATE INDEX ix_materials_recent ON materials (account_id, saved_at DESC);
CREATE INDEX ix_materials_memo_trgm ON materials USING gin (memo gin_trgm_ops);
CREATE INDEX ix_materials_link_trgm ON materials USING gin ((left(link_body, 2000)) gin_trgm_ops);

-- =============================================================================
-- 3. 자료 속 대상 항목
-- =============================================================================

CREATE TABLE items (
    id                    uuid PRIMARY KEY DEFAULT gen_random_uuid(),  -- 재분석에도 유지되는 ID
    account_id            uuid NOT NULL,
    material_id           uuid NOT NULL,
    mention_no            int NOT NULL,           -- 표시 순서 (재분석 대응 근거로 쓰지 않음)
    anchor                jsonb NOT NULL DEFAULT '[]',  -- 원본 위치의 단서 → 재분석 항목 대응
    clues                 jsonb NOT NULL DEFAULT '[]',  -- [{text, location, basis: original|user}]
    identification        text NOT NULL CHECK (identification IN
                              ('identified', 'candidate', 'undeterminable', 'not_needed')),
    supplement_needed     text NOT NULL DEFAULT 'none' CHECK (supplement_needed IN
                              ('none', 'missing_clues', 'conflicting_clues', 'hard_to_read')),
    search_outcome        text CHECK (search_outcome IN
                              ('search_no_candidates', 'search_failed', 'search_ambiguous', 'search_resolved')),
    -- 연결 판단 중 item_links로 표현되지 않는 결과만. NULL = 아직 판단 전.
    link_outcome          text CHECK (link_outcome IN ('held', 'no_match')),  -- 판단 불가 보류 / 모두 다름·후보 없음
    input_fingerprint     text,   -- 마지막으로 적용한 분석의 입력 지문 (Q1)
    deferred_fingerprint  text,   -- '나중에 확인' 당시 지문. input_fingerprint와 같으면 미룬 상태 (Q3)
    created_at            timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, id),
    FOREIGN KEY (account_id, material_id) REFERENCES materials (account_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_items_material ON items (material_id, mention_no);

ALTER TABLE materials ADD FOREIGN KEY (account_id, supplement_for_item_id)
    REFERENCES items (account_id, id) ON DELETE SET NULL (supplement_for_item_id);

-- =============================================================================
-- 4. 정리 — 분류값과 정보값
-- =============================================================================

-- 분류 기준(종류·주제·지역)은 고정, 값은 보관함마다 자유. 지역은 상위 지역을 가리킨다.
-- 시·도/시·군·구 목록은 코드 안 정적 파일에서 필요할 때 만든다.
CREATE TABLE class_values (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id  uuid NOT NULL REFERENCES accounts(id),
    axis        text NOT NULL CHECK (axis IN ('kind', 'topic', 'region')),
    name        text NOT NULL,
    name_norm   text NOT NULL,
    parent_id   uuid,
    created_by  text NOT NULL CHECK (created_by IN ('ai', 'user')),  -- user 값은 자동 병합 금지
    created_at  timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, id),
    UNIQUE NULLS NOT DISTINCT (account_id, axis, parent_id, name_norm),
    FOREIGN KEY (account_id, parent_id) REFERENCES class_values (account_id, id),
    CHECK (axis = 'region' OR parent_id IS NULL)
);
CREATE INDEX ix_class_values_trgm ON class_values USING gin (name_norm gin_trgm_ops);

-- 정보값: 자료(item_id NULL) 또는 항목에 붙는 제목·요약·키워드·대상명·분류·속성.
-- (material_id, item_id, field, key)가 한 칸이고, 그 칸에 들어온 모든 값과 상태를 한 표에 둔다.
--
-- 사용자 보호: 칸 안에 basis='user'이거나 state가 dismissed·removed인 행이 하나라도 있으면
--             그 칸은 보호되어 이후 AI 값은 proposed로만 들어온다.
-- 입력 지문 (Q1): AI에 들어간 입력만 해시한다.
--   넣는 것: 원본 해시(original_sha256 | url | text_body), link_content_hash, 위치 사용 여부와 좌표,
--            (항목 값이면) 사용자 단서 + 보완 사진 자료 ID, 근거 종류
--   빼는 것: 모델 ID, 프롬프트·스키마 버전, 처리 회차·재시도, AI 문구, 웹 검색 결과
--   같은 지문 + 같은 근거 종류면 값이 달라도 제안을 만들지 않는다.
CREATE TABLE info_values (
    id                 uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id         uuid NOT NULL,
    material_id        uuid NOT NULL,
    item_id            uuid,
    field              text NOT NULL CHECK (field IN
                           ('descriptive_title', 'summary', 'page_kind', 'source_title', 'source_author', 'source_url',
                            'target_name', 'identity_unit', 'target_type',
                            'keyword', 'classification', 'attribute')),
    key                text NOT NULL DEFAULT '',  -- attribute: 속성 이름 / classification: kind|topic|region
    value_text         text NOT NULL,
    value_norm         text NOT NULL,
    class_value_id     uuid,
    basis              text NOT NULL CHECK (basis IN ('original', 'inferred', 'searched', 'user')),
    location_based     boolean NOT NULL DEFAULT false,
    state              text NOT NULL CHECK (state IN
                           ('current',      -- 현재 적용값
                            'conflict',     -- 현재값과 충돌하는 값 (확정하지 않음)
                            'proposed',     -- 보호된 칸에 온 변경 제안
                            'superseded',   -- 이전 적용값 (근거 기록 보존)
                            'dismissed',    -- '지금 값 유지'로 거절된 제안
                            'removed')),    -- 사용자가 제거한 값 (같은 근거로 되살리지 않음)
    input_fingerprint  text,
    evidence           jsonb NOT NULL DEFAULT '[]',  -- [{kind, url, title, excerpt, ref_no}]
    job_id             bigint,                -- 소프트 참조
    created_at         timestamptz NOT NULL DEFAULT now(),
    decided_at         timestamptz,
    FOREIGN KEY (account_id, material_id) REFERENCES materials (account_id, id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, item_id) REFERENCES items (account_id, id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, class_value_id) REFERENCES class_values (account_id, id),
    CHECK (field NOT IN ('target_name', 'identity_unit', 'target_type') OR item_id IS NOT NULL),
    CHECK (field NOT IN ('descriptive_title', 'summary', 'page_kind', 'source_title', 'source_author', 'source_url')
           OR item_id IS NULL),
    CHECK ((field IN ('classification', 'attribute')) = (key <> '')),
    CHECK (field <> 'classification' OR key IN ('kind', 'topic', 'region')),
    CHECK ((field = 'classification') = (class_value_id IS NOT NULL)),
    CHECK ((basis = 'user') = (input_fingerprint IS NULL))
);
-- 단일값 칸의 현재값은 하나, 다중값 칸은 같은 값이 하나
CREATE UNIQUE INDEX ux_info_single_current ON info_values (material_id, item_id, field, key) NULLS NOT DISTINCT
    WHERE state = 'current' AND field NOT IN ('keyword', 'classification', 'attribute');
CREATE UNIQUE INDEX ux_info_multi_current ON info_values (material_id, item_id, field, key, value_norm) NULLS NOT DISTINCT
    WHERE state = 'current';
CREATE INDEX ix_info_item ON info_values (item_id) WHERE item_id IS NOT NULL;
CREATE INDEX ix_info_material ON info_values (material_id, field);
CREATE INDEX ix_info_trgm ON info_values USING gin (value_norm gin_trgm_ops) WHERE state = 'current';
CREATE INDEX ix_info_class ON info_values (class_value_id) WHERE state = 'current';

-- =============================================================================
-- 5. 대상·연결·지도
-- =============================================================================

-- 대상에는 사용자 직접 값만 둔다. 이름·종류 같은 대표 정보는 target_summary 뷰가 계산한다.
CREATE TABLE targets (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id      uuid NOT NULL REFERENCES accounts(id),
    target_type     text NOT NULL CHECK (target_type IN ('place', 'product', 'content', 'general', 'other')),  -- 내부용: 장소 대상에만 위치 카드
    memo            text,
    last_viewed_at  timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, id)
);

-- 항목 ↔ 대상의 모든 관계: 후보·현재 연결·거절·해제·대상 삭제를 한 표의 상태로.
-- 같은 근거 억제: (item_id, target_id, input_fingerprint)에 rejected·unlinked가 있으면 다시 붙이거나 제안하지 않는다.
--                대상이 삭제되면 행은 target_deleted로 남고 target_id는 비워진다.
--                (item_id, input_fingerprint)에 target_deleted가 있으면 어느 대상에도 같은 근거로 다시 붙이지 않는다.
CREATE TABLE item_links (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id          uuid NOT NULL,
    item_id             uuid NOT NULL,
    target_id           uuid,
    status              text NOT NULL CHECK (status IN
                            ('candidate',       -- 사용자 확인을 기다리는 후보
                             'linked',          -- 현재 연결 (항목당 하나)
                             'rejected',        -- 해당 없음
                             'unlinked',        -- 해제·재연결로 끝난 연결
                             'target_deleted')),-- 대상 삭제로 끝난 연결
    origin              text CHECK (origin IN ('auto', 'user')),
    judgment            text CHECK (judgment IN ('same', 'different', 'hold')),
    needs_confirmation  boolean NOT NULL DEFAULT false,  -- 연결은 유지, 공유는 공개 보류
    detail              jsonb NOT NULL DEFAULT '{}',     -- {deciding_clues, matches, differences, reason}
    input_fingerprint   text NOT NULL,                   -- 당시 그 항목의 입력 지문
    created_at          timestamptz NOT NULL DEFAULT now(),
    ended_at            timestamptz,
    FOREIGN KEY (account_id, item_id) REFERENCES items (account_id, id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, target_id) REFERENCES targets (account_id, id) ON DELETE SET NULL (target_id),
    CHECK (target_id IS NOT NULL OR status = 'target_deleted'),
    CHECK (status <> 'linked' OR origin IS NOT NULL),
    CHECK (NOT needs_confirmation OR status = 'linked')
);
CREATE UNIQUE INDEX ux_links_current   ON item_links (item_id) WHERE status = 'linked';
CREATE UNIQUE INDEX ux_links_candidate ON item_links (item_id, target_id) WHERE status = 'candidate';
CREATE INDEX ix_links_target   ON item_links (target_id) WHERE status = 'linked';
CREATE INDEX ix_links_suppress ON item_links (item_id, input_fingerprint) WHERE status IN ('rejected', 'unlinked', 'target_deleted');

-- 지도 정보: 확인된 지도 링크 / 근거 있는 좌표 / 미확정 검색 단서. 동일 대상 판단과 무관.
CREATE TABLE map_infos (
    id                  uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id          uuid NOT NULL,
    target_id           uuid NOT NULL,
    source_material_id  uuid,              -- 근거가 된 자료 (확인할 내용을 자료별로 묶는 데 씀)
    kind                text NOT NULL CHECK (kind IN ('map_link', 'coordinate', 'search_clue')),
    url                 text,
    lat                 double precision,
    lng                 double precision,
    place_name          text,
    address             text,
    region_text         text,
    origin              text NOT NULL CHECK (origin IN ('auto', 'user')),
    -- #65: 새 근거가 지금 위치와 다르면 conflict로만 남긴다(proposed는 쓰지 않음). dismissed = '지금 위치 유지'.
    state               text NOT NULL CHECK (state IN ('current', 'conflict', 'superseded', 'dismissed')),
    input_fingerprint   text,
    evidence            jsonb NOT NULL DEFAULT '{}',  -- 자동 값의 근거 {from: map_url|address|name}
    created_at          timestamptz NOT NULL DEFAULT now(),
    FOREIGN KEY (account_id, target_id) REFERENCES targets (account_id, id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, source_material_id) REFERENCES materials (account_id, id) ON DELETE SET NULL (source_material_id),
    CHECK (kind <> 'map_link'    OR url IS NOT NULL),
    CHECK (kind <> 'coordinate'  OR (lat IS NOT NULL AND lng IS NOT NULL)),
    CHECK (kind <> 'search_clue' OR coalesce(place_name, address, region_text) IS NOT NULL),
    CHECK ((origin = 'user') = (input_fingerprint IS NULL))
);
CREATE UNIQUE INDEX ux_map_current ON map_infos (target_id) WHERE state = 'current';

-- =============================================================================
-- 6. 묶음
-- =============================================================================

CREATE TABLE bundles (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id      uuid NOT NULL REFERENCES accounts(id),
    name            text NOT NULL,
    origin          text NOT NULL CHECK (origin IN ('manual', 'suggestion')),
    open_count      int NOT NULL DEFAULT 0,   -- 자주 여는 묶음
    last_opened_at  timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    UNIQUE (account_id, id)
);

CREATE TABLE bundle_materials (
    account_id   uuid NOT NULL,
    bundle_id    uuid NOT NULL,
    material_id  uuid NOT NULL,
    added_via    text NOT NULL CHECK (added_via IN ('manual', 'suggestion')),
    added_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (bundle_id, material_id),
    FOREIGN KEY (account_id, bundle_id) REFERENCES bundles (account_id, id) ON DELETE CASCADE,
    FOREIGN KEY (account_id, material_id) REFERENCES materials (account_id, id) ON DELETE CASCADE
);
CREATE INDEX ix_bundle_materials_mat ON bundle_materials (material_id);

-- 목적 질문과 묶음 추가 후보. 목적 확인 기록과 억제 기록도 이 표의 상태로 남긴다.
--   목적 질문 응답: 묶음 만들기 검토 → accepted / 확인만 → confirmed_only / 아니에요 → rejected / 나중에 → deferred
--   자료 빼기·묶음 삭제 → 같은 지문의 suppressed 행을 남긴다.
--   같은 kind + fingerprint로 rejected·suppressed 행이 있으면 다시 제안하지 않는다.
CREATE TABLE suggestions (
    id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id    uuid NOT NULL REFERENCES accounts(id),
    kind          text NOT NULL CHECK (kind IN ('purpose_question', 'bundle_addition')),
    bundle_id     uuid,
    purpose_text  text,                       -- 확인된 목적
    common_clues  jsonb NOT NULL DEFAULT '[]',
    material_ids  uuid[] NOT NULL,            -- 근거 자료 / 추가 후보 (소프트 참조)
    fingerprint   text NOT NULL,              -- 근거 자료 집합 + 공통 단서
    status        text NOT NULL DEFAULT 'shown' CHECK (status IN
                      ('shown', 'accepted', 'confirmed_only', 'rejected', 'deferred', 'suppressed')),
    apply_error   text,                       -- 묶음 만들기·추가 실패 → 확인할 내용의 처리 문제
    created_at    timestamptz NOT NULL DEFAULT now(),
    responded_at  timestamptz,
    FOREIGN KEY (account_id, bundle_id) REFERENCES bundles (account_id, id) ON DELETE SET NULL (bundle_id)
);
CREATE INDEX ix_suggestions_lookup ON suggestions (account_id, kind, fingerprint);

-- =============================================================================
-- 7. 공유
-- =============================================================================

-- 공유 페이지 하나에 현재 공개 버전 스냅샷과 현재 공개 제약을 함께 둔다.
--   content: 미리보기로 확인한 내용. 갱신하면 통째로 바꾼다.
--     {target_name, include: {ai, memo, map},
--      entries: [{id, kind: material|ai_description|memo|map_info, material_id?, map_info_id?, depends_on: [material_id], ...}]}
--   제약 배열은 갱신이 건드리지 않는다 (held만 사용자가 다시 포함할 때 뺀다).
CREATE TABLE share_pages (
    id                     uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id             uuid NOT NULL,
    target_id              uuid,
    token                  text NOT NULL UNIQUE,
    status                 text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'ended')),
    end_reason             text CHECK (end_reason IN
                               ('user_ended', 'target_deleted', 'no_public_materials', 'account_deleted')),
    content                jsonb NOT NULL,
    content_version        int NOT NULL DEFAULT 1,
    excluded_material_ids  uuid[] NOT NULL DEFAULT '{}',  -- 영구: 자료 삭제·연결 해제·재연결
    held_material_ids      uuid[] NOT NULL DEFAULT '{}',  -- 연결 확인 필요
    hidden_map_ids         uuid[] NOT NULL DEFAULT '{}',  -- 지도 정보 오류 확정
    created_at             timestamptz NOT NULL DEFAULT now(),
    updated_at             timestamptz NOT NULL DEFAULT now(),
    ended_at               timestamptz,
    FOREIGN KEY (account_id, target_id) REFERENCES targets (account_id, id) ON DELETE SET NULL (target_id),
    CHECK ((status = 'ended') = (end_reason IS NOT NULL)),
    CHECK (status = 'ended' OR target_id IS NOT NULL)
);
CREATE UNIQUE INDEX ux_share_active ON share_pages (target_id) WHERE status = 'active';

-- =============================================================================
-- 8. 분석 작업과 기록
-- =============================================================================

-- AI 예산 소진: waiting_budget 작업이 하나라도 있으면 새 작업을 가져가지 않는다.
-- 재개는 주기적 확인(repick.analysis.cost-cap.check-interval)이 waiting_budget을 등록 순서대로 queued로 되돌린다.
CREATE TABLE jobs (
    id                    bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id            uuid NOT NULL REFERENCES accounts(id),
    kind                  text NOT NULL CHECK (kind IN
                              ('organize_material', 'enrich_item', 'reanalyze_material', 'delete_account_data')),
    material_id           uuid,                   -- 소프트 참조 (적용 직전 존재 확인)
    item_id               uuid,                   -- 소프트 참조
    options               jsonb NOT NULL DEFAULT '{}',  -- reanalyze: {"use_location": false}
    location_at_enqueue   boolean,                -- 등록 뒤 위치 사용이 꺼지면 결과를 적용하지 않음
    status                text NOT NULL DEFAULT 'queued' CHECK (status IN
                              ('queued', 'running', 'succeeded', 'retry_wait', 'failed', 'waiting_budget', 'cancelled')),
    attempts              int NOT NULL DEFAULT 0,
    run_after             timestamptz NOT NULL DEFAULT now(),
    lease_owner           text,
    lease_expires_at      timestamptz,
    usage_search_count    int NOT NULL DEFAULT 0,             -- 작업 전체 누적: 검색 3회·60초·$0.05
    usage_cost_usd        numeric(10, 6) NOT NULL DEFAULT 0,
    usage_elapsed_ms      bigint NOT NULL DEFAULT 0,
    error_stage           text,                   -- A / B1 / B2 / LINK / LINK_FETCH
    error_class           text CHECK (error_class IN ('transient', 'permanent', 'budget_exhausted', 'schema_violation')),
    error_message         text,
    created_at            timestamptz NOT NULL DEFAULT now(),
    finished_at           timestamptz,
    CHECK ((status = 'running') = (lease_owner IS NOT NULL AND lease_expires_at IS NOT NULL)),
    CHECK (kind = 'delete_account_data' OR material_id IS NOT NULL)
);
CREATE INDEX ix_jobs_ready    ON jobs (run_after, id) WHERE status IN ('queued', 'retry_wait');
CREATE INDEX ix_jobs_lease    ON jobs (lease_expires_at) WHERE status = 'running';
CREATE INDEX ix_jobs_material ON jobs (material_id, id DESC);

-- 모델(및 링크 확보) 호출 한 번 = 한 행. 평가·논문 표 재현용.
CREATE TABLE analysis_runs (
    id                bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    job_id            bigint NOT NULL REFERENCES jobs(id),
    attempt           int NOT NULL,
    stage             text NOT NULL CHECK (stage IN ('A', 'B1', 'B2', 'LINK', 'LINK_FETCH')),
    model             text,
    prompt_version    text,
    schema_version    text,
    input_transform   jsonb NOT NULL DEFAULT '{}',
    input_tokens      int,
    output_tokens     int,
    search_count      int NOT NULL DEFAULT 0,
    cost_usd          numeric(10, 6),
    latency_ms        int,
    outcome           text NOT NULL CHECK (outcome IN
                          ('ok', 'transient_error', 'permanent_error', 'budget_exhausted', 'schema_violation', 'fetch_failed')),
    canned_response   boolean NOT NULL DEFAULT false,
    eval_condition    text CHECK (eval_condition IN ('raw_list', 'ai_organize', 'with_linking')),
    started_at        timestamptz NOT NULL,
    output            jsonb                   -- B1 근거 목록 등 필요한 결과만
);
CREATE INDEX ix_runs_job  ON analysis_runs (job_id, attempt);
CREATE INDEX ix_runs_time ON analysis_runs (started_at);

-- 평가용 행동 기록: 연결·제안 응답과 적용 결과, 지도 열기·검색·복사 등.
CREATE TABLE activity_events (
    id              bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    account_id      uuid NOT NULL,            -- 소프트 참조
    event_type      text NOT NULL,            -- link_decision, suggestion_response, map_open_app, map_search, map_copy …
    subject_id      text,
    payload         jsonb NOT NULL DEFAULT '{}',
    eval_condition  text CHECK (eval_condition IN ('raw_list', 'ai_organize', 'with_linking')),
    occurred_at     timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX ix_activity_time ON activity_events (account_id, occurred_at);

-- =============================================================================
-- 9. 뷰 — 저장하지 않고 계산하는 것
-- =============================================================================

-- 자료 처리 상태 = 그 자료의 가장 최근 작업 상태
CREATE VIEW material_processing AS
SELECT m.id AS material_id,
       CASE
           WHEN j.id IS NULL OR j.status = 'succeeded' THEN 'done'
           WHEN j.status = 'waiting_budget'            THEN 'waiting_budget'
           WHEN j.status = 'failed'                    THEN 'problem'
           WHEN j.status = 'cancelled'                 THEN 'done'
           ELSE 'processing'
       END AS processing_state,
       j.error_stage, j.error_class
FROM materials m
LEFT JOIN LATERAL (
    SELECT * FROM jobs WHERE jobs.material_id = m.id AND jobs.kind <> 'delete_account_data'
    ORDER BY id DESC LIMIT 1) j ON true;

-- 대상 대표 정보: 현재 연결된 항목들의 현재 정보값에서 계산한다.
--   이름이 둘 이상이면 충돌 / 종류는 대상 탭 칩과 카드 부제에 쓴다 (Q2)
--   kind_ids: 항목 범위 + 자료 전체 범위의 종류를 연결된 항목 수가 많은 순으로
CREATE VIEW target_summary AS
SELECT t.id AS target_id, t.account_id,
       count(DISTINCT l.item_id)                                                           AS linked_count,
       max(l.created_at)                                                                   AS last_linked_at,
       array_remove(array_agg(DISTINCT v.value_text), NULL)                                AS names,
       (SELECT array_agg(k.class_value_id ORDER BY k.n DESC, k.class_value_id)
        FROM (SELECT kv.class_value_id, count(DISTINCT kl.item_id) AS n
              FROM item_links kl
              JOIN items ki ON ki.id = kl.item_id
              JOIN info_values kv ON kv.material_id = ki.material_id
                                 AND (kv.item_id = ki.id OR kv.item_id IS NULL)
              WHERE kl.target_id = t.id AND kl.status = 'linked'
                AND kv.state = 'current' AND kv.field = 'classification' AND kv.key = 'kind'
              GROUP BY kv.class_value_id) k)                                               AS kind_ids,
       array_agg(DISTINCT l.item_id) FILTER (WHERE l.item_id IS NOT NULL)                  AS source_item_ids
FROM targets t
LEFT JOIN item_links l ON l.target_id = t.id AND l.status = 'linked'
LEFT JOIN items i ON i.id = l.item_id
LEFT JOIN info_values v ON v.item_id = i.id AND v.state = 'current' AND v.field = 'target_name'
GROUP BY t.id, t.account_id;

-- 확인할 내용: 자료별로 묶이는 항목별 할 일.
--   deferred = 그 항목을 '나중에 확인'했고 그 뒤 새 근거(새 지문)가 없음 (Q3)
--   홈 배지 = category='confirm' AND NOT deferred 인 material_id 수
CREATE VIEW review_items AS
WITH item_tasks AS (
    SELECT i.account_id, i.material_id, i.id AS item_id, 'link_candidates' AS kind, NULL::text AS ref_id
    FROM items i WHERE EXISTS (SELECT 1 FROM item_links l WHERE l.item_id = i.id AND l.status = 'candidate')
    UNION ALL
    SELECT i.account_id, i.material_id, i.id, 'link_held', NULL FROM items i WHERE i.link_outcome = 'held'
    UNION ALL
    SELECT l.account_id, i.material_id, i.id, 'link_needs_confirmation', l.id::text
    FROM item_links l JOIN items i ON i.id = l.item_id WHERE l.status = 'linked' AND l.needs_confirmation
    UNION ALL
    SELECT v.account_id, v.material_id, v.item_id, 'value_proposal', v.id::text
    FROM info_values v WHERE v.state = 'proposed'
)
SELECT t.account_id, t.material_id, t.item_id, 'confirm' AS category, t.kind, t.ref_id,
       (i.deferred_fingerprint IS NOT NULL AND i.deferred_fingerprint = i.input_fingerprint) AS deferred
FROM item_tasks t LEFT JOIN items i ON i.id = t.item_id
UNION ALL
SELECT mi.account_id, mi.source_material_id, NULL, 'confirm', 'map_conflict', mi.id::text, false
FROM map_infos mi WHERE mi.state = 'conflict' AND mi.source_material_id IS NOT NULL
UNION ALL
SELECT m.account_id, m.id, NULL, 'problem', 'processing_failed', NULL, false
FROM materials m JOIN material_processing p ON p.material_id = m.id WHERE p.processing_state = 'problem'
UNION ALL
SELECT s.account_id, NULL, NULL, 'problem', 'apply_failed', s.id::text, false
FROM suggestions s WHERE s.apply_error IS NOT NULL;
