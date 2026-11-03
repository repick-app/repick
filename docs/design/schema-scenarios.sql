-- =============================================================================
-- repick 서버 스키마 v1 검증 시나리오 — 검사 36개
-- 실행: 빈 PostgreSQL 15 이상 DB에 schema-draft.sql을 적용한 뒤, 슈퍼유저로
--   psql -d <db> -f docs/design/schema-draft.sql
--   psql -d <db> -f docs/design/schema-scenarios.sql      → 마지막 줄 ALL SCENARIOS PASSED
-- 시나리오 전용 DB에서만 돈다(시작할 때 모든 테이블을 비운다). 다시 실행해도 된다.
-- SKIP LOCKED 검사는 두 번째 세션이 필요해 dblink로 같은 DB에 접속한다.
--
-- ID 규칙: 1… 자료, 2… 항목, 3… 대상, 4… 분류값, 7… 공유
-- =============================================================================
\set ON_ERROR_STOP on
\o /dev/null

DO $$ BEGIN
    IF EXISTS (SELECT 1 FROM accounts WHERE subject NOT LIKE '%@scenario.test') THEN
        RAISE EXCEPTION 'schema-scenarios.sql: 시나리오 전용 DB에서만 실행하세요 (실제 계정이 있음)';
    END IF;
END $$;
TRUNCATE accounts, email_login_codes, device_sessions, materials, items, class_values, info_values,
         targets, item_links, map_infos, bundles, bundle_materials, suggestions, share_pages,
         jobs, analysis_runs, activity_events RESTART IDENTITY CASCADE;
CREATE EXTENSION IF NOT EXISTS dblink;

-- ---------------------------------------------------------------------------
-- 검사 도구
-- ---------------------------------------------------------------------------
CREATE TEMP TABLE scenario_checks (no serial, label text NOT NULL);

CREATE FUNCTION pg_temp.ok(label text, cond boolean) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAIL: %', label; END IF;
    INSERT INTO scenario_checks (label) VALUES (label);
END $$;

