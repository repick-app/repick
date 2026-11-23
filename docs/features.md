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

## 남은 조건

- 앱 화면 변경(묶어 보기 두 단계·출처·접기·묶음 이름)은 Figma 프레임 없이 시연용 그룹 보기(`429b092`) 위에 더했다. `dev`에 넣기 전에 시안이 필요하다.
- 서버 테스트(`ClassVocabularyTest`)는 Docker가 없는 PC에서는 돌지 않는다(Testcontainers).
