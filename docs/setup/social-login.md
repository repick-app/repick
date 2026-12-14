# 소셜 로그인 설정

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