-- stmt가 무결성 제약(23xxx)으로 거절돼야 통과. 거절되면 그 문장의 효과는 남지 않는다.
CREATE FUNCTION pg_temp.rejects(label text, stmt text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN
    BEGIN
        EXECUTE stmt;
    EXCEPTION WHEN integrity_constraint_violation THEN
        INSERT INTO scenario_checks (label) VALUES (label);
        RETURN;
    END;
    RAISE EXCEPTION 'FAIL (거절되지 않음): %', label;
END $$;

-- 같은 근거 억제: 그 항목의 같은 지문으로 해당 대상이 거절·해제됐거나, 연결했던 대상이 삭제됐다.
CREATE FUNCTION pg_temp.suppressed(p_item uuid, p_target uuid, p_fp text) RETURNS boolean LANGUAGE sql AS $$
    SELECT EXISTS (SELECT 1 FROM item_links
                   WHERE item_id = p_item AND input_fingerprint = p_fp
                     AND (status IN ('rejected', 'unlinked') AND target_id = p_target
                          OR status = 'target_deleted'))
$$;

-- 사용자 보호 칸: user 값이나 dismissed·removed가 하나라도 있으면 AI 값은 proposed로만 들어온다.
CREATE FUNCTION pg_temp.protected(p_material uuid, p_item uuid, p_field text, p_key text) RETURNS boolean LANGUAGE sql AS $$
    SELECT EXISTS (SELECT 1 FROM info_values
                   WHERE material_id = p_material AND item_id IS NOT DISTINCT FROM p_item
                     AND field = p_field AND key = p_key
                     AND (basis = 'user' OR state IN ('dismissed', 'removed')))
$$;

-- 항목이 분류값(하위 지역 포함)에 해당하는가. 자료 전체 범위(item_id NULL) 분류도 그 자료의 항목에 적용된다.
CREATE FUNCTION pg_temp.item_in(p_item uuid, p_root uuid) RETURNS boolean LANGUAGE sql AS $$
    WITH RECURSIVE tree AS (
        SELECT id FROM class_values WHERE id = p_root
        UNION ALL
        SELECT c.id FROM class_values c JOIN tree ON c.parent_id = tree.id)
    SELECT EXISTS (SELECT 1 FROM items i
                   JOIN info_values v ON v.material_id = i.material_id AND (v.item_id = i.id OR v.item_id IS NULL)
                   WHERE i.id = p_item AND v.state = 'current' AND v.field = 'classification'
                     AND v.class_value_id IN (SELECT id FROM tree))
$$;

CREATE FUNCTION pg_temp.classify(p_account uuid, p_material uuid, p_item uuid, p_axis text, p_class uuid)
RETURNS void LANGUAGE sql AS $$
    INSERT INTO info_values (account_id, material_id, item_id, field, key, value_text, value_norm,
                             class_value_id, basis, state, input_fingerprint)
    SELECT p_account, p_material, p_item, 'classification', p_axis, name, name_norm, id, 'inferred', 'current', 'fp'
    FROM class_values WHERE id = p_class
$$;

-- 홈 배지 = 미루지 않은 확인할 내용이 있는 자료 수
CREATE FUNCTION pg_temp.badge() RETURNS bigint LANGUAGE sql AS $$
    SELECT count(DISTINCT material_id) FROM review_items WHERE category = 'confirm' AND NOT deferred
$$;

-- 공유 페이지에서 지금 보이는 항목: 제외 자료와 그 자료에 기댄 항목을 숨긴다.
CREATE FUNCTION pg_temp.visible_entries(p_share uuid) RETURNS text[] LANGUAGE sql AS $$
    SELECT array_agg(e->>'id' ORDER BY e->>'id')
    FROM share_pages s, jsonb_array_elements(s.content->'entries') e
    WHERE s.id = p_share
      AND NOT coalesce((e->>'material_id')::uuid = ANY (s.excluded_material_ids), false)
      AND NOT EXISTS (SELECT 1 FROM jsonb_array_elements_text(coalesce(e->'depends_on', '[]')) d
                      WHERE d::uuid = ANY (s.excluded_material_ids))
$$;

-- ---------------------------------------------------------------------------
-- 공통 데이터: 계정 A·B, 자료 M1(사진, 항목 I1·I2)
-- ---------------------------------------------------------------------------
INSERT INTO accounts (id, provider, subject) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000000', 'email', 'a@scenario.test'),
    ('bbbbbbbb-0000-0000-0000-000000000000', 'email', 'b@scenario.test');

INSERT INTO materials (id, account_id, kind, input_path, original_key, saved_at)
SELECT ('10000000-0000-0000-0000-0000000000' || n)::uuid, 'aaaaaaaa-0000-0000-0000-000000000000',
       'image', 'camera', 'orig/' || n, now()
FROM unnest(ARRAY['01', '02', '03', '04', '05', '06', '07', '08']) n;

INSERT INTO items (id, account_id, material_id, mention_no, identification, input_fingerprint) VALUES
    ('20000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001', 1, 'identified', 'fp1'),
    ('20000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001', 2, 'identified', 'fp1b');

INSERT INTO targets (id, account_id, target_type) VALUES
    ('30000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'place'),
    ('30000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'place'),
    ('30000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000000', 'place'),
    ('30000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000000', 'place'),
    ('3bbbbbbb-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000000', 'place');

-- ---------------------------------------------------------------------------
-- 1. 보관함 경계 (2)
-- ---------------------------------------------------------------------------
SELECT pg_temp.rejects('01 보관함 경계: 다른 보관함의 대상에 연결 불가', $q$
    INSERT INTO item_links (account_id, item_id, target_id, status, input_fingerprint)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001',
            '3bbbbbbb-0000-0000-0000-000000000001', 'candidate', 'fp1') $q$);

SELECT pg_temp.rejects('02 보관함 경계: 다른 계정의 같은 자료 ID 거절', $q$
    INSERT INTO materials (id, account_id, kind, input_path, text_body, saved_at)
    VALUES ('10000000-0000-0000-0000-000000000001', 'bbbbbbbb-0000-0000-0000-000000000000',
            'text', 'text_input', 'x', now()) $q$);

-- ---------------------------------------------------------------------------
-- 2. 연결 (5)
-- ---------------------------------------------------------------------------
-- 같은 사진의 두 항목 I1·I2가 모두 T1에 연결
INSERT INTO item_links (account_id, item_id, target_id, status, origin, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001',
        '30000000-0000-0000-0000-000000000001', 'linked', 'auto', 'fp1'),
       ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000002',
        '30000000-0000-0000-0000-000000000001', 'linked', 'auto', 'fp1b');

SELECT pg_temp.rejects('03 연결: 항목당 현재 연결 하나', $q$
    INSERT INTO item_links (account_id, item_id, target_id, status, origin, input_fingerprint)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001',
            '30000000-0000-0000-0000-000000000002', 'linked', 'user', 'fp1') $q$);

