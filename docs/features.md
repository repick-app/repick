# 기능 스위치

정리 방식 개선 기능을 하나씩 켜고 끄거나 되돌릴 수 있게 나눈 목록이다. 기능 하나는 **스위치 한 줄 + 자기 파일 + 기존 코드의 연결 한두 줄 + 커밋 하나**로 이루어진다.

## 끄기·되돌리기

| 하고 싶은 일 | 방법 |
|---|---|
| 서버 기능을 끈다 | `server/src/main/resources/application.yml`의 `repick.features.<이름>`을 `false`로, 또는 실행할 때 `--repick.features.<이름>=false` |
| 앱 기능을 끈다 | `app/src/features.ts`의 값을 `false`로 |
| 어느 기능까지의 상태로 돌아간다 | 아래 표의 커밋으로 `git checkout <커밋>`(보기만) 또는 `git reset --hard <커밋>`(그 뒤 커밋을 버린다) |
| 기능을 코드에서 아주 없앤다 | 맨 아래(최근) 기능부터 차례로 `git revert <커밋>` — 이 순서는 충돌 없이 된다 |

가운데 기능 하나만 `git revert`하면 스위치 목록 파일(`application.yml`·`features.ts`·이 문서)과 여러 기능이 함께 쓰는 파일에서 충돌이 난다. 가운데 기능은 스위치로 끄는 쪽이 빠르다.

## 더하기

- **정리 프롬프트에 규칙을 더하는 기능**: `server/.../analysis/`에 `PromptAddon`을 구현한 `@Component` 파일 하나를 만들고 `@ConditionalOnProperty("repick.features.<이름>")`를 단 뒤 `application.yml`에 스위치 한 줄을 더한다. 정리 코드(`OrganizeMaterial`·`SearchSupplement`)는 고치지 않는다. 붙인 내용은 실행 기록(`analysis_runs.input_transform`의 `prompt_addons`)에 남는다.
- **보관함 묶어 보기에 보기를 더하는 기능**: 묶는 함수를 `app/src/core/`에 만들고 `app/src/groupViews.ts`의 `VIEWS`에 한 줄을 더한다. 보관함 화면(`library.tsx`)은 고치지 않는다.
- **자료 줄에 보일 것을 더하는 기능**: `app/src/groupRows.tsx`의 `Rows`에 `features.<이름>`으로 감싼 한 줄을 더한다.
- **그 밖의 앱 기능**: `app/src/features.ts`에 한 줄을 더하고 새 파일에 만든 뒤, 기존 화면에는 `features.<이름>`으로 감싼 연결만 넣는다.

## 목록

위에서 아래로 쌓은 순서다. 커밋은 `feature/polish` 브랜치의 로컬 커밋이다(브랜치를 다시 쓰면 번호가 바뀐다).

