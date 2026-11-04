# repick

repick 프로젝트 저장소입니다.

repick은 분야와 관계없이 여러 곳에서 발견한 취향과 관심 정보를 한곳에 저장하고 정리해, 필요한 순간 다시 활용할 수 있도록 돕는 앱입니다.

기획은 [기획 브리프 v0.1](docs/planning/brief-v0.1.md)과 [기획·설계 Map](https://github.com/Nebulaesthetic/repick/issues/1)에서 이어갑니다. 문서와 결정 기록의 위치는 [기획 안내](docs/planning/README.md)를 참고합니다.

| 폴더 | 내용 |
| --- | --- |
| `api/openapi.yaml` | 앱↔서버 계약(OpenAPI). 앱의 TS 클라이언트를 여기서 생성한다. |
| `server/` | Spring Boot 모듈러 모놀리스(Java 21, PostgreSQL) |
| `app/` | Expo SDK 58(RN 0.88) 개발 빌드 앱 |
| `compose.yaml` | 로컬 PostgreSQL + Mailpit(로컬 메일 서버) |

## 준비물

- Docker
- JDK 21
- Node.js 22.13 이상(Expo 58 요구)
- Android: Android Studio와 에뮬레이터 / iOS: Xcode 최신 버전과 시뮬레이터

## 로컬 실행

1. DB와 메일 서버를 띄운다.

   ```sh
   docker compose up -d
   ```

   - PostgreSQL: `localhost:5432` (DB·사용자·비밀번호 모두 `repick`)
   - Mailpit 받은편지함: http://localhost:8025 (SMTP `localhost:1025`)

2. 서버를 실행한다. 시작할 때 Flyway가 스키마를 만든다.

   ```sh
   cd server
   ./gradlew bootRun
   ```

   서버는 `http://localhost:8080`에서 뜬다. 저장한 자료를 Claude로 정리하려면 `ANTHROPIC_API_KEY`(또는 `ant auth login` 프로필)가 있어야 한다. 키가 없어도 서버는 뜨고, 정리 작업은 ‘정리 문제’로 남는다. HEIC 사진을 정리하려면 `heif-convert`(libheif)나 ImageMagick이 설치돼 있어야 한다(macOS는 기본 `sips`로도 된다). 작업 스레드 수·재시도·모델 ID는 `repick.analysis`에서 바꾼다. 인증 코드 유효 시간·시도 횟수·재발송 간격·세션 수명은 `server/src/main/resources/application.yml`의 `repick.auth`에서 바꾼다. 업로드한 원본은 `server/data/originals`에 쌓인다(`REPICK_ORIGINALS_DIR`로 바꾼다).

3. 앱을 개발 빌드로 실행한다.

   ```sh
   cd app
   npm install
   npm run android   # 또는 npm run ios
   ```

   앱은 Android 에뮬레이터에서 `http://10.0.2.2:8080`, iOS 시뮬레이터에서 `http://localhost:8080`으로 서버를 부른다. 다른 주소는 `EXPO_PUBLIC_API_URL`로 지정한다.

4. 앱에서 이메일을 입력하고, Mailpit(http://localhost:8025)에 도착한 6자리 코드를 넣으면 홈이 열린다.

## 테스트

```sh
cd server && ./gradlew test   # S1: 실제 PostgreSQL(Testcontainers, Docker 필요) + HTTP 호출
cd app && npm test            # S2: 앱 기기 보관 코어(메모리 구현 주입)
cd app && npm run typecheck
```

## API 계약 바꾸기

`api/openapi.yaml`을 고친 뒤 앱 클라이언트 타입을 다시 생성한다.

```sh
cd app && npm run api:generate
```