-- 재연결: 기존 연결을 unlinked로 끝내고 새 대상에 연결 (한 트랜잭션)
UPDATE item_links SET status = 'unlinked', ended_at = now()
WHERE item_id = '20000000-0000-0000-0000-000000000001' AND status = 'linked';
INSERT INTO item_links (account_id, item_id, target_id, status, origin, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000001',
        '30000000-0000-0000-0000-000000000002', 'linked', 'user', 'fp1');

SELECT pg_temp.ok('04 연결: 재연결 뒤에도 현재 연결 하나',
    (SELECT array_agg(target_id) FROM item_links
     WHERE item_id = '20000000-0000-0000-0000-000000000001' AND status = 'linked')
    = ARRAY['30000000-0000-0000-0000-000000000002'::uuid]);

SELECT pg_temp.ok('05 연결: 해제한 대상은 같은 지문이면 억제',
    pg_temp.suppressed('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'fp1'));

SELECT pg_temp.ok('06 연결: 해제한 대상도 새 지문이면 허용',
    NOT pg_temp.suppressed('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000001', 'fp2'));

SELECT pg_temp.ok('07 연결: 같은 사진의 다른 항목은 영향 없음',
    EXISTS (SELECT 1 FROM item_links WHERE item_id = '20000000-0000-0000-0000-000000000002'
            AND target_id = '30000000-0000-0000-0000-000000000001' AND status = 'linked')
    AND NOT pg_temp.suppressed('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'fp1b')
    AND NOT pg_temp.suppressed('20000000-0000-0000-0000-000000000002', '30000000-0000-0000-0000-000000000001', 'fp1'));

-- ---------------------------------------------------------------------------
-- 3. 정보값 (4)
-- ---------------------------------------------------------------------------
INSERT INTO info_values (account_id, material_id, field, value_text, value_norm, basis, state, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001',
        'summary', '요약 1', '요약1', 'inferred', 'current', 'fp1');

SELECT pg_temp.rejects('08 정보값: 단일값 칸의 현재값은 하나', $q$
    INSERT INTO info_values (account_id, material_id, field, value_text, value_norm, basis, state, input_fingerprint)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001',
            'summary', '요약 2', '요약2', 'inferred', 'current', 'fp1') $q$);

SELECT pg_temp.rejects('09 정보값: 대상명은 항목 범위만', $q$
    INSERT INTO info_values (account_id, material_id, field, value_text, value_norm, basis, state, input_fingerprint)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001',
            'target_name', '카페', '카페', 'inferred', 'current', 'fp1') $q$);

SELECT pg_temp.rejects('10 정보값: 사용자 값엔 지문 없음', $q$
    INSERT INTO info_values (account_id, material_id, field, value_text, value_norm, basis, state, input_fingerprint)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001',
            'descriptive_title', '내 제목', '내제목', 'user', 'current', 'fp1') $q$);

INSERT INTO info_values (account_id, material_id, field, value_text, value_norm, basis, state)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000001',
        'descriptive_title', '내 제목', '내제목', 'user', 'current');