| 커밋 | 기능 | 서버 스위치 | 앱 스위치 | 파일 | 필요 |
|---|---|---|---|---|---|
| `345930e`, `52603a2` | 스위치 토대: 기능 스위치와 프롬프트 덧붙임 자리 | — | — | `analysis/PromptAddon.java`, `PromptAddons.java` | — |
| `28b1265` | 기존 분류값 다시 쓰기: 정리할 때 보관함의 기존 종류·주제·지역 값을 모델에 보여 줘 같은 뜻의 값이 흩어지지 않게 한다 | `class-vocabulary` | — | `analysis/ClassVocabulary.java`, `ClassVocabularyTest.java` | 스위치 토대 |
| `4aad717` | 큰 종류: 정리할 때 대상마다 정해 둔 큰 종류(음식점·숙소·패션…) 하나를 종류 분류로 함께 넣는다. 목록은 `repick.broad-kinds` | `broad-kinds` | — | `analysis/BroadKinds.java` | 스위치 토대 |
| `0572e0c` | 자료별 정리 값 API: 자료마다 분류값(지역은 상위 포함)·출처·연결된 대상·들어 있는 묶음을 한 번에 준다(`GET /api/material-facets`, 읽기 전용) | `material-facets` | — | `facet/MaterialFacets.java` | 큰 종류가 켜져 있으면 큰 종류 목록도 준다 |
| `e32b7be` | 묶어 보기 두 단계: 보관함 ‘지역’ 보기는 시·도 > 시·군·구, 나라 > 도시로, ‘종류’ 보기는 큰 종류로 묶는다 | `material-facets` (종류는 `broad-kinds`도) | `groupFacets` | `app/src/core/groups.ts`(+test), `groupViews.ts`, `groupRows.tsx`, `facets.ts` | 자료별 정리 값 API. 서버 값이 없으면 예전 낱말 규칙으로 묶는다 |
| `5131de2` | 출처 보기: 보관함 묶어 보기에 ‘출처’(작성자·채널, 없으면 링크의 사이트)를 더한다 | `material-facets` | `sourceView` | `groups.ts`의 `groupBySource`, `groupViews.ts`의 한 줄 | 묶어 보기 두 단계 |
| `cc9221a` | 같은 대상 접기: 묶어 보기(최근 제외)에서 같은 대상에 연결된 자료 여러 개를 한 줄로 접는다. 누르면 그 대상으로 간다 | `material-facets` | `foldTargets` | `groups.ts`의 `foldTargets`, `groupRows.tsx`의 `FoldedRow` | 묶어 보기 두 단계 |
| `c0f3c93` | 묶음 이름 보이기: 보관함 자료 줄 아래에 그 자료가 들어 있는 묶음 이름을 보인다 | `material-facets` | `bundleNames` | `groupRows.tsx`의 `BundleNames` | 묶어 보기 두 단계 |
| `2450dff` | 여러 낱말 검색: 검색어의 낱말이 서로 다른 칸(지역·종류 등)에 있어도 찾는다. 전체 일치 → 모든 낱말 일치 → 가장 많은 낱말 일치 순 | `multi-word-search` | — | `search/WordSearch.java`, `WordSearchTest.java` | — |
| `94c42a3` | 정리 결과 자동 갱신: 정리 중인 자료가 있는 동안 목록을 4초마다 다시 읽어, 끝나면 카드가 스스로 바뀐다 | — | `autoRefresh` | `app/src/autoRefresh.ts` | — |
| `dd2e641` | 내 정리 기준: 설정에서 내 말로 적은 기준(500자)을 정리할 때마다 따른다(`GET`·`PUT /api/agent/rules`, 표 `agent_rules`) | `my-rules` | `myRules` | `analysis/MyRules.java`, `V24__agent_rules.sql`, `app/src/app/agent-rules.tsx` | 스위치 토대 |
| `26ce515` | 고친 것 배우기: 사용자가 분류를 직접 고친 최근 예(10개)를 다음 정리에 보여 준다 | `learn-corrections` | — | `analysis/LearnedCorrections.java`, `LearnedCorrectionsTest.java` | 스위치 토대 |
| `cae6f4a` | 말하듯 적어도 찾기: 낱말 그대로는 못 찾았을 때 끝의 조사를 떼고 한 번 더 찾는다(모델을 쓰지 않는다) | `spoken-query` | — | `search/SpokenQuery.java`, `SpokenQueryTest.java`, `WordSearch.java`의 연결 | 여러 낱말 검색 |
| `e250758` | 어디서나 한마디 메모: 사진 저장·공유 저장에 ‘메모 덧붙이기’ 칸을 두고, 사진·글 자료의 메모를 정리 단서로 쓴다 | `memo-clue` | `memoAnywhere` | `analysis/UserMemo.java`, `app/src/memoField.tsx` | 스위치 토대 |
| `59408cf` | 방금 정리 알림: 보관함을 보는 동안 정리가 끝난 자료를 ‘방금 정리했어요’ 띠로 알린다 | — | `agentReport` | `app/src/agentReport.tsx` | 정리 결과 자동 갱신 |
| `37cb9b8` | 물어볼 것 한곳에: ‘확인할 내용’ 화면에서 묶음 제안도 함께 보인다 | — | `inbox` | `app/src/inbox.tsx` | — |
| `fc4d2d9` | 다음 행동 스위치: 시연용 대상 바로가기·진행 상태(`429b092`)를 켜고 끈다 | — | `nextSteps` | `app/src/targetActions.tsx`(기존) | — |
| `089d359` | 에이전트가 배운 것 보기: 고친 분류의 최근 예와 자주 쓰는 분류값을 사용자에게 준다(`GET /api/agent/state`, 읽기 전용) | `agent-state` | — | `analysis/AgentState.java` | 고친 것 배우기·기존 분류값 다시 쓰기가 꺼져 있으면 그 부분이 빈다 |
| `d1d477f` | 에이전트 구조: 하단 탭을 홈·보관함·에이전트 셋으로 바꾼다. 대상·묶음은 보관함 위 ‘자료·대상·묶음’ 전환으로 가고, 에이전트 탭에 물어볼 것·최근 정리·내 정리 기준·배운 것을 모은다 | `agent-state`(배운 것) | `agentStructure` | `app/src/app/(tabs)/agent.tsx`, `librarySwitch.tsx`, `tabBar.tsx`의 연결 | 내 정리 기준·물어볼 것 한곳에·방금 정리 알림 |
| `4bb3cfc` | 에이전트 구조 기본 끔: `agentStructure`를 false로 둔다(탭 넷으로 돌아간다) | — | `agentStructure` | `app/src/features.ts` | — |
| `eb2f119` | 홈에서 바로 보기: 홈에 저장한 자료를 촘촘한 목록(30개)으로 보이고, 내 보관함에 많은 종류·지역 칩을 한 번 눌러 그 자리에서 거른다 | `material-facets`(칩) | `homeBrowse` | `app/src/homeBrowse.tsx`, `groups.ts`의 `browseChips` | 묶어 보기 두 단계 |
| `a7cea2a` | 단순한 화면: 보관함의 보기 탭·거르기 칩을 ‘보기’ 버튼 하나로 모으고, 홈·보관함의 좁혀 찾기 버튼과 보관함의 자주 나온 말 칩을 뺀다(다시 찾기 화면에 있다). 홈 칩은 넷까지, 대상 바로가기는 하나만 보이고 접는다 | — | `simpleUi` | `app/src/viewPicker.tsx`, 홈·보관함·`homeBrowse.tsx`·`targetActions.tsx`의 연결 | 홈에서 바로 보기(홈 칩) |
| `ce79f1c` | 단순한 자료 상세: 대상 카드의 수정·연결과 정리된 정보의 분류·키워드·근거·수정을 ‘자세히’ 안으로 접는다(제목·요약·메모·핵심 정보만 먼저 보인다) | — | `simpleUi` | `app/src/simpleInfo.tsx`, `organization.tsx`·`material/[id].tsx`의 연결 | 단순한 화면 |
| `629b4bb` | 목적과 저장 방법 보이기: 홈 제목 아래에 앱이 하는 일 한 줄, ‘저장하는 방법’ 다섯 가지를 한 줄로 보인다. 홈에서는 떠 있는 ‘＋ 저장’을 숨기고, 자료가 없으면 쓰는 법 세 단계를 보인다 | — | `homeGuide` | `app/src/saveWays.tsx`, 홈·저장 시트의 연결 | — |
| `05b7d0b` | AI 제안 카드: 홈 머리의 ‘확인할 내용’ 알약과 한 줄 ‘묶음 제안’을 ‘AI 제안 N’ 카드로 모아 문장으로 보인다. 줄을 누르면 그 제안에 바로 답하는 화면으로 간다 | — | `aiCard` | `app/src/aiSuggestions.tsx`, 홈의 연결 | — |
| `cf1cb36` | 단순한 대상 탭: 종류 칩 줄과 진행 상태 칩 줄을 ‘최근 연결순 ▾’ 버튼의 시트 안으로 옮긴다 | — | `simpleUi` | `app/src/targetFilters.tsx`, `targets.tsx`의 연결 | 단순한 화면 |
| `bfb2c67` | 겹치는 기능 줄이기: 묶음 탭의 제안 상자(홈 AI 제안 카드와 겹침), 보관함의 검색 칸(홈과 겹침), 보관함의 ‘목적별’ 보기(묶음과 겹침)와 장소·상품 거르기(‘종류별’과 겹침)를 빼고, 홈 목록을 최근 10개로 줄인다 | — | `lean` | 보관함·묶음 탭·`groupViews.ts`·`homeBrowse.tsx`의 연결 | 묶음 제안은 `aiCard`가 켜져 있을 때만 뺀다 |
| `172accf` | 대상 탭 빼기: 하단 탭을 홈·보관함·묶음 셋으로 줄인다. 대상 상세는 자료 상세·접힌 줄에서 연다 | — | `hideTargets` | `app/src/tabBar.tsx`의 연결 | — |
| `bb3780d` | 카테고리 보관함: 보관함을 종류 카테고리 타일로 열고, 타일을 누르면 그 카테고리 화면(안은 지역으로 나뉨)으로 간다. ‘보기’에서 지역별·출처별·최근 저장순으로 바꾼다 | `material-facets`·`broad-kinds` | `categoryLibrary` | `app/src/categoryGrid.tsx`, `app/src/app/category.tsx`, `core/categories.ts`(+test) | 묶어 보기 두 단계 |
| `772ea49` | (준비) 타일 모음: 카테고리 타일을 `tiles.tsx`로 빼서 보관함과 묶음 탭이 같은 모양을 쓴다 | — | — | `app/src/tiles.tsx`, `categoryGrid.tsx` | 카테고리 보관함 |
| `ce4ccb1` | 기능 나누기: 홈 = 저장하고 찾기(방금 저장 5개·정리 확인), 보관함 = 카테고리로 모아 보기, 묶음 = 묶음과 묶음 제안. 저장은 홈에서만, 묶음 제안은 묶음 탭에서만(다른 탭에서는 묶음 탭의 점) | — | `separate` | `app/src/tabBadge.ts`, 홈·보관함·묶음 탭·`tabBar.tsx`·`inbox.tsx`·`homeBrowse.tsx`의 연결 | 목적과 저장 방법 보이기(저장 줄), AI 제안 카드 |
| `c6a4b18` | 묶음 쇼케이스: 묶음 탭을 타일로 보인다(최근에 본 묶음은 크게, 담긴 자료 이름·그림). 묶음 제안은 옆으로 넘기는 카드, 묶음이 없으면 쓰는 법 | `material-facets`(자료 이름) | `bundleShowcase` | `app/src/bundleShowcase.tsx`, `core/categories.ts`의 `bundleEmoji` | 타일 모음 |
| `56ba378` | 한 화면: 하단 탭을 없애고 홈에 차례로 놓는다(저장하는 방법 → 검색 → AI 제안 → 묶음 줄 → 카테고리 타일 → 최근 저장). 묶음은 홈에서 열고 만들고, 카테고리는 ‘종류별 ▾’로 지역별·출처별로 바꾼다. 보관함 화면은 ‘전체 자료’(최근 저장순, 선택)로 남는다 | `material-facets`(카테고리) | `oneScreen` | `app/src/homeShelves.tsx`, 홈·보관함·묶음 탭·`(tabs)/_layout.tsx`·`category.tsx`·`search.tsx`·`viewPicker.tsx`의 연결 | 카테고리 보관함, 타일 모음, AI 제안 카드, 목적과 저장 방법 보이기 |
| `59d905b` | 한 화면 기본 끔: `oneScreen`을 false로 둔다(탭 셋 + 기능 나누기로 돌아간다) | — | `oneScreen` | `app/src/features.ts` | — |
| `911022a` | 바로 적기: 홈의 ‘저장하는 방법’ 줄 대신 적는 칸을 둔다. 적고 ‘맡기기’를 누르면 그 자리에서 저장된다. 웹 주소만 적으면 링크, 주소에 짧은 한 줄(100자까지)이 붙으면 링크 + 메모, 그 밖은 메모로 저장하고 무엇으로 저장할지 칸 아래에 미리 보인다. 사진·캡처, 촬영, 다른 앱에서 저장하는 방법은 칸 아래 버튼 | — | `quickNote` | `app/src/quickNote.tsx`, `core/quickNote.ts`(+test), 홈·`saveWays.tsx`의 연결 | 목적과 저장 방법 보이기(꺼져 있으면 칸도 없다) |
| `88ae016` | 에이전트 한마디: 홈 제목과 앱 설명 자리에 맡아 둔 자료 수와 하는 일(오늘 받은 것·정리 중·기기에 있는 것·못 한 것)을 말한다. ‘내 정리 기준 · 배운 것’으로 에이전트 화면(기준·배운 것만)을 열고, 설정의 ‘정리’ 카드는 뺀다 | `my-rules`·`agent-state`(에이전트 화면) | `agentBrief` | `app/src/agentBrief.tsx`, `core/brief.ts`(+test), 홈·`(tabs)/agent.tsx`·`settings.tsx`의 연결 | 내 정리 기준 |
| `886f8d0` | 묶음 쓰기: 묶음 상세를 챙길 것 목록으로 쓴다. 줄 앞의 ○로 가 본 곳·산 것을 표시하면 아래로 내려가고, 머리 카드가 어디까지 했는지와 남은 것을 말한다. 장소 줄의 ‘지도’는 네이버 지도를 바로 연다. 보관함에서 자료를 담으면 담은 묶음으로 간다 | — | `bundleChecklist` | `app/src/bundlePlan.tsx`, `core/bundlePlan.ts`(+test), `bundle/[id].tsx`·`library.tsx`의 연결, `targetActions.tsx`의 `writeProgress` 내보내기 | 다음 행동 스위치와 같은 저장 값(대상의 진행 상태) |
| `16e2104` | 묶음 목록 보내기: 머리 카드의 ‘목록 보내기’로 묶음에 모은 것을 글 목록(이름·종류·지역, 챙긴 표시)으로 만들어 기기의 공유 창으로 보낸다 | — | `bundleShare` | `bundlePlan.tsx`의 `PlanShare`, `core/bundlePlan.ts`의 `shareText` | 묶음 쓰기 |
| `b680e92`, `e410711` | 묶음 끝내기: ‘이 묶음 끝내기’로 다 쓴 묶음을 끝낸다. 머리 카드가 어디까지 했는지 정리해 말하고 추가 후보 안내를 멈춘다. ‘다시 열기’로 되돌린다 | — | `bundleFinish` | `app/src/bundleFinish.tsx`, `bundle/[id].tsx`의 연결 | 묶음 쓰기 |
| `6cb1521` | 묶음 탭 한마디: 묶음 탭 머리에서 쓰고 있는 묶음 수·챙긴 정도·끝내도 되는 묶음을 말한다. 타일에 진행을 보이고 끝낸 묶음은 ‘끝낸 묶음’ 구획에 모은다. 끝낸 묶음에 넣을 자료 제안은 묶음 탭과 하단 탭의 점에서 뺀다 | `material-facets`(묶음별 자료) | `bundleBrief` | `core/bundleBrief.ts`(+test), `bundleShowcase.tsx`·`tabBadge.ts`의 연결 | 묶음 쓰기, 묶음 쇼케이스. 끝낸 묶음 구획은 묶음 끝내기 |
| `3f41fa0` | 보관함 한마디: 보관함 머리에서 맡은 자료를 어떻게 나눠 두었는지(종류 N가지·지역 N곳·출처 N곳)와 못 한 것을 말한다. ‘묶음에 없는 자료 N개 골라 담기’로 그 자료만 모아 고른다 | `material-facets`(묶음에 없는 자료) | `libraryBrief` | `app/src/libraryBrief.tsx`, `core/libraryBrief.ts`(+test), `library.tsx`의 연결 | 카테고리 보관함 |
| `fae11fd` | 카테고리에서 묶음으로: 카테고리 화면의 ‘묶음에 담기’로 그 카테고리(안이 지역으로 나뉘면 그 구획)의 자료를 통째로 묶음에 담고 담은 묶음으로 간다 | — | `categoryToBundle` | `app/src/app/category.tsx`의 연결 | 카테고리 보관함 |
| `3919de0` | 말하듯 바로 찾기: 다시 찾기 화면에서 적는 동안 기기에 있는 자료 목록과 정리 값에서 바로 찾는다. 말하듯 적어도 지역·종류·저장한 때·자료 형식으로 풀어 찾고(‘후쿠오카에서 저녁 먹을 데’, ‘어제 적은 메모’), 무엇으로 알아들었는지와 맞은 까닭을 보인다. 검색을 누르면 서버 결과를 그 아래에 잇는다 | `material-facets`(종류·지역·주제·묶음·출처로 찾기) | `askFind` | `app/src/askFind.tsx`, `core/ask.ts`(+test), `search.tsx`의 연결 | 정리 값이 없으면 이름·제목·카드의 종류·지역으로만 찾는다 |
| `e39c28a` | 묶음에 자동으로 담기: 묶음 상세에서 ‘새 자료 자동으로 담기’를 켜 두면 그 묶음의 추가 후보를 묻지 않고 담고 홈·묶음 탭·그 묶음에 알린다. ‘되돌리기’로 빼면 다시 담지 않는다 | — | `autoFile` | `app/src/autoFile.tsx`, `(tabs)/_layout.tsx`·`bundle/[id].tsx`·홈·`bundleShowcase.tsx`·`agentReport.tsx`의 연결 | 묶음 끝내기(끝낸 묶음은 건너뛴다) |
| `a6a0703` | 맡길 때 알아보기: 홈의 적는 칸에 적는 동안 이미 맡아 둔 이름이 있으면 알리고(누르면 그 대상·자료), 짧게 적은 말이 맡아 둔 자료와 맞으면 ‘찾아보기’로 다시 찾기 화면을 연다. 칸의 안내 글은 ‘적어서 맡기거나, 찾을 것을 물어보세요’ | `material-facets`(말뜻으로 찾기) | `noteAware` | `app/src/noteAware.tsx`, `core/noteAware.ts`(+test), `quickNote.tsx`·홈의 연결 | 바로 적기, 말하듯 바로 찾기(같은 찾기 규칙) |
| `66fdd23` | 다시 꺼내기: 맡긴 지 일주일이 넘었는데 아직 표시하지 않은 곳·물건·볼거리를 홈에서 두 개씩 다시 꺼내 보인다. 날마다 다음 것으로 넘어가고 ○로 표시하면 다시 꺼내지 않는다 | — | `resurface` | `app/src/resurface.tsx`, `core/resurface.ts`(+test), 홈의 연결 | 묶음 쓰기(같은 줄·같은 저장 값) |
| `60d62ad` | 에이전트 표시: 에이전트가 말하는 자리(한마디·제안·알림·묶음 머리 카드)의 반짝이 아이콘을 로고의 종이 한 장으로 바꾼다 | — | `agentMark` | `app/src/agentMark.tsx`, 여덟 곳의 아이콘 한 줄씩 | — |
| `c17babd` | 다시 집어 드릴게요: 로고 컨셉(맡겨 두면 다시 집어 준다)대로 홈을 맡기기와 다시 집기로 나눈다. 따로 놓였던 에이전트 알림 넷(확인할 내용·방금 정리·묶음에 넣어 둠·다시 꺼내기)을 옆으로 넘기는 종이 묶음 하나로 모으고, 종이마다 왜 집었는지와 그 자리에서 할 일을 둔다 | — | `repickHome` | `app/src/picks.tsx`, 홈·`homeBrowse.tsx`의 연결 | 방금 정리 알림·묶음에 자동으로 담기·다시 꺼내기·AI 제안 카드(각각 꺼져 있으면 그 종이가 빠진다) |
| `99caa3f`, `05dcd8e` | 리마스터 1 · 에이전트 말 통일: 보관함·묶음 탭·카테고리·다시 찾기 머리에서 에이전트가 하는 말을 ‘표시 + 굵은 한 문장 + 덧붙이는 말’ 하나로 맞춘다 | — | `agentSay` | `app/src/agentSay.tsx`, `core/say.ts`(+test), `libraryBrief.tsx`·`bundleShowcase.tsx`·`category.tsx`·`search.tsx`의 연결 | 에이전트 표시 |
| `dac8cca` | 리마스터 2 · 화면 머리 통일: 묶음 탭 제목 크기, 묶음 화면들의 뒤로·더 보기 아이콘, 다시 찾기 화면 제목을 다른 화면과 맞춘다 | — | `unifiedHeads` | `bundles.tsx`의 `BackHeader`, `collections.tsx`·`bundle/[id].tsx`·`search.tsx`의 연결 | — |
| `ef75400` | 리마스터 3 · 종이 표면 통일: 자료 카드와 대상 상세의 카드·위치 카드를 테두리 없는 흰 종이(모서리 16)로 맞춘다 | — | `sheetSurface` | `design.tsx`의 `MaterialCardView`, `target/[id].tsx`·`location.tsx`의 연결 | — |
| `2ae05da` | 리마스터 4 · 말 통일: 에이전트에게 건네는 일을 ‘저장’ 대신 ‘맡기기’로 부른다(적는 칸 안내, 처음 쓰는 법, 다른 앱에서 맡기는 법, 보관함 빈 화면, 카테고리 머리말) | — | `agentWords` | `quickNote.tsx`·`saveWays.tsx`·`categoryGrid.tsx`·`library.tsx`의 연결 | — |
| `6aa53b0`, `2663b72` | 리마스터 2·3의 연장: 설정·확인할 내용·묶음 제안·보내지 못한 자료·계정 삭제·보완 촬영의 머리 줄 높이를 공통 값 하나로 맞추고, 묶음 제안 질문·묶음 이름 입력·묶음 줄의 카드를 흰 종이로 맞춘다. 바탕이 흰 화면의 카드는 테두리를 그대로 둔다 | — | `unifiedHeads`·`sheetSurface` | `ui.ts`의 `headerSpacer`·`sheet`, `bundles.tsx`·`suggestion/[id].tsx`·`suggestions.tsx`의 연결 | — |
| `08eef52` | 에이전트 표시의 연장: 반짝이 아이콘을 쓰던 안내 띠(공통 부품 `Band`)도 로고의 종이로 표시한다(저장 화면·내 정리 기준·설정) | — | `agentMark` | `design.tsx`의 `Band` | — |
| `513ffd2`, `980f869` | 말 통일의 연장: 저장 시트·링크·메모·사진·촬영·공유 화면의 버튼을 ‘맡기기’로, 에이전트 안내 띠를 ‘~할게요’로 바꾼다 | — | `agentWords` | `app/src/words.ts`의 `word(…)`, 저장 흐름 화면 여덟 곳의 문구 | — |
| `7a08445` | 에이전트가 일하는 방식(AX 구조): 에이전트가 어디서나 같은 다섯 가지대로 말한다(맡으면 알린다·까닭을 말한다·헷갈리면 묻는다·되돌릴 수 있다·고치면 배운다). 에이전트 화면의 ‘이렇게 일해요’, 자료 상세·정리 정보 수정·확인할 내용의 한마디, 빈 화면(확인할 내용·묶음 제안·보내지 못한 자료)의 에이전트 말 | — | `agentWay` | `app/src/agentWay.tsx`, `agent.tsx`·`material/[id].tsx`·`edit/[id].tsx`·`review.tsx`·`suggestions.tsx`·`pending.tsx`의 연결 | 에이전트 말 통일 |
| `986e118` | 리마스터 5 · 둥근 버튼: 공통 부품 `Button`을 모두 알약 모양으로 맞춘다 | — | `softButtons` | `design.tsx`의 `Button` | — |

