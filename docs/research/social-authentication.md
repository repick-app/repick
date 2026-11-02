# Expo·Spring Boot 소셜 로그인의 공식 경로와 계정 경계

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [Expo·Spring Boot 소셜 로그인의 공식 경로와 계정 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/23)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

관련 합의: [Expo 개발 빌드·소셜 로그인·서버 보관 후 기기 사본 정리](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516330984), [Android·iOS 양쪽 지원과 미전송 자료의 계정 정책](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516077926)

상태: 공개 공식 문서 조사다. 공급자·인증 중개 서비스·세션 방식의 채택, 계정 등록·설정·키 발급, 앱 빌드·로그인·실기기 시험·결제·제품 구현을 수행하지 않았다. 개인 Developer 계정·공급자 프로젝트의 존재와 자격도 확인하지 않았다.

## 결론과 추천 후보

**문서상 구현 경로는 있다.** Google은 Android·iOS에 로그인 경로와 서버의 ID token 검증을 제공한다. Expo 개발 빌드는 사용자 네이티브 코드를 포함할 수 있으며, 현재 Expo Google 안내도 네이티브 로그인 라이브러리와 개발 빌드를 설명한다. [Google의 플랫폼 지원](https://developer.android.com/identity/sign-in/credential-manager-siwg), [Google iOS 서버 인증](https://developers.google.com/identity/sign-in/ios/backend-auth), [Expo Google 안내](https://docs.expo.dev/guides/google-authentication/)

**설계 추천이며 아직 미채택:** Google의 양쪽 OS 로그인과 Apple 로그인을 후보로 두고, 공급자 인증 증명을 Spring Boot에서 검증해 repick 내부 계정·세션으로 연결하는 직접 연동을 기준안으로 삼는다. 별도 인증 중개 서버가 반드시 필요한 구조는 아니다. 인증 자체보다 보관함·계정 경계가 중심인 현재 요구에 맞추되, 직접 연동은 세션·폐기·계정 연결을 직접 책임지는 선택이다.

**사용자에게 남는 중요한 선택:** Apple로 만든 보관함을 Android에서도 같은 계정으로 열게 할 것인지 명시해야 한다. iOS에만 Apple 버튼을 두고 Android에는 Google만 제공하면 Apple 단독 계정의 OS 전환 경로가 없다. Android의 Apple 웹 로그인 또는 로그인된 상태에서 다른 공급자를 명시적으로 연결하는 방법을 결정해야 하며, 이메일이 같다는 이유로 자동 병합해서 해결하지 않는다. 아래 플랫폼 제약을 근거로 한 설계 판단이다.

## 네이티브·브라우저·서버의 역할

| 경로 | 공식 지원과 제약 | repick에서의 판단 |
| --- | --- | --- |
| Google Android | 현행 Google 안내는 Credential Manager를 사용한다. ID token 요청에 서버용 client ID와 nonce를 넣고 서버에서 검증하는 경로가 있다. | 예전 Google Sign-In SDK를 새 기준으로 고정하지 않고 Credential Manager 지원 여부로 RN 연결 후보를 확인한다. |
| Google iOS | iOS client ID·역순 client ID URL scheme, 서버 인증용 server client ID를 구성한다. 받은 ID token을 HTTPS로 서버에 보내 검증한다. | 네이티브 설정을 포함한 개발 빌드에서 복귀·토큰의 대상 audience를 확인한다. |
| Apple iOS | Expo의 AppleAuthentication은 iOS용이며 Android·웹 지원이 아니다. Apple capability와 앱 식별 구성이 필요하다. | iOS 네이티브 후보로 사용하되 이 패키지가 Android까지 해결한다고 쓰지 않는다. |
| Apple Android/웹 | 웹 기반 경로가 있으며 Services ID를 기본 App ID와 연결한다. 반환 URL은 HTTPS 도메인이어야 하고 localhost·IP 주소·fragment는 허용되지 않는다. | 서버 본체의 로컬 실행과 공급자에게 등록할 반환 경로를 구분한다. 등록한 HTTPS 도메인 경로와 시험 기기에서의 접근을 확인하기 전에는 Apple Android 로그인이 검증됐다고 할 수 없다. |

근거: [Android 구현](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation), [Google iOS 설정](https://developers.google.com/identity/sign-in/ios/start-integrating), [Expo AppleAuthentication](https://docs.expo.dev/versions/latest/sdk/apple-authentication/), [Apple 웹 설정](https://developer.apple.com/help/account/capabilities/configure-sign-in-with-apple-for-the-web), [Apple 웹 반환 URL](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple).

현재 Expo 안내는 `react-native-nitro-google-signin`과 `@react-native-google-signin/google-signin`을 소개하며 Android Credential Manager 제공 방식의 차이를 명시한다. 후자는 해당 기능을 유료 제공에 포함한다고 설명한다. **라이브러리 이름만 보고 무료 최신 인증 경로를 확보했다고 판단하지 않는다.** 선정 RN·Expo 안정 버전과 지원·라이선스·API를 대조한 뒤 패키지를 고른다. 이 조사는 특정 패키지의 코드·빌드 적합성을 검증하지 않았다. [Expo Google 안내](https://docs.expo.dev/guides/google-authentication/)

일반적인 네이티브 OAuth 브라우저 경로는 앱 내 WebView 대신 외부 사용자 에이전트와 authorization code·PKCE를 사용하는 것이 표준 지침이다. state는 요청·복귀의 대응을, nonce는 ID token과 해당 로그인 요청의 대응을 보호한다. secret이 필요한 코드 교환은 서버에서 수행하고 앱 번들에 client secret을 넣지 않는다. 이는 Apple의 모든 SDK·웹 경로가 PKCE를 똑같이 지원한다는 뜻이 아니다. 공급자 네이티브 증명·nonce와 서버 코드 검증을 해당 문서에 맞춰 구성해야 한다. [RFC 8252 §§6–8](https://www.rfc-editor.org/rfc/rfc8252), [Expo OAuth 안내](https://docs.expo.dev/guides/authentication/), [Apple 사용자 검증](https://developer.apple.com/documentation/signinwithapple/verifying-a-user)

## 로컬 우선 검증에서 필요한 것

- Expo AuthSession은 사용자 지정 scheme의 OAuth/OIDC 시험에 Expo Go 대신 개발 빌드를 요구한다. 패키지가 Expo Go에 일부 포함돼 있다는 사실과 앱 고유 client ID·scheme·entitlement로 검증했다는 사실을 구분한다. [Expo OAuth 안내](https://docs.expo.dev/guides/authentication/)
- Google Android 등록에는 패키지와 서명 인증서 정보가 관련된다. debug·release·Play App Signing 인증서를 구분해야 하며 스토어 배포용 서명이 로컬 debug 서명과 같다고 가정하지 않는다. 스토어에 지금 올려야만 모든 로컬 시험이 가능하다는 뜻은 아니다. [Google client 인증](https://developers.google.com/android/guides/client-auth)
- Spring Security의 Google 웹 로그인 예제는 localhost callback을 설명한다. 그러나 이것은 PC 브라우저용 예제이며, 가상 기기의 localhost·PC 주소와 Apple 웹 callback을 모두 같은 방식으로 처리할 근거가 아니다. 네이티브 앱 → 로컬 API 통신과 공급자의 redirect 등록을 따로 시험한다. [Spring OAuth Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/core.html)
- 실제 Google·Apple 로그인은 외부 공급자 접근과 등록이 필요하다. 로컬 서버 실행을 전체 오프라인 로그인으로 해석하지 않는다. 미리 정한 개발 전용 신원으로 보관함 로직을 시험하는 것과 실제 공급자 인증을 구분한다. 이는 위 지원 경로를 기준으로 한 시험 설계 제안이다.
- AppleAuthentication 문서는 Simulator에서 일부 시험은 가능하지만 제한이 있으며 실기기 사용을 권장한다. 실제 선정 Simulator·OS·계정·앱 설정에서 로그인 성공을 확인한 결과는 아직 없다. [Expo AppleAuthentication의 개발·시험 안내](https://docs.expo.dev/versions/latest/sdk/apple-authentication/#development-and-testing)

**진행 순서 제안:** 먼저 Google로 양쪽 OS의 로컬 인증·보관함 연결을 검증하고, Apple을 제공할 OS·기존 계정의 이동 경로와 필요한 반환 URL을 결정한 뒤 추가한다. Apple 제공 범위나 공개 출시를 지금 확정한 것은 아니다. Apple 웹 반환 URL 조건만으로 API·DB 전체를 지금 외부 배포해야 한다고 해석하지 않는다.

## Spring Boot 직접 연동과 인증 중개 대안

| 구성 | 문서상 역할 | 선택 비용과 한계에 대한 판단 |
| --- | --- | --- |
| 공급자 직접 연동 + Spring Security | Spring Security는 OAuth Login과 JWT 검증 도구를 제공한다. Google은 서버가 검증한 ID token으로 자체 세션을 만드는 경로를 설명한다. | 추가 인증 서비스 없이 기존 API에 계정·세션 책임을 모을 수 있다. 공급자별 검증·갱신·철회·내부 세션·계정 연결을 설계하고 시험해야 한다. |
| Firebase Authentication | 공급자 로그인을 Firebase 신원으로 통합하고, 서버는 Admin SDK로 Firebase ID token을 검증할 수 있다. Java 지원이 있다. | 세션·계정 관리 기능을 활용할 수 있지만 Firebase 프로젝트·SDK·신원 및 외부 서비스 의존이 생긴다. Firebase token과 원래 Google/Apple token을 혼동하면 안 된다. |
| Keycloak 같은 OIDC broker | 외부 신원을 중개하고 자체 OIDC 인증·토큰·logout endpoint를 제공한다. | 앱은 공통 OIDC 경로를 사용할 수 있지만 별도 인증 서버·realm·DB·업그레이드·키/세션 운영과 callback 설정을 맡게 된다. 현재 두 공급자 요구만으로 필수 구성이라고 판단하지 않는다. |

근거: [Spring OAuth Login](https://docs.spring.io/spring-security/reference/servlet/oauth2/login/core.html), [Spring JWT 검증](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html), [Google 서버 인증](https://developers.google.com/identity/sign-in/ios/backend-auth), [Firebase ID token 검증](https://firebase.google.com/docs/auth/admin/verify-id-tokens), [Keycloak identity brokering](https://www.keycloak.org/docs/latest/server_admin/#_identity_broker), [Keycloak OIDC endpoint](https://www.keycloak.org/securing-apps/oidc-layers).

Firebase Auth Emulator는 개발 중인 신원·흐름 시험에 사용할 수 있지만 미서명 token과 모의 OAuth 동작을 제공하며 실제 공급자·기기·운영의 모든 보안을 재현하지 않는다. emulator 설정이 있는 Admin SDK는 미서명 token을 허용할 수 있으므로 운영 검증과 분리한다. 중개 서비스를 고르더라도 가상 시험을 실제 공급자 로그인 성공으로 보고하지 않는다. [Firebase Auth Emulator의 차이와 token](https://firebase.google.com/docs/emulator-suite/connect_auth)

## 보관함과 세션의 책임 경계

아래는 현재 제품 합의를 지키기 위한 **설계 추천**이며 세션 형식·수명·계정 연결 UI를 채택한 기록은 아니다.

1. **내부 계정과 공급자 신원을 분리한다.** 검증한 issuer·subject와 해당 client/app 범위를 내부 계정에 대응시킨다. Google은 이메일 대신 `sub`를 식별자로 쓰라고 명시한다. 보관함·미전송 원본의 소유자는 안정적인 repick 내부 계정으로 유지한다. [Google OIDC claims](https://developers.google.com/identity/openid-connect/openid-connect#an-id-tokens-payload)
2. **이메일 일치로 계정을 합치지 않는다.** 공급자 연결은 이미 로그인한 계정과 새 공급자 양쪽의 증명을 확인하는 명시적 행동으로 설계한다. Apple 숨김 이메일과 최초 응답 이후 이름 누락은 정상적인 경우다. 2026-08-24 Apple 공지는 새 숨김 이메일 도메인의 도입도 예고하므로 과거 relay 도메인만 허용하거나 도메인으로 신원을 판별하지 않는다. [Apple 웹 응답](https://developer.apple.com/documentation/signinwithapple/configuring-your-webpage-for-sign-in-with-apple), [Apple 이메일 도메인 공지](https://developer.apple.com/news/?id=1ptvdtcm)
3. **로그인 증명을 서버에서 검증한다.** 서명·키·issuer·허용 audience·만료와 요청에 연결한 nonce 등을 확인한다. Spring JWT 기본 검증이 모든 공급자용 로그인 검증·audience·nonce를 대신한다고 가정하지 않는다. 공급자 ID token을 이후 모든 repick API의 장기 세션으로 그대로 재사용하는 구조도 추천하지 않는다. [Google 검증](https://developers.google.com/identity/sign-in/ios/backend-auth), [Apple 검증](https://developer.apple.com/documentation/signinwithapple/verifying-a-user), [Spring JWT 검증](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html)
4. **repick 세션의 갱신·폐기를 따로 관리한다.** 짧은 접근 자격과 갱신·폐기 가능한 세션을 후보로 두고, refresh token 재사용 탐지·회전 또는 송신자 제한 등 해당 구조의 보호를 적용한다. 공급자 refresh token, repick 세션과 로그인된 SDK 상태는 같은 자격이 아니다. 정확한 수명·토큰 형식·동시 갱신은 후속 결정이다. [OAuth 보안 BCP §4.14](https://datatracker.ietf.org/doc/html/rfc9700#section-4.14)
5. **기기 원본 보호와 토큰 저장을 분리한다.** SecureStore는 작은 자격값 저장 후보이며 사진·대기 자료 자체의 유일한 저장소가 아니다. Android 앱 삭제, iOS Keychain의 재설치 잔존 가능성·보장되지 않는 복원, 생체 인증 변경의 접근 불가를 고려한다. 로그아웃 시 자격을 폐기해도 미전송 원본의 기존 소유자 표시는 유지해야 한다. [Expo SecureStore](https://docs.expo.dev/versions/latest/sdk/securestore/)
6. **공유 확장 안에서 전체 로그인 과정을 요구하지 않는다.** 마지막으로 확인한 내부 계정에 원본·인계 기록을 묶고 서버 인증이 없으면 인증 대기로 남기는 후보가 기존 저장 우선 정책에 맞는다. 다른 계정의 유효한 토큰으로 대신 보내지 않는다. 이 부분은 새 공식 API 보장이 아니라 기존 오프라인 정책과 [공유 확장 조사](offline-input-retry.md)를 조합한 설계 제안이며 실제 앱·확장 인계 시험이 필요하다.

Apple 권한 철회·repick 로그아웃·계정 삭제는 구분한다. Apple은 계정 삭제와 토큰 철회 처리를 별도로 설명하며, 토큰을 확보하지 못했다는 이유로 계정 삭제를 미뤄서는 안 된다고 안내한다. 계정 삭제 때의 서버 자료·기기 미전송 원본·공유 링크 처리 정책은 이번 소셜 로그인 방향만으로 정해진 것이 아니다. [Apple TN3194](https://developer.apple.com/documentation/technotes/tn3194-handling-account-deletions-and-revoking-tokens-for-sign-in-with-apple)

## 공개 출시와 미검증 사항

Apple App Review 4.8은 주 계정을 타사·소셜 로그인으로 생성/인증하는 앱에 동등한 프라이버시 특성을 갖춘 다른 로그인 선택지를 요구하며 예외도 둔다. 이를 “소셜 버튼이 있으면 어떤 경우에도 Apple 로그인이 필수”라고 단순화하지 않는다. Sign in with Apple은 유효한 후보이나, 현재 로컬 검증을 위해 스토어 심사·공개 출시를 먼저 해야 한다는 뜻은 아니다. [App Review 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)

아직 확인하지 않은 것은 다음과 같다.

- 실제 Google 프로젝트·테스트 사용자·서명/client ID 등록, Apple Developer 권한·capability·Services ID·등록된 반환 경로와 키 관리 여건.
- RN·Expo·선정 로그인 라이브러리의 안정 버전 호환·라이선스·양쪽 빌드, Credential Manager 및 Apple native/browser 복귀의 실제 동작.
- 잘못된 audience·nonce·만료·폐기·중복 로그인 요청, 통신 단절·서버 응답 유실·동시 갱신·계정 변경 때의 보관함 보호.
- 최초 응답의 이름·숨김 이메일, 공급자 철회·계정 삭제·공유 확장 미실행/종료·인증 대기 뒤 재개.
- 공급자·중개 서비스의 실제 적용 플랜과 비용·한도. 이번 조사에서 무료 이용·등록 가능성·운영 성능을 보장하지 않는다.

다음 결정은 공급자별 OS 지원 범위와 계정 전환/연결 경험, 직접 연동 또는 중개 서비스, 세션·폐기 정책이다. 실제 계정 설정이나 실기기를 당장 확보해야만 나머지 설계를 진행할 수 있는 것으로 취급하지 않는다.