SELECT pg_temp.ok('11 정보값: 사용자가 고친 칸만 보호',
    pg_temp.protected('10000000-0000-0000-0000-000000000001', NULL, 'descriptive_title', '')
    AND NOT pg_temp.protected('10000000-0000-0000-0000-000000000001', NULL, 'summary', ''));

-- ---------------------------------------------------------------------------
-- 4. 검색 (5)
--   M2: 항목 I3 = 애월(제주 하위) + 서점, 이름 '블루보틀 성수점'
--   M3: 섞인 캡처 — I4 = 제주 + 카페, I5 = 서울 + 서점
--   M4: 자료 전체 범위 지역 = 제주, 항목 I6 = 서점
-- ---------------------------------------------------------------------------
INSERT INTO class_values (id, account_id, axis, name, name_norm, parent_id, created_by) VALUES
    ('40000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000', 'region', '제주', '제주', NULL, 'ai'),
    ('40000000-0000-0000-0000-000000000002', 'aaaaaaaa-0000-0000-0000-000000000000', 'region', '애월', '애월', '40000000-0000-0000-0000-000000000001', 'ai'),
    ('40000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000000', 'region', '서울', '서울', NULL, 'ai'),
    ('40000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000000', 'kind', '카페', '카페', NULL, 'ai'),
    ('40000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000000', 'kind', '서점', '서점', NULL, 'ai');

