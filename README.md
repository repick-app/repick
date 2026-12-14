<div align="center">

<img src="docs/assets/logo.png" width="140" alt="repick 로고">

# repick

**흩어져 저장한 취향과 관심사를 AI가 정리하고, 같은 대상끼리 이어 다시 꺼내 쓰게 돕는 앱**

![Expo SDK 58](https://img.shields.io/badge/Expo_SDK-58-000020?logo=expo&logoColor=white)
![React Native 0.88](https://img.shields.io/badge/React_Native-0.88-20232A?logo=react&logoColor=61DAFB)
![Java 21](https://img.shields.io/badge/Java-21-437291?logo=openjdk&logoColor=white)
![Spring Boot 4.1](https://img.shields.io/badge/Spring_Boot-4.1-6DB33F?logo=springboot&logoColor=white)
![PostgreSQL 18](https://img.shields.io/badge/PostgreSQL-18-4169E1?logo=postgresql&logoColor=white)
![Claude API](https://img.shields.io/badge/Claude-API-D97757?logo=claude&logoColor=white)

</div>

## 소개

마음에 드는 장소나 물건을 발견하면 캡처하고, 링크를 복사하고, 메모를 남깁니다. 하지만 저장한 곳이 제각각이라 정작 필요할 때는 잊어버리거나 다시 찾기 어렵습니다.
repick은 글·링크·사진을 한곳에 저장하면 AI가 제목·요약·분류를 정리합니다. 서로 다른 자료가 같은 가게나 같은 상품을 가리키면 하나의 **대상**으로 이어 주고, 확실하지 않으면 사용자에게 묻습니다.
이렇게 모은 대상은 앱이 없는 사람에게도 웹 링크로 공유할 수 있습니다.

## 화면

<table>
<tr>
<td align="center"><b>메모</b></td><td align="center"><b>보관함</b></td><td align="center"><b>자료 상세</b></td><td align="center"><b>대상</b></td><td align="center"><b>공유 웹</b></td>
</tr>
<tr>
<td><img src="docs/assets/screen-memo.png" width="180" alt="저장한 메모를 날짜별 카드로 보여 주는 메모 탭"></td>
<td><img src="docs/assets/screen-library.png" width="180" alt="종류별로 정리된 보관함 탭"></td>
<td><img src="docs/assets/screen-material.png" width="180" alt="AI가 찾은 대상과 요약, 원본 글을 보여 주는 자료 상세"></td>
<td><img src="docs/assets/screen-target.png" width="180" alt="자료 2개의 정보를 모아 보여 주는 대상 화면"></td>
<td><img src="docs/assets/screen-share-web.png" width="180" alt="받는 사람이 웹 브라우저에서 보는 공유 페이지"></td>
</tr>
</table>

실제 앱을 iOS 시뮬레이터에서 찍은 화면입니다. 저장한 글과 정리 결과는 예시이며, 가게·상품·전시 이름은 지어낸 것입니다.

## 주요 기능

- **저장**: 다른 앱의 공유, 사진첩, 카메라, 링크, 글로 저장합니다. 원본을 기기에 먼저 보관하므로 오프라인에서도 저장되고, 연결되면 서버로 보냅니다.
- **AI 정리**: 제목·요약·키워드를 만들고 종류·주제·지역으로 분류합니다. 단서가 부족하면 웹 검색으로 보완하고, 원본에서 읽은 값과 추정한 값을 구분합니다.
- **같은 대상 연결**: 이름과 지점·모델 같은 구분 단서가 모두 맞을 때만 자동으로 잇습니다. 모호하면 보류하고 사용자가 확인합니다.
- **다시 찾기**: 메모와 보관함에서 종류·지역·묶음별로 보고 검색합니다. 날짜가 다가온 메모와 근처에 저장해 둔 곳을 먼저 꺼내 보여 줍니다.
- **위치와 지도**: 장소 대상의 위치를 확인하고 네이버 지도로 엽니다.
- **웹 공유**: 고른 자료만 담은 공유 페이지를 만듭니다. 받는 사람은 로그인 없이 보고, 공유를 끝내면 더는 볼 수 없습니다.
- **로그인**: Google과 카카오를 지원합니다.

## 구조

### 시스템 구성

```mermaid
flowchart LR
    subgraph Phone["사용자 기기"]
        App["repick 앱<br/>Expo · React Native"]
        Local[("기기 보관<br/>SQLite · 파일")]
        App <--> Local
    end
    Visitor["공유받은 사람<br/>웹 브라우저"]

    subgraph Server["서버 · Spring Boot"]
        Api["REST API"]
        Worker["분석 작업"]
        Share["공유 웹<br/>Thymeleaf"]
    end

    DB[("PostgreSQL<br/>자료 · 대상 · 작업 대기열")]
    Files[("원본 파일")]
    Claude["Claude API"]
    Map["네이버 지도"]

    App <-->|"OpenAPI 계약"| Api
    App -->|"외부 열기"| Map
    Visitor --> Share
    Api <--> DB
    Api <--> Files
    Share --> DB
    Share --> Files
    Worker <--> DB
    Worker --> Files
    Worker <-->|"정리 · 웹 검색 · 연결 판단"| Claude
```

서버는 기능별 모듈로 나눈 하나의 애플리케이션입니다. 별도 메시지 큐 없이 PostgreSQL의 작업 표를 대기열로 씁니다.

### 자료가 정리되는 흐름

```mermaid
flowchart TD
    Save["저장<br/>기기에 원본 보관 후 서버로 전송"] --> Identify["식별<br/>Claude가 내용 · 대상 · 단서 추출"]
    Identify --> Enough{"단서가<br/>충분한가?"}
    Enough -->|"부족"| Search["웹 검색으로 보완"] --> Candidate
    Enough -->|"충분"| Candidate["후보<br/>이름이 비슷한 기존 대상 찾기"]
    Candidate -->|"후보 있음"| Judge{"판단<br/>Claude 판단과<br/>구분 단서 확인"}
    Candidate -->|"후보 없음"| Known{"식별된<br/>대상인가?"}
    Judge -->|"하나만 같음"| Link["기존 대상에 자동 연결"]
    Judge -->|"모호함"| Hold["보류<br/>사용자가 확인"]
    Judge -->|"모두 다름"| Known
    Known -->|"예"| New["새 대상 만들기"]
    Known -->|"아니요"| Unknown["미확인으로 남김"]
```

## 기술 스택

| 영역 | 기술 |
| --- | --- |
| 앱 | Expo SDK 58, React Native 0.88, TypeScript, Expo Router, SQLite |
| 서버 | Java 21, Spring Boot 4.1, Flyway, Thymeleaf |
| DB | PostgreSQL 18 (`pg_trgm` 유사도로 연결 후보 검색) |
| AI | Claude API (`claude-sonnet-5-5`, 구조화 출력, 웹 검색) |

## 시작하기

Docker, JDK 21, Node.js 22.13 이상이 필요합니다. Android는 Android Studio, iOS는 Xcode도 설치합니다.

**1. DB**

```sh
docker compose up -d
```

**2. 서버** (`http://localhost:8080`)

```sh
cd server
REPICK_DEV_LOGIN=1 ANTHROPIC_API_KEY=<API 키> ./gradlew bootRun
```

- API 키가 없어도 서버는 뜨지만 AI 정리는 되지 않습니다.
- `REPICK_DEV_LOGIN=1`은 로컬 시연 로그인용입니다. 누구나 시연 계정으로 들어올 수 있으므로 **운영 서버에서는 절대 켜지 마세요.**

**3. 앱**

```sh
cd app
npm install
npm run android   # 또는 npm run ios
```

- 개발 빌드에서 ‘Google로 계속하기’를 누르면 실제 Google 계정 대신 시연 계정으로 들어갑니다.
- iOS는 Google iOS 클라이언트 ID가 있어야 빌드됩니다. 실제 로그인 설정과 함께 [Google 로그인 설정](docs/setup/social-login.md#google-로그인-설정), [카카오 로그인 설정](docs/setup/social-login.md#카카오-로그인-설정)을 참고하세요.
- 다른 서버 주소를 쓰려면 `EXPO_PUBLIC_API_URL`로 지정합니다.

**테스트**

```sh
cd server && ./gradlew test                  # Docker 필요
cd app && npm test && npm run typecheck
```

`api/openapi.yaml`을 고치면 `cd app && npm run api:generate`로 앱의 API 타입을 다시 만듭니다.

## 개발 방식

- Spec 이슈를 구현 티켓으로 나누고, 티켓마다 PR을 올려 Squash and merge로 병합했습니다.
- 화면은 Figma 시안과 실제 앱을 나란히 비교하며 맞췄습니다([#112](https://github.com/repick-app/repick/issues/112)). 이후 메모·보관함 구조로 바꾸면서 시안에 없는 화면이 더해졌습니다([#139](https://github.com/repick-app/repick/pull/139)).
- Claude Code와 Codex 에이전트를 함께 썼고, 에이전트가 지킬 Git·PR·디자인 규칙은 [`CLAUDE.md`](CLAUDE.md)에 정했습니다.

## 문서

| 위치 | 내용 |
| --- | --- |
| [`docs/planning/`](docs/planning/README.md) | 기획 브리프와 결정 기록 |
| [`docs/research/`](docs/research) | 플랫폼·기술 선택을 위한 조사 |
| [`docs/design/`](docs/design/data-model-draft.md) | 데이터 모델 설계 |
| [`docs/features.md`](docs/features.md) | 기능 목록과 켜고 끄는 방법 |
| [`GLOSSARY.md`](GLOSSARY.md) | 자료·대상·연결 같은 용어 정의 |

## 팀

| 이름 | 역할 |
| --- | --- |
| 임성운 ([@Nebulaesthetic](https://github.com/Nebulaesthetic)) | 기획, 데이터 모델·아키텍처 설계, 서버·앱 구현 |
| 이동윤 ([@dongyunoss](https://github.com/dongyunoss)) | 기획, 캡처 즉시 저장 구현 계획, 메모·보관함 두 탭 구조와 에이전트 추천 구현 |
