# 데이터 모델 v1 — 최소 설계 (2026-11-03)

[#43 repick 첫 MVP 명세](https://github.com/Nebulaesthetic/repick/issues/43)가 요구하는 동작을 가장 적은 테이블로 지키는 데이터 모델이다. 결정 티켓은 [#73](https://github.com/Nebulaesthetic/repick/issues/73)이다.

- 서버 PostgreSQL: 테이블 17개 + 뷰 3개 → [`schema-draft.sql`](schema-draft.sql)
- 앱 SQLite(기기 보관 코어 S2): 테이블 3개 → [`device-schema-draft.sql`](device-schema-draft.sql)
- 검증: [`schema-scenarios.sql`](schema-scenarios.sql) (서버 검사 36개) + 아래 기기 검사 3개

이 문서는 기준 모델이다. 각 구현 티켓의 마이그레이션은 자기 기능에 필요한 테이블만 여기서 가져와 만든다. 한 번에 전부 만들지 않는다.

2026-11-03 사용자와 v0(45개 테이블)을 검토한 뒤 "너무 세분화됐다"는 판단에 따라 다시 짰다. 명세 동작은 빼지 않았다.

## 최소 설계 원칙

1. **명세가 요구하는 동작만 저장한다.**
2. **계산할 수 있으면 저장하지 않는다.** 확인할 내용, 자료 처리 상태, 대상 대표 정보(이름·종류)는 뷰로 계산한다.
3. **이력·목록은 jsonb·배열 열로 접는다.** 근거, 단서, 공유 스냅샷, 공유 제외·보류·지도 숨김 목록. 이 안의 참조 무결성은 앱 코드와 S1 테스트가 맡는다.
4. **사용자 응답은 서버가 한 트랜잭션에서 바로 처리한다.** 실패하면 아무것도 바뀌지 않고 오류를 돌려준다. '수락됨·적용 대기' 같은 중간 상태는 저장하지 않고, 평가용 응답·적용 기록은 `activity_events`에 남긴다. 예외: 묶음 만들기·추가 실패는 확인할 내용의 처리 문제에 보여야 해서 `suggestions.apply_error`에 남긴다.
5. **핵심 관계의 보관함 경계는 DB가 지킨다.** 자료·항목·정보값·대상·연결·묶음·공유는 `(account_id, id)` 복합 외래키.

## 테이블과 처음 만드는 티켓

| 테이블 / 뷰 | 하는 일 | 처음 만드는 티켓 |
| --- | --- | --- |
| `accounts` | 계정 = (공급자, 주체 ID) 1:1. 삭제된 계정의 신원으로 다시 로그인하면 새 계정 | #44 (삭제 상태는 #72) |
| `email_login_codes` | 이메일 인증 코드. Google·카카오 도입 때 제거 | #44 (제거 #71) |
| `device_sessions` | 기기 세션. 토큰 해시만. 계정 상태로 `session_invalid`/`account_deleted` 구분 | #44 |
| `materials` | 실제로 받은 원본 하나 + 확보한 링크 내용 + 보완 대상 항목 | #45 (링크 열 #50, 보완 #59) |
| `items` | 자료 속 대상 항목. 단서(jsonb), 식별 상태, 입력 지문, '나중에 확인' 지문 | #49 |
| `class_values` | 종류·주제·지역의 값. 지역은 상위 지역을 가리킴 | #49 |
| `info_values` | 자료·항목의 제목·요약·키워드·대상명·분류·속성. 값마다 상태·근거 종류·근거(jsonb), 위치 근거 여부 | #49 (보호 규칙 #56, 위치 근거 #59) |
| `jobs` | 작업 테이블. 임대·재시도·작업 전체 사용량. `waiting_budget`이 곧 예산 대기. 단서 보완은 `item_id` | #49 (예산 #52, 보완 #59) |
| `analysis_runs` | 모델 호출 한 번 = 한 행 | #49 (준비된 응답 #53) |
| `targets` | 대상. 사용자 직접 값(메모)만 저장 | #57 |
| `item_links` | 항목↔대상의 후보·연결·거절·해제·대상 삭제를 한 표의 상태로 | #57 (후보·수정 #58) |
| `map_infos` | 지도 링크·좌표·검색 단서와 상태 | #65 |
| `bundles`, `bundle_materials` | 목적별 묶음과 포함 자료 | #61 |
| `suggestions` | 목적 질문·추가 후보. 목적 확인·억제 기록도 이 표의 상태 | #62 |
| `share_pages` | 현재 공개 스냅샷(jsonb) + 제외·보류·지도 숨김 ID 배열 | #63 (제약 #64, 지도 숨김 #66) |
| `activity_events` | 연결·제안 응답, 지도 열기·검색·복사 등 행동 기록 | #67 |
| 뷰 `material_processing` | 자료 처리 상태 = 가장 최근 작업 상태 | #49 |
| 뷰 `target_summary` | 대상의 연결 수·대표 이름·종류(칩) | #57 |
| 뷰 `review_items` | 확인할 내용 + 항목별 '나중에 확인' 여부 | #58 |
| 기기 `local_accounts`, `local_materials`, `recent_views` | 계정 귀속·전송 대기·최근 본 사본 | #46 |

검색용 `pg_trgm` 인덱스는 #54·#55에서 만든다.

## 2026-11-03 결정

- **Q1 입력 지문**: AI에 들어간 입력만 해시한다.
  - 넣는 것: 원본 해시(이미지 SHA-256·URL·텍스트), 링크 본문 해시(제목 + 앞부분), 위치 사용 여부와 좌표, (항목 값이면) 사용자 단서·보완 사진 ID, 근거 종류
  - 빼는 것: 모델 ID, 프롬프트·스키마 버전, 처리 회차·재시도, AI 문구, 웹 검색 결과
  - '다시 시도'는 같은 지문이라 거절한 제안이 반복되지 않는다. 위치 토글·보완 사진·아는 내용 적기는 새 근거다. 같은 지문 + 같은 근거 종류면 값이 달라도 제안을 만들지 않는다.
- **Q2 대상 탭 종류 칩**: 분류 '종류'의 값(신발·카페·서점…)이다. `target_summary.kind_ids`가 항목 범위 + 자료 전체 범위의 종류를 연결된 항목 수가 많은 순으로 모은다. `targets.target_type`(장소·상품…)은 장소 대상에만 위치 카드를 보이는 내부 판단용이다.
- **Q3 '나중에 확인'**: 홈 배지에서 뺀다. 미룰 때 `items.deferred_fingerprint`에 그때의 지문을 적고, 현재 지문과 같으면 미룬 상태다. 새 근거로 지문이 바뀌면 따로 갱신하지 않아도 다시 미해결이 된다.

## 스키마 밖에서 지키는 규칙

검증 스크립트가 아래 규칙을 함수·쿼리로 확인한다. 구현은 같은 의미를 지킨다.

| 규칙 | 기준 | 검사 |
| --- | --- | --- |
| 같은 근거 억제 | 항목의 같은 `input_fingerprint`로 그 대상이 `rejected`·`unlinked`였거나, 연결했던 대상이 삭제됐으면(`target_deleted`) 다시 붙이거나 제안하지 않는다 | 05–07, 32 |
| 사용자 보호 칸 | 칸 `(material_id, item_id, field, key)`에 `basis='user'` 또는 `dismissed`·`removed` 행이 있으면 AI 값은 `proposed`로만 | 11 |
| 같은 항목 조건 | 여러 조건은 한 항목에서 함께 만족해야 결과다. 자료 전체 범위(`item_id` NULL) 분류는 그 자료의 모든 항목에 적용되고, 지역은 하위 지역까지 포함한다. 조건을 서로 다른 항목에서만 만족한 자료는 '넣지 않은 자료'로 분리한다 | 12–15 |
| `value_norm` | 소문자 + 공백 제거. 검색어도 같게 정규화해 `검색어 <% value_norm`(단어 유사도)으로 찾는다 | 16 |
| 홈 배지 | `review_items`에서 `category='confirm' AND NOT deferred`인 `material_id` 수 | 20–24 |
| 공유 제외 | 자료 삭제·연결 해제·재연결은 같은 트랜잭션에서 `excluded_material_ids`에 넣는다. 보이는 항목 = 그 자료의 항목과 `depends_on`에 그 자료가 있는 항목을 뺀 나머지. 갱신은 `content`만 바꾼다 | 27–28 |
| 대상 삭제 순서 | 그 대상의 모든 `item_links`를 `target_deleted`로 바꾼 뒤 대상을 지운다. 바꾸지 않으면 CHECK가 삭제를 막는다 | 31–32 |
| 작업 가져가기 | `waiting_budget`이 없을 때 `queued`·`retry_wait`을 `run_after, id` 순으로 `FOR UPDATE SKIP LOCKED LIMIT 1` | 35 |
| 단서 보완 범위 (#59) | `enrich_item`은 보완한 항목에 이어진 새 항목 하나만 바꾼다(자료 전체 값·다른 항목은 그대로, 이어진 것이 없으면 아무것도 바꾸지 않음). 사용자 단서·보완 사진이 있는 항목은 재분석이 지우지 않는다 | `EnrichTest` |
| 위치 꺼진 뒤 결과 (#59) | 위치를 넣어 분석한 결과가 올 때 그 사진의 위치 사용이 꺼져 있으면 적용하지 않고 같은 작업을 위치 없이 다시 등록한다 | `EnrichTest` |

## 명세 문구와 해석이 다른 곳

- **연결 결정·제안의 '수락과 적용 완료·실패를 따로 기록'**: 서버가 한 트랜잭션에서 처리해 성공이면 적용 완료, 실패면 아무것도 바뀌지 않은 오류 응답이다. 앱은 반영 중에도 다른 화면으로 이동할 수 있고, 실패하면 기존 연결을 그대로 보여 준다. 기록은 `activity_events`에 남긴다.
- **대상 삭제**: 대상 행은 실제로 지운다. 그 대상과의 연결 행은 `target_deleted`(`target_id` 비움)로 남아 같은 근거 재연결을 막는다.

## 남은 열린 질문 (가정으로 진행)

1. 연결되지 않은 항목의 '지도' 바로가기 → 가정: 지도 정보는 대상 소유, 미연결 항목은 '지도에서 검색'만
2. 속성 하나에 값 여러 개 → 가정: 허용
3. 행정구역 목록 밖의 지역(애월, 성수동) → 가정: 확인된 상위 지역 아래 자유 값
4. 공유 토큰 원문 보관 → 가정: 원문 보관('공유 관리'에서 링크 재표시)
5. 계정 삭제 뒤 `analysis_runs`·`activity_events` → 가정: 남겨 평가 집계에 씀. 단 `analysis_runs.output`(모델 출력 = 정리 결과 원문)은 비운다(#72)

## 검증 방법

서버 (PostgreSQL 15 이상, 슈퍼유저, 시나리오 전용 빈 DB):

```sh
createdb repick_scenarios
psql -d repick_scenarios -v ON_ERROR_STOP=1 -f docs/design/schema-draft.sql
psql -d repick_scenarios -f docs/design/schema-scenarios.sql   # 마지막 줄: ALL SCENARIOS PASSED
```

Docker로 돌리려면 `docker run -d --name pg -e POSTGRES_PASSWORD=x postgres:15-alpine` 뒤 `docker exec -i pg psql -U postgres < 파일` 로 같은 순서로 넣는다. 2026-11-03 PostgreSQL 15.19·16에서 통과를 확인했다.

기기 (SQLite) — 스키마 적용 뒤 아래 세 문장이 모두 제약 오류로 거절돼야 한다:

```sh
sqlite3 :memory: <<'EOF'
.read docs/design/device-schema-draft.sql
INSERT INTO local_accounts (account_id, provider, auth_state, is_current)
VALUES ('a', 'kakao', 'logged_in', 1), ('b', 'google', 'logged_out', 0);
-- 기기 1: 현재 계정은 하나 → UNIQUE constraint failed
UPDATE local_accounts SET is_current = 1 WHERE account_id = 'b';
-- 기기 2: 보내지 않은 사진은 원본 경로 필수 → CHECK constraint failed
INSERT INTO local_materials (id, account_id, kind, input_path, saved_at)
VALUES ('m1', 'a', 'image', 'camera', '2026-11-03');
-- 기기 3: 서버 보관된 자료엔 대기 사유 없음 → CHECK constraint failed
INSERT INTO local_materials (id, account_id, kind, input_path, saved_at, transfer_state, wait_reason)
VALUES ('m2', 'a', 'text', 'text_input', '2026-11-03', 'server_saved', 'waiting_wifi');
EOF
```