INSERT INTO items (id, account_id, material_id, mention_no, identification, input_fingerprint) VALUES
    ('20000000-0000-0000-0000-000000000003', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000002', 1, 'identified', 'fp'),
    ('20000000-0000-0000-0000-000000000004', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000003', 1, 'identified', 'fp'),
    ('20000000-0000-0000-0000-000000000005', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000003', 2, 'identified', 'fp'),
    ('20000000-0000-0000-0000-000000000006', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000004', 1, 'identified', 'fp');

SELECT pg_temp.classify('aaaaaaaa-0000-0000-0000-000000000000', m::uuid, i::uuid, a, c::uuid)
FROM (VALUES
    ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', 'region', '40000000-0000-0000-0000-000000000002'),
    ('10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003', 'kind',   '40000000-0000-0000-0000-000000000005'),
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000004', 'region', '40000000-0000-0000-0000-000000000001'),
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000004', 'kind',   '40000000-0000-0000-0000-000000000004'),
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000005', 'region', '40000000-0000-0000-0000-000000000003'),
    ('10000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000005', 'kind',   '40000000-0000-0000-0000-000000000005'),
    ('10000000-0000-0000-0000-000000000004', NULL,                                   'region', '40000000-0000-0000-0000-000000000001'),
    ('10000000-0000-0000-0000-000000000004', '20000000-0000-0000-0000-000000000006', 'kind',   '40000000-0000-0000-0000-000000000005')
) AS v (m, i, a, c);

INSERT INTO info_values (account_id, material_id, item_id, field, value_text, value_norm, basis, state, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000002', '20000000-0000-0000-0000-000000000003',
        'target_name', '블루보틀 성수점', '블루보틀성수점', 'original', 'current', 'fp');

-- '제주 + 서점'을 같은 항목에서 만족하는 자료 / 자료 안 어느 항목이든 각각 만족하는 자료
CREATE TEMP VIEW search_same_item AS
    SELECT DISTINCT i.material_id FROM items i
    WHERE pg_temp.item_in(i.id, '40000000-0000-0000-0000-000000000001')
      AND pg_temp.item_in(i.id, '40000000-0000-0000-0000-000000000005');
CREATE TEMP VIEW search_any_item AS
    SELECT m.id AS material_id FROM materials m
    WHERE EXISTS (SELECT 1 FROM items i WHERE i.material_id = m.id AND pg_temp.item_in(i.id, '40000000-0000-0000-0000-000000000001'))
      AND EXISTS (SELECT 1 FROM items i WHERE i.material_id = m.id AND pg_temp.item_in(i.id, '40000000-0000-0000-0000-000000000005'));

SELECT pg_temp.ok('12 검색: 같은 항목 조합 — 섞인 캡처는 결과에서 제외',
    NOT EXISTS (SELECT 1 FROM search_same_item WHERE material_id = '10000000-0000-0000-0000-000000000003'));

SELECT pg_temp.ok('13 검색: 섞인 캡처는 넣지 않은 자료로 분리',
    (SELECT array_agg(material_id) FROM (SELECT material_id FROM search_any_item
                                         EXCEPT SELECT material_id FROM search_same_item) x)
    = ARRAY['10000000-0000-0000-0000-000000000003'::uuid]);

SELECT pg_temp.ok('14 검색: 하위 지역(애월)이 제주 검색에 포함',
    EXISTS (SELECT 1 FROM search_same_item WHERE material_id = '10000000-0000-0000-0000-000000000002'));

SELECT pg_temp.ok('15 검색: 자료 전체 범위 분류가 항목에 적용',
    EXISTS (SELECT 1 FROM search_same_item WHERE material_id = '10000000-0000-0000-0000-000000000004'));

-- value_norm = 공백 제거 + 소문자. 검색어도 같게 정규화하고 <%(단어 유사도)로 찾는다.
SELECT pg_temp.ok('16 검색: 띄어쓰기가 다른 검색어도 trgm 일치',
    (SELECT array_agg(item_id) FROM info_values
     WHERE state = 'current' AND lower(regexp_replace('블루 보틀', '\s', '', 'g')) <% value_norm)
    = ARRAY['20000000-0000-0000-0000-000000000003'::uuid]
    AND NOT EXISTS (SELECT 1 FROM info_values WHERE state = 'current' AND '스타벅스' <% value_norm));

-- ---------------------------------------------------------------------------
-- 5. 대상 대표 정보 (3) — T3에 I3(서점), I6(서점), I4(카페) 연결
-- ---------------------------------------------------------------------------
INSERT INTO item_links (account_id, item_id, target_id, status, origin, input_fingerprint)
SELECT 'aaaaaaaa-0000-0000-0000-000000000000', i::uuid, '30000000-0000-0000-0000-000000000003', 'linked', 'auto', 'fp'
FROM unnest(ARRAY['20000000-0000-0000-0000-000000000003', '20000000-0000-0000-0000-000000000006',
                  '20000000-0000-0000-0000-000000000004']) i;

SELECT pg_temp.ok('17 대상 대표 정보: 연결된 항목에서 계산',
    (SELECT names = ARRAY['블루보틀 성수점'] AND linked_count = 3
     FROM target_summary WHERE target_id = '30000000-0000-0000-0000-000000000003'));

SELECT pg_temp.ok('18 대상 대표 정보: 종류 칩은 많은 종류 순',
    (SELECT kind_ids FROM target_summary WHERE target_id = '30000000-0000-0000-0000-000000000003')
    = ARRAY['40000000-0000-0000-0000-000000000005', '40000000-0000-0000-0000-000000000004']::uuid[]);

UPDATE item_links SET status = 'unlinked', ended_at = now()
WHERE item_id = '20000000-0000-0000-0000-000000000004' AND status = 'linked';

SELECT pg_temp.ok('19 대상 대표 정보: 연결을 빼면 그 종류도 빠짐',
    (SELECT kind_ids = ARRAY['40000000-0000-0000-0000-000000000005'::uuid] AND linked_count = 2
     FROM target_summary WHERE target_id = '30000000-0000-0000-0000-000000000003'));

-- ---------------------------------------------------------------------------
-- 6. 확인할 내용 (6) — M5: I7 연결 후보, I8 값 제안 / M6: 처리 실패
-- ---------------------------------------------------------------------------
INSERT INTO items (id, account_id, material_id, mention_no, identification, input_fingerprint) VALUES
    ('20000000-0000-0000-0000-000000000007', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000005', 1, 'identified', 'r1'),
    ('20000000-0000-0000-0000-000000000008', 'aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000005', 2, 'identified', 'r2');
INSERT INTO item_links (account_id, item_id, target_id, status, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000007',
        '30000000-0000-0000-0000-000000000001', 'candidate', 'r1');
INSERT INTO info_values (account_id, material_id, item_id, field, key, value_text, value_norm, basis, state, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000005', '20000000-0000-0000-0000-000000000008',
        'attribute', '가격', '5000원', '5000원', 'inferred', 'proposed', 'r2');

SELECT pg_temp.ok('20 확인할 내용: 후보·제안이 자료 단위로 배지에 잡힘',
    pg_temp.badge() = 1
    AND (SELECT count(*) FROM review_items WHERE material_id = '10000000-0000-0000-0000-000000000005') = 2);

UPDATE items SET deferred_fingerprint = input_fingerprint
WHERE material_id = '10000000-0000-0000-0000-000000000005';

SELECT pg_temp.ok('21 확인할 내용: 나중에 확인은 배지에서 빠지고 구역에 남음',
    pg_temp.badge() = 0
    AND (SELECT bool_and(deferred) AND count(*) = 2 FROM review_items
         WHERE material_id = '10000000-0000-0000-0000-000000000005'));

-- '다시 시도': 재분석 결과를 적용해도 입력이 같아 지문이 그대로다
UPDATE items SET input_fingerprint = 'r1' WHERE id = '20000000-0000-0000-0000-000000000007';
SELECT pg_temp.ok('22 확인할 내용: 같은 지문이면 미룬 상태 유지', pg_temp.badge() = 0);

-- 새 근거(보완 사진 등)로 지문이 바뀜
UPDATE items SET input_fingerprint = 'r1-new' WHERE id = '20000000-0000-0000-0000-000000000007';
SELECT pg_temp.ok('23 확인할 내용: 새 지문이면 다시 잡힘',
    pg_temp.badge() = 1
    AND NOT (SELECT deferred FROM review_items WHERE item_id = '20000000-0000-0000-0000-000000000007'));

INSERT INTO jobs (account_id, kind, material_id, status, error_stage, error_class, error_message, finished_at)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', 'organize_material', '10000000-0000-0000-0000-000000000006',
        'failed', 'A', 'permanent', 'boom', now());

SELECT pg_temp.ok('24 확인할 내용: 처리 문제는 배지 밖',
    pg_temp.badge() = 1
    AND EXISTS (SELECT 1 FROM review_items WHERE material_id = '10000000-0000-0000-0000-000000000006'
                AND category = 'problem' AND kind = 'processing_failed'));

INSERT INTO jobs (account_id, kind, material_id)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', 'reanalyze_material', '10000000-0000-0000-0000-000000000006');

SELECT pg_temp.ok('25 확인할 내용: 처리 상태는 가장 최근 작업에서 계산',
    (SELECT processing_state FROM material_processing WHERE material_id = '10000000-0000-0000-0000-000000000006') = 'processing'
    AND (SELECT processing_state FROM material_processing WHERE material_id = '10000000-0000-0000-0000-000000000001') = 'done'
    AND NOT EXISTS (SELECT 1 FROM review_items WHERE material_id = '10000000-0000-0000-0000-000000000006'));

-- ---------------------------------------------------------------------------
-- 7. 공유 (3) — T2 공유: M1·M7 자료, 각 자료에 기댄 AI 설명, 메모
-- ---------------------------------------------------------------------------
INSERT INTO share_pages (id, account_id, target_id, token, content) VALUES
    ('70000000-0000-0000-0000-000000000001', 'aaaaaaaa-0000-0000-0000-000000000000',
     '30000000-0000-0000-0000-000000000002', 'tok-1',
     '{"target_name": "T2", "include": {"ai": true, "memo": true, "map": false}, "entries": [
        {"id": "m1", "kind": "material", "material_id": "10000000-0000-0000-0000-000000000001"},
        {"id": "m7", "kind": "material", "material_id": "10000000-0000-0000-0000-000000000007"},
        {"id": "d1", "kind": "ai_description", "depends_on": ["10000000-0000-0000-0000-000000000001"]},
        {"id": "d7", "kind": "ai_description", "depends_on": ["10000000-0000-0000-0000-000000000007"]},
        {"id": "memo", "kind": "memo", "depends_on": []}]}');

SELECT pg_temp.rejects('26 공유: 대상당 활성 링크 하나', $q$
    INSERT INTO share_pages (account_id, target_id, token, content)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '30000000-0000-0000-0000-000000000002', 'tok-2', '{}') $q$);

-- 자료 삭제: 같은 트랜잭션에서 그 자료를 쓰는 공유의 제외 목록에 넣는다.
BEGIN;
UPDATE share_pages SET excluded_material_ids = excluded_material_ids || '10000000-0000-0000-0000-000000000007'::uuid
WHERE content->'entries' @> '[{"material_id": "10000000-0000-0000-0000-000000000007"}]';
DELETE FROM materials WHERE id = '10000000-0000-0000-0000-000000000007';
COMMIT;

SELECT pg_temp.ok('27 공유: 삭제 자료와 그 자료에 기댄 설명만 숨김',
    pg_temp.visible_entries('70000000-0000-0000-0000-000000000001') = ARRAY['d1', 'm1', 'memo']);

-- 수동 갱신: 스냅샷만 통째로 바뀌고 제약 배열은 그대로
UPDATE share_pages SET content = jsonb_set(content, '{target_name}', '"T2 갱신"'),
                       content_version = content_version + 1, updated_at = now()
WHERE id = '70000000-0000-0000-0000-000000000001';

SELECT pg_temp.ok('28 공유: 갱신이 와도 제외 유지',
    pg_temp.visible_entries('70000000-0000-0000-0000-000000000001') = ARRAY['d1', 'm1', 'memo']
    AND (SELECT content_version FROM share_pages WHERE id = '70000000-0000-0000-0000-000000000001') = 2);

-- ---------------------------------------------------------------------------
-- 8. 삭제 (4) — M8: 항목 I9 + 정보값, T4에만 연결
-- ---------------------------------------------------------------------------
INSERT INTO items (id, account_id, material_id, mention_no, identification, input_fingerprint)
VALUES ('20000000-0000-0000-0000-000000000009', 'aaaaaaaa-0000-0000-0000-000000000000',
        '10000000-0000-0000-0000-000000000008', 1, 'identified', 'fp9');
INSERT INTO info_values (account_id, material_id, item_id, field, value_text, value_norm, basis, state, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '10000000-0000-0000-0000-000000000008', '20000000-0000-0000-0000-000000000009',
        'target_name', '서점 9', '서점9', 'original', 'current', 'fp9');
INSERT INTO item_links (account_id, item_id, target_id, status, origin, input_fingerprint)
VALUES ('aaaaaaaa-0000-0000-0000-000000000000', '20000000-0000-0000-0000-000000000009',
        '30000000-0000-0000-0000-000000000004', 'linked', 'auto', 'fp9');

DELETE FROM materials WHERE id = '10000000-0000-0000-0000-000000000008';

SELECT pg_temp.ok('29 삭제: 자료를 지우면 항목·정보값·연결도 삭제',
    NOT EXISTS (SELECT 1 FROM items WHERE material_id = '10000000-0000-0000-0000-000000000008')
    AND NOT EXISTS (SELECT 1 FROM info_values WHERE material_id = '10000000-0000-0000-0000-000000000008')
    AND NOT EXISTS (SELECT 1 FROM item_links WHERE item_id = '20000000-0000-0000-0000-000000000009'));

SELECT pg_temp.ok('30 삭제: 연결 자료가 모두 없어져도 빈 대상 유지',
    (SELECT linked_count FROM target_summary WHERE target_id = '30000000-0000-0000-0000-000000000004') = 0);

-- T1에는 I1의 해제 기록(fp1), I2의 연결, I7의 후보가 남아 있다.
SELECT pg_temp.rejects('31 삭제: 연결 기록을 정리하지 않고 대상 삭제 불가', $q$
    DELETE FROM targets WHERE id = '30000000-0000-0000-0000-000000000001' $q$);

BEGIN;
UPDATE item_links SET status = 'target_deleted', ended_at = now()
WHERE target_id = '30000000-0000-0000-0000-000000000001';
DELETE FROM targets WHERE id = '30000000-0000-0000-0000-000000000001';
COMMIT;

SELECT pg_temp.ok('32 삭제: 대상 삭제 뒤 같은 근거로 재연결 금지',
    (SELECT count(*) FROM item_links WHERE status = 'target_deleted' AND target_id IS NULL) = 3
    AND pg_temp.suppressed('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'fp1')
    AND NOT pg_temp.suppressed('20000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-000000000003', 'fp1-new'));

-- ---------------------------------------------------------------------------
-- 9. 계정·작업 (4)
-- ---------------------------------------------------------------------------
INSERT INTO accounts (provider, subject, status, deleted_at) VALUES ('kakao', 'c@scenario.test', 'deleted', now());
INSERT INTO accounts (provider, subject) VALUES ('kakao', 'c@scenario.test');

SELECT pg_temp.ok('33 계정: 삭제한 신원으로 다시 로그인하면 새 계정',
    (SELECT count(*) FROM accounts WHERE provider = 'kakao' AND subject = 'c@scenario.test') = 2);

SELECT pg_temp.rejects('34 계정: 살아 있는 신원은 중복 불가', $q$
    INSERT INTO accounts (provider, subject) VALUES ('kakao', 'c@scenario.test') $q$);

INSERT INTO jobs (account_id, kind, material_id, run_after)
SELECT 'aaaaaaaa-0000-0000-0000-000000000000', 'organize_material', '10000000-0000-0000-0000-000000000005', t
FROM unnest(ARRAY['2000-01-01'::timestamptz, '2000-01-02']) t;

SELECT dblink_connect('worker2', 'dbname=' || current_database());
BEGIN;
-- 작업자 1이 가장 오래된 작업을 잡고 있다
SELECT id FROM jobs WHERE run_after = '2000-01-01' FOR UPDATE;
SELECT pg_temp.ok('35 작업: SKIP LOCKED로 잠긴 작업을 건너뛰고 다음 작업을 가져감',
    (SELECT r.id FROM dblink('worker2', $q$
        UPDATE jobs SET status = 'running', attempts = attempts + 1,
                        lease_owner = 'worker2', lease_expires_at = now() + interval '5 minutes'
        WHERE id = (SELECT id FROM jobs
                    WHERE status IN ('queued', 'retry_wait') AND run_after <= now()
                      AND NOT EXISTS (SELECT 1 FROM jobs WHERE status = 'waiting_budget')
                    ORDER BY run_after, id
                    FOR UPDATE SKIP LOCKED LIMIT 1)
        RETURNING id $q$) AS r (id bigint))
    = (SELECT id FROM jobs WHERE run_after = '2000-01-02'));
COMMIT;
SELECT dblink_disconnect('worker2');

SELECT pg_temp.rejects('36 작업: 임대 없이 running 불가', $q$
    INSERT INTO jobs (account_id, kind, material_id, status)
    VALUES ('aaaaaaaa-0000-0000-0000-000000000000', 'organize_material', '10000000-0000-0000-0000-000000000005', 'running') $q$);

-- ---------------------------------------------------------------------------
-- 결과
-- ---------------------------------------------------------------------------
DO $$ DECLARE n int; BEGIN
    SELECT count(*) INTO n FROM scenario_checks;
    IF n <> 36 THEN RAISE EXCEPTION 'FAIL: 검사 %개 통과 (36개여야 함)', n; END IF;
END $$;

TRUNCATE accounts, email_login_codes, device_sessions, materials, items, class_values, info_values,
         targets, item_links, map_infos, bundles, bundle_materials, suggestions, share_pages,
         jobs, analysis_runs, activity_events RESTART IDENTITY CASCADE;
\o
\echo ALL SCENARIOS PASSED
