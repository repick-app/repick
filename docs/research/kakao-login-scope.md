# 카카오 로그인 추가의 공식 경로와 공급자 구성

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [카카오 로그인 추가의 공식 경로와 공급자 구성을 조사한다](https://github.com/Nebulaesthetic/repick/issues/25)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

선행 조사: [소셜 로그인 공식 경로와 계정 경계](social-authentication.md)

상태: 공개 공식 문서 조사다. 공급자 구성을 채택하거나 개인 개발자 계정·권한을 확인하지 않았다. 앱 등록·키 발급·로그인/API 호출·SDK 설치·빌드·실기기 시험·결제·제품 구현은 수행하지 않았다.

## 추천

**Google과 카카오를 Android·iOS 공통 로그인 후보로 추천한다.** 카카오는 양쪽 네이티브 SDK와 카카오계정 브라우저 로그인 경로가 있어, Google 외의 선택지를 원하는 현재 방향에 맞는다. 카카오톡 이용자의 앱 전환 로그인을 활용할 수 있고, 카카오톡을 쓸 수 없을 때 브라우저의 카카오계정 경로를 제공할 수 있다. 이는 제품 적합성 판단이며 국내 점유율 수치나 가입 전환율을 측정한 결론은 아니다. [공식 지원 범위](https://developers.kakao.com/docs/ko/getting-started/scope-of-support), [Android 로그인](https://developers.kakao.com/docs/ko/kakaologin/android), [iOS 로그인](https://developers.kakao.com/docs/ko/kakaologin/ios)

**공개 iOS 출시를 한다면 Apple 로그인도 제공하는 구성을 권고한다.** Google·카카오가 주 계정 로그인인 일반 소비자 앱은 App Review 4.8의 동등한 프라이버시 특성을 갖춘 대안 요건을 함께 충족해야 한다. 문서에는 예외가 있지만, 졸업프로젝트라는 이유만으로 교육기관 계정 전용 앱 예외가 되는 것은 아니다. 현재 로컬 검증을 위해 스토어 심사를 먼저 진행할 필요는 없다. [Apple App Review 4.8](https://developer.apple.com/app-store/review/guidelines/#login-services)

따라서 **초기 공통 후보는 Google+카카오, 공개 iOS 출시 구성은 Apple까지 포함**하는 안이다. Apple 단독 계정의 Android 접근은 Apple 웹 로그인 또는 명시적 공급자 연결 등으로 별도 정한다. 네이버 등 추가 공급자는 실제 사용자 요구가 드러난 뒤 재검토하는 편을 추천한다. 이 문단은 추천이며 아직 사용자 채택 기록은 아니다.

## 공식 지원과 Expo 연결의 차이

| 경계 | 문서상 사실 | repick에서의 판단 |
| --- | --- | --- |
| 카카오 공식 SDK | 공식 표는 REST API·JavaScript·Android·iOS·Flutter를 제공한다. React Native·Expo SDK는 공식 지원 표에 없다. | 커뮤니티 RN 브리지를 카카오 공식 SDK라고 부르지 않는다. |
| Android 로그인 | 카카오톡 실행 가능 여부를 확인하고 `loginWithKakaoTalk` 또는 브라우저의 `loginWithKakaoAccount`를 사용할 수 있다. 사용자 취소와 카카오톡 실행 불가를 구분하는 예제가 있다. | 취소를 자동 재로그인으로 덮지 않고, 실행 불가 때 브라우저 경로를 지원할 후보가 있다. |
| iOS 로그인 | 카카오톡 앱 전환과 OS 기본 브라우저 로그인을 제공한다. SDK는 브라우저 로그인에 WebView를 쓰지 않는다고 명시한다. | 복귀·취소·기존 브라우저 세션·다른 계정 선택을 시험한다. |
| Expo 개발 빌드 | Expo는 Swift/Kotlin 네이티브 코드와 네이티브 라이브러리를 포함할 수 있다. | 검증한 RN 브리지 또는 직접 네이티브 모듈로 연결할 수 있는 후보 경로다. Expo Go만으로 앱 고유 설정·복귀를 검증했다고 하지 않는다. |

근거: [Kakao 지원 범위](https://developers.kakao.com/docs/ko/getting-started/scope-of-support), [Android 로그인](https://developers.kakao.com/docs/ko/kakaologin/android), [iOS 로그인](https://developers.kakao.com/docs/ko/kakaologin/ios), [Expo 네이티브 코드](https://docs.expo.dev/workflow/customizing/).

**현행 iOS 설치 제약:** 카카오 iOS 문서는 SDK 2.23.0부터 CocoaPods 설치 지원을 종료하고 Swift Package Manager 경로를 안내한다. 따라서 오래된 RN 브리지의 Pod 의존만 보고 최신 카카오 SDK·Expo 버전 호환을 확정하면 안 된다. 어떤 브리지·config plugin·네이티브 프로젝트 관리 방식을 사용할지는 실제 의존성과 양쪽 빌드를 확인해 결정한다. [Kakao iOS 시작하기](https://developers.kakao.com/docs/ko/ios/getting-started)

## 등록과 로컬 우선 검증

- 카카오 로그인 사용 설정을 켜고 필요한 플랫폼·redirect 정보를 등록한다. OIDC를 쓰려면 별도로 활성화한다. REST API 키는 현재 기본 client secret 활성화 조건을 확인해야 하며, 해당 비밀값을 앱 번들에 넣는 방식으로 처리하지 않는다. [로그인 설정](https://developers.kakao.com/docs/ko/kakaologin/prerequisite)
- Android는 패키지명과 키 해시를, iOS는 번들 ID를 등록한다. 개발 환경별 debug 인증서·release/스토어 서명 정보를 구분한다. [플랫폼 키](https://developers.kakao.com/docs/ko/app-setting/app), [Android 키 해시](https://developers.kakao.com/docs/ko/android/getting-started)
- iOS는 `kakao${NATIVE_APP_KEY}://oauth` 복귀를 위한 URL scheme 설정이 필요하다. 브리지에서 생성한 설정과 앱의 실제 scheme·번들 정보를 대조한다. [iOS URL scheme](https://developers.kakao.com/docs/ko/ios/getting-started)
- REST/브라우저 경로의 등록 redirect는 HTTP·HTTPS만 지원하며 실제 요청 값과 정확히 일치해야 한다. 네이티브 SDK의 카카오 앱 scheme을 REST API redirect로 그대로 대체하지 않는다. 가상 기기에서 보는 PC 서버 주소·브라우저의 반환 주소를 각각 확인한다. 이 조사에서는 임의의 localhost URL을 등록·실행하지 않았다. [리다이렉트 URI 규칙](https://developers.kakao.com/docs/ko/app-setting/app#redirect-uri)
- 로컬 API 실행과 외부 카카오 인증은 양립하는 구성 후보이나 실제 로그인에는 공급자 접속·등록이 필요하다. 가상 기기의 브라우저 로그인과 실기기 카카오톡 앱 전환 성공은 별도로 확인한다. 이는 위 공식 경로를 근거로 한 시험 설계 판단이다.

## Spring Boot 검증과 보관함의 계정 경계

**권고:** 기존 직접 연동 후보를 유지해, 앱이 받은 공급자 증명을 API가 검증하고 안정적인 repick 내부 계정·세션에 대응시킨다. 공급자마다 다른 앱 키·audience·인증 경로를 허용 목록으로 관리하고, 검증되지 않은 사용자 ID 문자열만으로 로그인시키지 않는다. Spring의 JWT 도구를 쓰더라도 공급자별 로그인 요청 대응·audience·nonce 검증까지 자동 완료된 것으로 보지 않는다. [Spring JWT 검증](https://docs.spring.io/spring-security/reference/servlet/oauth2/resource-server/jwt.html)

카카오 OIDC는 ID token과 표준 discovery/JWKS 경로를 제공한다. 공식 검증 절차는 `iss=https://kauth.kakao.com`, 허용 앱 키인 `aud`, `exp`, 요청에 대응한 `nonce`와 공개키 `kid`에 따른 RS256 서명을 확인한다. Discovery 문서는 PKCE의 S256을 표시하지만, 선정 SDK/브라우저 경로의 파라미터·처리 구현을 별도로 대조해야 한다. [OIDC 검증](https://developers.kakao.com/docs/ko/kakaologin/utilize), [REST API discovery](https://developers.kakao.com/docs/ko/kakaologin/rest-api)

카카오의 `sub`/회원번호는 서비스 앱별 사용자 식별자이며 이메일·프로필은 동의와 제공 조건이 있는 별도 정보다. **설계 권고:** `공급자 + issuer/앱 범위 + sub`를 내부 계정에 대응시키고 Google 이메일과 같다는 이유로 자동 병합하지 않는다. 같은 보관함을 두 로그인으로 열려면 현재 계정 재인증과 새 공급자 증명을 확인하는 명시적 연결을 둔다. 미전송 원본의 소유자는 바뀌지 않는다. [회원번호·동의 정보](https://developers.kakao.com/docs/ko/kakaologin/utilize)

로그아웃·카카오계정 브라우저 세션 종료·공급자 연결 해제·repick 계정 삭제는 구분한다. 카카오의 연결 해제는 동의를 철회하고 access/refresh token을 폐기하며, 서비스 측 조치와 연결 해제 웹훅 경로도 설명한다. **설계 권고:** 공급자 철회 뒤에도 repick 세션이 무조건 유효하게 남지 않도록 갱신·폐기 책임을 두되, 계정 삭제 시 원본·공유 링크 처리 정책은 별도 사용자 결정으로 남긴다. [연결 해제 API](https://developers.kakao.com/docs/ko/kakaologin/rest-api#unlink), [웹훅과 로그아웃 구분](https://developers.kakao.com/docs/ko/kakaologin/utilize)

## 동의항목·비용의 경계

기본 카카오 로그인과 Kakao Sync·추가 개인정보 권한을 동일시하지 않는다. 기본 로그인 설정은 비즈 앱을 모든 경우의 필수 조건으로 열거하지 않으며, 일부 동의항목·추가 기능에는 별도 권한이 필요하다. 따라서 이메일을 필수로 받아야만 보관함을 식별할 수 있는 설계부터 채택하지 않는다. [필수 설정과 추가 기능](https://developers.kakao.com/docs/ko/kakaologin/prerequisite), [회원번호](https://developers.kakao.com/docs/ko/kakaologin/utilize)

현재 동의항목 표는 닉네임·프로필 사진의 기본 제공 권한과 `account_email`의 비즈 앱 또는 테스트 앱 권한을 구분한다. 여기서 권한은 항목을 요청할 수 있는 범위이며 사용자 동의 없이 모든 프로필을 수집해도 된다는 뜻이 아니다. 사업자등록번호가 없는 개인 개발자의 비즈 앱 전환 경로도 있으나 본인인증·약관 동의가 필요하다. 테스트 앱은 비즈 앱에서 만들고 멤버만 이용하는 조건이 있다. [동의항목 표](https://developers.kakao.com/docs/ko/kakaologin/utilize#scope-personal-information), [비즈·개인 개발자·테스트 앱](https://developers.kakao.com/docs/ko/app-setting/app)

공개 무료 쿼터는 앱 전체 API 합산 월 3,000,000건으로 안내한다. 별도로 사용자당 access token 발급은 10분당 20개, refresh token 발급은 60분당 30개 제한이다. **월 300만 명 사용자 또는 300만 번의 전체 로그인 완료를 보장하는 수치가 아니다.** SDK·API의 문서상 제공과 실제 프로젝트의 승인·남은 쿼터는 구분하며, 이번 조사로 무제한 무료 로그인이나 실제 등록 완료를 보장하지 않는다. [공식 쿼터](https://developers.kakao.com/docs/ko/getting-started/quota)

## 미검증 항목과 후속 결정

아직 검증하지 않은 사항은 실제 개발자 앱/동의항목 등록, RN·Expo·브리지·현행 SPM SDK의 호환, 양쪽 빌드와 scheme 복귀, 카카오톡 설치/미설치·취소, 토큰의 잘못된 audience/nonce·만료/철회, Google·카카오 명시적 연결과 경쟁 요청, 계정 변경·오프라인 원본 보호다.

최종 공급자 구성을 채택한 뒤 개발 빌드에서 최소 로그인 경로를 확인한다. 카카오 로그인 추가를 카카오톡 메시지 발송·친구 목록·repick 자료 공유 기능의 추가 채택으로 확대하지 않는다.
