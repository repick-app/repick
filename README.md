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
   ‘Google로 계속하기’·‘카카오로 계속하기’는 아래 [Google 로그인 설정](#google-로그인-설정)·[카카오 로그인 설정](#카카오-로그인-설정)을 마친 개발 빌드에서만 된다. 설정 전에는 눌러도 로그인 화면에 남아 이유를 보인다.

## Google 로그인 설정

앱은 [react-native-nitro-google-signin](https://github.com/react-native-nitro-google-sign-in/google-signin) 2.3.1
(Android Credential Manager, iOS Google Sign-In SDK, `react-native-nitro-modules` 0.37.2)로 Google ID 토큰을 받고,
서버가 Google 공개 키로 서명·발급자·대상(aud)·만료와 서버가 이 로그인에 준 일회용 nonce를 확인해
(공급자, Google `sub`)의 계정을 찾거나 만든다.
이메일이 같아도 다른 로그인 수단의 계정과 합치지 않는다. 클라이언트 ID는 저장소에 넣지 않는다.

- [ ] [Google Cloud 콘솔](https://console.cloud.google.com/)에서 프로젝트를 만들고 OAuth 동의 화면(Google 인증 플랫폼)을 설정한다.
      사용자 유형은 외부, 게시 상태는 테스트, 범위는 `openid`·`email`·`profile`. 시험할 Google 계정을 테스트 사용자로 더한다.
- [ ] OAuth 클라이언트 **웹 애플리케이션**을 만든다. 이 ID가 `EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID`이고, Android에서 받은 ID 토큰의 aud다.
- [ ] OAuth 클라이언트 **Android**를 만든다. 패키지 이름 `com.nebulaesthetic.repick`, SHA-1은 개발 빌드의 서명 인증서다.
      `cd app && npx expo prebuild --platform android` 뒤
      `keytool -list -v -keystore android/app/debug.keystore -alias androiddebugkey -storepass android -keypass android`로 본다.
      배포(release·Play 앱 서명) 인증서는 SHA-1이 달라 따로 더한다.
- [ ] OAuth 클라이언트 **iOS**를 만든다. 번들 ID `com.nebulaesthetic.repick`. 이 ID가 `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`다.
- [ ] 앱 환경 변수를 `app/.env.local`(커밋하지 않는다)에 둔다.

      EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID=<웹 클라이언트 ID>.apps.googleusercontent.com
      EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID=<iOS 클라이언트 ID>.apps.googleusercontent.com

- [ ] 서버에 받아들일 클라이언트 ID(웹·iOS, 쉼표로 구분)를 준다. 비어 있으면 Google 로그인은 모두 `identity_invalid`로 거절된다.

      REPICK_AUTH_GOOGLE_CLIENT_IDS=<웹 클라이언트 ID>,<iOS 클라이언트 ID> ./gradlew bootRun

- [ ] 개발 빌드를 다시 만든다(네이티브 모듈과 iOS URL scheme이 바뀐다. Metro만 다시 띄워서는 안 된다).
      `cd app && npx expo prebuild --clean && npm run android` / `npm run ios`.
      iOS URL scheme(역순 클라이언트 ID)은 `app.config.ts`가 `EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID`에서 만든다.
- [ ] Android 에뮬레이터(Google Play 이미지, Google 계정 로그인)와 iOS 시뮬레이터에서 확인한다.
      로그인 → 홈, 같은 Google 계정으로 다른 기기에서 로그인 → 같은 보관함(`/api/me`의 `accountId`가 같음),
      계정 선택 취소 → 로그인 화면에 ‘Google 로그인을 취소했어요.’

## 카카오 로그인 설정

앱은 [@react-native-kakao/core·user](https://github.com/mym0404/react-native-kakao) 3.2.0
(카카오 공식 SDK의 커뮤니티 RN 브리지. 카카오 Android SDK 2.25.1, iOS SDK 2.29.0을 Swift Package Manager로 받는다)으로
카카오 OIDC ID 토큰을 받는다. 카카오톡이 있으면 카카오톡으로, 없으면 카카오계정(브라우저)으로 로그인한다.
서버는 [카카오 OIDC 검증 절차](https://developers.kakao.com/docs/ko/kakaologin/utilize#oidc)대로
카카오 공개 키(`https://kauth.kakao.com/.well-known/jwks.json`)로 RS256 서명, 발급자 `https://kauth.kakao.com`,
대상(aud = SDK를 초기화한 네이티브 앱 키), 만료와 서버가 이 로그인에 준 일회용 nonce를 확인해
(공급자, 카카오 회원번호 `sub`)의 계정을 찾거나 만든다. 이메일이 같아도 Google 계정과 합치지 않는다.
네이티브 앱 키는 저장소에 넣지 않는다. REST API 키·Client Secret은 쓰지 않는다.
카카오 Android SDK는 Maven Central이 아니라 카카오 저장소에 있어 `app.json`의 `expo-build-properties`가
`https://devrepo.kakao.com/nexus/content/groups/public/`을 더한다(키가 없어도 모듈이 링크되므로 늘 둔다).
iOS에서는 같은 플러그인이 개발 클라이언트의 네트워크 검사기를 끈다(`"ios": { "networkInspector": false }`).
검사기(`ExpoRequestInterceptorProtocol`)가 카카오 iOS SDK가 쓰는 Alamofire의 URLSession 델리게이트를 다른 큐에서 불러,
로그인 뒤 토큰 요청에서 `Session.request(for:)`의 `dispatchPrecondition`에 걸려 앱이 죽기 때문이다
(Podfile.properties.json의 `EX_DEV_CLIENT_NETWORK_INSPECTOR`가 `false`가 된다. 개발 빌드를 다시 만들어야 적용된다).

- [ ] [카카오 Developers](https://developers.kakao.com/)에서 앱을 만든다. 앱 키 중 **네이티브 앱 키**를 쓴다.
- [ ] 카카오 로그인을 사용 설정(ON)하고, **OpenID Connect**도 활성화한다. 꺼져 있으면 ID 토큰이 오지 않아
      로그인 화면에 ‘카카오 로그인을 마치지 못했어요. … (no_id_token)’이 보인다.
- [ ] 동의항목은 필수로 받을 것이 없다(계정은 회원번호로만 찾는다). 이메일(`account_email`)은 비즈 앱·테스트 앱 권한이 필요해 받지 않아도 된다.
- [ ] 플랫폼 **Android**를 등록한다. 패키지명 `com.nebulaesthetic.repick`, 키 해시는 개발 빌드 서명 인증서의 SHA-1을 Base64로 바꾼 값이다.
      `cd app && npx expo prebuild --platform android` 뒤
      `keytool -exportcert -alias androiddebugkey -keystore android/app/debug.keystore -storepass android | openssl sha1 -binary | openssl base64`로 본다.
      배포(release·Play 앱 서명) 인증서의 키 해시는 따로 더한다.
- [ ] 플랫폼 **iOS**를 등록한다. 번들 ID `com.nebulaesthetic.repick`.
- [ ] 앱 환경 변수를 `app/.env.local`(커밋하지 않는다)에 둔다.

      EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY=<네이티브 앱 키>

- [ ] 서버에 받아들일 앱 키(ID 토큰의 aud, 쉼표로 여러 개)를 준다. 비어 있으면 카카오 로그인은 모두 `identity_invalid`로 거절된다.
      카카오 회원번호는 앱마다 달라, 다른 카카오 앱의 키를 섞으면 같은 사람이 다른 계정이 된다. 한 앱의 키만 넣는다.

      REPICK_AUTH_KAKAO_APP_KEYS=<네이티브 앱 키> ./gradlew bootRun

- [ ] 개발 빌드를 다시 만든다(네이티브 모듈과 `kakao{네이티브 앱 키}` scheme이 바뀐다. Metro만 다시 띄워서는 안 된다).
      `cd app && npx expo prebuild --clean && npm run android` / `npm run ios`.
      `app.config.ts`가 키가 있을 때만 SDK 플러그인을 넣어 Android `AuthCodeHandlerActivity`(`kakao{키}://oauth`),
      iOS URL scheme·`LSApplicationQueriesSchemes`(`kakaokompassauth`·`kakaolink`·`kakaoplus`)·카카오톡 복귀 URL 처리를 만든다.
- [ ] Android 에뮬레이터와 iOS 시뮬레이터에서 확인한다(카카오톡이 없으니 카카오계정 브라우저 로그인).
      로그인 → 홈, 같은 카카오 계정으로 다른 기기에서 로그인 → 같은 보관함(`/api/me`의 `accountId`가 같고 `provider`가 `kakao`),
      Google 계정과 이메일이 같아도 다른 `accountId`, 로그인 창을 닫으면 → 로그인 화면에 ‘카카오 로그인을 취소했어요.’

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