## 남은 조건

- **리마스터(`agentSay`·`unifiedHeads`·`sheetSurface`·`agentWords`·`agentWay`·`softButtons`, `agentMark`의 안내 띠)는 시안과 다르다.** 공통 값·공통 부품(`ui.ts`의 `headerSpacer`·`sheet`, `design.tsx`의 `Button`·`Band`)을 바꾼 것은 디자인 확인 화면에도 그대로 나타난다(버튼 모양, 안내 띠의 표시, 머리 줄 높이, 저장 화면의 ‘맡기기’). 시안과 비교할 때는 이 스위치들을 끄고 본다. 자료 카드·대상 상세 카드·위치 카드의 종이 표면과 다시 찾기 제목만 확인 화면에서 원래대로 그려진다.
- 종이 표면 통일은 바탕이 회색(`bg/ground`)인 화면에만 넣었다. 바탕이 흰 화면(정리 정보 수정·지도 정보·공유 페이지 만들기·저장 흐름)의 카드와 모든 입력 칸은 테두리를 그대로 둔다. 리마스터가 닿지 않은 것: 로그인, 카메라 촬영 화면, 공유 페이지 만들기의 미리보기·완료 화면, 정리 정보 카드의 안쪽 배치, 묶음 제안 검토 화면의 배치, 실패·오류 문구(‘저장하지 못했어요’는 기기에 저장하는 일을 말해 그대로 둔다).
- 에이전트가 일하는 방식(`agentWay`)의 다섯 가지는 앱이 이미 하는 일을 적은 것이다(새 동작 없음). ‘고치면 배운다’는 서버의 `learn-corrections`·`my-rules`가 켜져 있을 때만 사실이다. 자료 상세와 정리 정보 수정의 한마디는 그 스위치를 확인하지 않고 보인다.
- **다시 집어 드릴게요(`repickHome`)·에이전트 표시(`agentMark`)는 시안에 없다.** 홈 시안(50:438)에 없는 종이 묶음이 들어가고, 꺼 두면 따로 보이던 띠 넷(AI 제안 카드의 확인할 내용·방금 정리·넣어 두었어요·다시 꺼내 봤어요)이 홈에서 이 묶음으로 대체된다. 종이의 들린 모서리는 모서리를 둥글린 네모 하나로 그린 것이고(Figma 요소 아님), 에이전트 표시는 로고 심벌 그림(`assets/figma/logo-symbol.png`)을 22·26 크기로 놓은 것이다. 종이 묶음은 한 장이면 화면 너비를 채우고 여러 장이면 옆으로 넘긴다(뒤의 장은 넘겨야 다 보인다).
- 묶음에 자동으로 담기의 ‘되돌리기’로 뺀 자료는 서버도 그 묶음의 추가 후보로 다시 제안하지 않는다(묶음에서 뺀 자료는 서버가 ‘제안하지 않음’으로 남긴다).
- **맡길 때 알아보기(`noteAware`)·다시 꺼내기(`resurface`)는 홈 시안(50:438)에 없다.** 적는 칸 안에 알림 줄이 생기고 안내 글이 바뀌며, 검색 칸과 ‘방금 저장한 자료’ 사이에 ‘다시 꺼내 봤어요’ 구획이 들어간다. 이미 맡아 둔 이름은 대상 이름이 적은 글에 통째로 들어 있을 때만 알아본다(띄어쓰기·대소문자 무시, 영문·숫자뿐인 이름은 네 글자부터). 저장을 막지 않는다. 다시 꺼내기는 대상 종류가 장소·상품·콘텐츠인 자료만, 저장한 날짜와 이 기기의 표시(가 봤어요)만 보고 고른다. 자료를 열어 봤는지는 기록이 없어 보지 않는다.
- **묶음에 자동으로 담기(`autoFile`)는 ‘제안은 답해야만 적용된다’는 원칙의 예외다.** 사용자가 묶음마다 직접 켠 경우에만 돌고 기본은 꺼져 있다. 서버에는 사용자가 추가 후보에 ‘넣기’로 답한 것과 똑같이 기록된다(`suggestion_response`의 `add`). 제안 수락률을 볼 때 자동으로 담은 것과 직접 넣은 것을 가를 수 없다. 설정과 되돌린 자료 기억은 이 기기에만 저장되고, 앱을 쓰는 동안에만 돈다(앱이 꺼져 있으면 다음에 열 때 담는다). 알림(‘넣어 두었어요’)은 앱을 다시 열면 사라진다.
- **말하듯 바로 찾기(`askFind`)는 다시 찾기 시안(D1·D2)에 없다.** 검색을 누르기 전에 결과가 보이고, 결과 수 줄에 알아들은 말이 붙으며, 카드 아래에 ‘정리한 값’ 근거 띠가 붙는다. 찾는 곳은 기기에 받아 둔 자료 목록과 정리 값(이름·종류·지역·주제·묶음·출처·제목)뿐이라 원문·메모 본문·요약은 검색을 눌러야(서버) 찾는다. 말뜻 풀이는 낱말 목록으로 하는 규칙이다(모델 아님): 목록에 없는 말은 낱말 그대로만 찾고, 때를 가리키는 말은 오늘·어제·그저께·이번 주·지난주·이번 달·지난달·최근만 안다. 좁혀 찾기 조건을 쓰는 동안과 오프라인에서는 원래대로 동작한다.
- **묶음의 챙긴 표시와 끝낸 시각은 이 기기에만 저장된다(`bundleChecklist`·`bundleFinish`).** 서버 API가 없어 대상의 진행 상태와 같은 방식(`expo-secure-store`)을 쓴다. 앱을 지우거나 다른 기기에서 로그인하면 보이지 않는다. 계정에 남기려면 서버에 묶음 상태 API와 표가 필요하다. 표시의 열쇠는 대상 ID(대상이 없으면 자료 ID)라 같은 대상은 다른 묶음·대상 상세에서도 함께 체크된다.
- **묶음 쓰기·묶음 탭 한마디·보관함 한마디·카테고리에서 묶음으로는 시안에 없다.** 묶음 상세(M2)의 자료 카드 목록이 체크 줄 목록과 머리 카드로 바뀌고, 묶음 탭(M1)·보관함(D1) 머리에 한 줄이 더해지며, 카테고리 화면에 ‘묶음에 담기’가 생긴다. 디자인 확인 화면(고정 데이터)은 원래 화면을 그린다. ‘자료 고르기 · 빼기’ 모드는 원래 카드 목록 그대로다.
- 묶음 쓰기의 ‘지도’는 대상에 확인된 지도 정보가 있으면 그것으로, 없으면 이름·지역으로 네이버 지도 앱 검색을 연다(대상 상세 위치 카드와 같은 경로). 앱을 열지 못하면 대상 상세로 가고, 대상이 없는 자료는 이름을 복사하고 알린다. 지도 열기 이벤트(`mapEvent`)는 남기지 않는다.
- 묶음 목록 보내기는 글만 보낸다(공개 주소·원본 자료 없음). 받는 쪽에서 열리는 묶음 공유 페이지는 없다.
- 보관함에서 자료를 담으면 담은 묶음으로 가는 동작은 `bundleChecklist`를 끄면 원래대로(보관함에 머문다) 돌아간다.
- **바로 적기(`quickNote`)·에이전트 한마디(`agentBrief`)는 홈 시안(50:438)에 없다.** 홈 제목 ‘무엇을 다시 찾을까요?’가 에이전트 한마디로 바뀌고, 저장 줄 자리에 적는 칸이 들어간다. 디자인 확인 화면(고정 데이터)은 원래 홈을 그린다. 홈에서 링크 저장 화면(메모 칸이 따로 있는 화면)·텍스트 메모 화면으로 바로 가는 버튼은 없어진다. 두 화면과 저장 시트(`/save`) 코드는 남아 있지만, 기능 나누기(`separate`)와 목적과 저장 방법 보이기(`homeGuide`)가 켜져 있는 동안은 저장 시트를 여는 ‘＋ 저장’이 모든 탭에서 숨겨져 화면에서 닿는 길이 없다(적는 칸이 같은 일을 한다). 에이전트 화면(`(tabs)/agent.tsx`)은 탭이 아니라 홈에서 여는 화면이 되며, 설정에는 ‘내 정리 기준’ 줄이 보이지 않는다.
- 바로 적기의 링크 판별은 규칙이다(모델 아님): `http(s)://`로 시작하는 주소가 하나이고 나머지 글이 한 줄 100자 이하일 때만 링크로 저장한다. `naver.com/…`처럼 앞부분이 없는 주소는 메모로 저장된다.
- **한 화면(`oneScreen`)은 지금 기본으로 꺼져 있다(`59d905b`).** 켜면 ‘탭 넷(홈·보관함·묶음·대상)’ 결정과 하단 탭 시안(47:425)·홈 시안(50:438)과 다르다. 켜져 있는 동안 `separate`는 쓰이지 않고(`features.ts` 맨 아래에서 끈다), 묶음 탭 화면(`bundleShowcase`)과 하단 탭의 점(`tabBadge.ts`)은 화면에서 닿지 않는다. `false`로 두면 탭 셋 + 기능 나누기로 돌아간다.
- 기능 나누기(`separate`)는 앞의 기능 몇 개를 덮는다: 홈의 거르기 칩(`homeBrowse`), 홈 카드의 묶음 제안(`aiCard`), 보관함의 방금 정리 알림(`agentReport`), 확인할 내용의 묶음 제안(`inbox`), 다른 탭의 ‘＋ 저장’. `separate`를 끄면 모두 돌아온다.
- 묶음 쇼케이스(`bundleShowcase`)는 묶음 탭 시안(M1)과 다르고 타일 그림은 그림 문자(이모지)다.
- **대상 탭 빼기(`hideTargets`)는 ‘탭 넷(홈·보관함·묶음·대상)’ 결정과 하단 탭 시안(47:425)과 다르다.** 대상 이름으로 찾기·정렬은 화면에서 닿지 않는다. 결정을 유지하려면 `false`로 둔다.
- 카테고리 보관함(`categoryLibrary`)은 보관함 시안(D1)과 다르고, 타일의 그림은 그림 문자(이모지)다(Figma `icon/*`가 아니며 기기마다 모양이 다르다).
- 에이전트 구조(`d1d477f`)는 ‘탭 넷(홈·보관함·묶음·대상)’ 결정과 하단 탭 시안(47:425)과 다르다. **지금은 기본으로 꺼져 있다**(`features.agentStructure: false`). 켜면 탭이 홈·보관함·에이전트 셋이 된다.
- 단순한 화면(`simpleUi`)은 홈(50:438)·보관함(D1 130:1218) 시안의 좁혀 찾기 버튼과 자주 나온 말 칩을 뺀다. 기능은 다시 찾기 화면에 남아 있다.
- 겹치는 기능 줄이기(`lean`)와 단순한 대상 탭은 묶음 탭(M1)의 제안 상자, 보관함(D1)의 검색 칸, 대상 탭(T2)의 종류 칩 줄을 시안과 다르게 뺀다. 일부러 남긴 겹침: 홈의 종류·지역 칩(보관함 ‘종류별·지역별’의 지름길), 다른 탭의 ‘＋ 저장’(홈의 저장 줄과 같은 일).
- 목적과 저장 방법 보이기(`homeGuide`)·AI 제안 카드(`aiCard`)는 홈 시안(50:438)에 없는 줄과 카드를 더하고, 홈의 떠 있는 ‘＋ 저장’과 머리의 ‘확인할 내용’ 알약을 뺀다.
- 단순한 자료 상세(`simpleUi`)는 자료 상세 시안(D 33:104·33:112)의 카드 구성과 다르다(접힌 상태가 기본).
- 홈에서 바로 보기(`homeBrowse`)는 홈 시안(50:438)과 다르다: ‘방금 저장’ 카드와 ‘자주 나온 말’ 칩 자리에 목록과 거르기 칩이 들어간다. 디자인 확인 화면(고정 데이터)은 원래 홈을 그린다.
- 앱 화면 변경(묶어 보기 두 단계·출처·접기·묶음 이름)은 Figma 프레임 없이 시연용 그룹 보기(`429b092`) 위에 더했다. `dev`에 넣기 전에 시안이 필요하다.
- 설정 화면의 ‘정리’ 카드와 ‘내 정리 기준’ 입력 화면(`dd2e641`)도 Figma 프레임이 없다.
- 사진 저장 화면·공유 시트의 메모 칸(`e250758`), 보관함의 ‘방금 정리했어요’ 띠(`59408cf`), 확인할 내용 화면의 묶음 제안(`37cb9b8`)도 Figma 프레임이 없다.
- 메모 단서(`memo-clue`)는 시스템 프롬프트에 붙어 입력 지문에 들어가지 않는다. 메모를 나중에 고쳐도 다시 정리하지 않는다.
- 말로 묻고 답하기(모델이 답하는 자연어 검색)는 넣지 않았다. ‘자연어 검색 미채택’ 결정을 다시 열어야 하고, 지금 구조에서는 그 모델 호출이 AI 비용 상한 계산에 잡히지 않는다.
- `dd2e641`은 DB 마이그레이션 V24(`agent_rules`)를 더한다. 스위치를 꺼도 표는 남는다. 커밋을 되돌려도 이미 적용된 DB는 그대로 뜨지만(뒤 번호 마이그레이션은 무시된다), 다른 V24가 생기면 번호를 맞춰야 한다.
- 서버 테스트 가운데 `ClassVocabularyTest`는 Docker가 없는 PC에서는 돌지 않는다(Testcontainers). `WordSearchTest`·`SpokenQueryTest`·`MyRulesTest`·`LearnedCorrectionsTest`는 DB 없이 돈다.
