# Expo·로그인 SDK의 안정 버전과 최소 지원 OS 후보

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [Expo·로그인 SDK의 안정 버전과 최소 지원 OS 후보를 확인한다](https://github.com/Nebulaesthetic/repick/issues/29)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

상태: 공개 공식 문서·릴리스·공식 소스와 선택된 로컬 도구 버전의 읽기 전용 확인이다. 설치·업그레이드·앱 생성·빌드·가상/실기기 시험·공급자 등록·인증/API 호출·결제·배포는 수행하지 않았다. 아래 후보는 사용자 채택·전체 의존성 호환 확인과 구분한다.

## 결론과 추천 후보

**Expo SDK 58의 안정 계열과 대응 React Native 0.88을 기준 후보로 추천한다.** 조사일의 공식 SDK 58 브랜치에는 RN 0.88.1이 대응값으로 기록돼 있다. 최소 사용자 OS 후보는 **Android 7/API 24 이상·iOS 16.4 이상**이다. 현재 확인한 Google·카카오의 공식 네이티브 SDK 최소 조건은 이보다 높지 않다. 다만 미선정 RN 브리지·공유 확장·추가 의존성의 조건이 최종 하한을 올릴 수 있으므로 전체 호환이나 최소 OS에서의 실제 성공을 확정하지 않는다.

이 기준은 최신 숫자 자체보다 Expo가 지원하는 버전 조합과 현행 네이티브 SDK 경로를 함께 유지하려는 설계 판단이다. 구체 Expo 패치·의존성 잠금과 빌드 도구를 고정한 작은 양쪽 OS 확인을 채택 전 관문으로 둔다. 더 오래된 OS가 필수라면 최신 SDK의 하한을 설정값만 낮춰 우회하지 않고, 이전 SDK·로그인 SDK의 지원/보안·브리지·검증 비용을 다시 비교한다.

**현재 선택된 로컬 Node·Xcode는 이 기준에 미달한다.** 앱 지원 OS의 선택과 개발 PC의 도구 준비는 다른 문제다. 도구 준비는 필요하지만 외부 서버 배포·스토어 공개·유료 클라우드 빌드를 지금 필수로 만드는 근거는 아니다.

## Expo 안정 기준과 문서의 버전 구분

공식 changelog에는 2026-09-15 SDK 58 Beta와 별도로 **2026-10-15 SDK 58 정식 릴리스**가 있다. release는 RN 0.88을 포함한다고 설명한다. `latest` 링크만 믿지 않고 버전 고정 문서와 sdk-58 대응 소스를 대조했다. canary·beta는 정식 계열과 구분하며, SDK 58 자체가 안정판이라는 사실이 포함된 모든 실험 기능의 안정성을 뜻하지 않는다. [정식 릴리스](https://expo.dev/changelog/sdk-58), [버전 고정 참고문서](https://docs.expo.dev/versions/v58.0.0/), [공식 대응 모듈 소스](https://github.com/expo/expo/blob/sdk-58/packages/expo/bundledNativeModules.json)

| 항목 | 공식 SDK 58 기준 | 해석·고정할 범위 |
| --- | --- | --- |
| Expo·RN·React | Expo 58 / RN 0.88 / React 19.3.0. sdk-58 소스의 RN 대응값은 0.88.1 | 임의의 RN 최신판을 Expo와 독립 혼합하지 않는다. 정확한 Expo 패치와 잠금 파일은 후속 고정한다. |
| Node | 참고표 최소 22.13.x. 릴리스는 22 계열 22.13+, 24 계열 24.3+, 26+를 명시하고 홀수 계열은 미지원이라고 설명 | 기준 후보는 지원되는 짝수 계열 22.13+이며 실제 고정 패치는 후속 확인한다. |
| Android 사용자 OS | 7+/API 24+ | compile/target SDK 번호와 설치 가능한 최소 OS를 구분한다. |
| Android 컴파일/target | compileSdk 37 / targetSdk 36 | Gradle·AGP·Build Tools를 개별 최신판으로 조합하지 않고 SDK 58 템플릿에 대응시킨다. |
| iOS 사용자 OS | 16.4+ | Xcode 자체 버전·iOS SDK·시뮬레이터 런타임과 다른 값이다. |
| Xcode | 26.4+ | 안정 Xcode 26.4.1 이상에서 먼저 조합을 확인할 수 있다. Xcode 27 계열은 별도의 수신/로그인·생명주기 대조를 포함한다. |
| JDK | RN 환경 안내는 JDK 17을 권고하고 더 높은 버전에서 문제가 생길 수 있다고 경고 | Android 빌드용 JDK 17을 우선 확인 후보로 둔다. 서버 Java 버전과 별개다. 정확한 Gradle/AGP 요구를 생성될 템플릿과 확인한다. |

근거: [Expo SDK 58 대응/플랫폼 표](https://docs.expo.dev/versions/v58.0.0/#each-expo-sdk-version-depends-on-a-react-native-version), [SDK 58 도구 변경](https://expo.dev/changelog/sdk-58#tool-version-bumps), [RN 환경 안내](https://reactnative.dev/docs/set-up-your-environment).

공식 RN 환경 안내에는 일반 Android SDK 35/Node 22.11.0+ 안내도 남아 있다. **Expo 앱의 해당 빌드 조합에는 Expo SDK 58의 더 구체적인 대응 조건을 우선 대조**한다. AGP 9와 호환된다는 SDK 릴리스 문장을 ‘모든 생성 프로젝트가 AGP 9로 고정된다’는 뜻으로 확대하지 않는다.

Apple의 지원표는 Xcode 26.4.1에 macOS Tahoe 26.2~26.x, Xcode 27 계열에 macOS Tahoe 26.6 이상을 명시한다. Xcode 27의 Simulator 지원은 iOS 17+로 적혀 있으므로 deployment target 16.4가 가능하다는 사실과 16.4 시뮬레이터 시험 가능을 같은 것으로 쓰지 않는다. 실제 고정할 Xcode·시뮬레이터 런타임과 최소 OS 검증 수단을 함께 확인한다. [Apple Xcode 요구사항](https://developer.apple.com/xcode/system-requirements)

## 로그인 SDK가 추가하는 공식 조건

| 경로 | 조사일의 공식 현황 | 남는 호환 경계 |
| --- | --- | --- |
| Google Android | Credential Manager 안정판 1.6.0, 1.7.0-alpha03은 알파. 1.6 계열의 기본 minSdk는 API 23 | Google 개요의 API 19+ 일반 설명보다 선택한 credentials·play-services-auth·별도 googleid 아티팩트의 조건을 대조한다. 알파가 포함된 시작 예제를 안정 조합으로 그대로 채택하지 않는다. |
| Google iOS | 공식 10.1.0(2026-10-23). 10.0에서 iOS 15.0으로 하한 상향 | 시작 안내의 9.0.0 예시는 최신 버전 선언이 아니다. 10.1.0은 Swift tools 6.0 기본 manifest와 별도 Swift 5.7 manifest가 있어 Swift 6만 필수라고 단정하지 않는다. |
| Kakao Android | 공식 2.26.0(2026-10-23). Android 6/API 23+, Android Studio 3.6.1+ 안내. 2.23.4에서 SDK의 compile/target 36 변경 | 오래된 Studio 최소 안내로 Expo 58 빌드 도구가 충족된다고 보지 않는다. 이 문서만으로 현행 Java·Gradle·AGP의 정확한 최소를 더 확정하지 않는다. |
| Kakao iOS | 공식 2.30.0(2026-10-27). Xcode 26+, iOS/deployment target 15.0+, Swift 5.0+ | 2.23.0부터 CocoaPods 설치 지원 종료, 현행 SPM 경로. SDK 2.29.0에서 최소 iOS 13→15 변경. 특정 버전 고정과 연결을 확인한다. |

근거: [Credentials 릴리스](https://developer.android.com/jetpack/androidx/releases/credentials), [Google Android 구현](https://developer.android.com/identity/sign-in/credential-manager-siwg-implementation), [Google iOS 릴리스](https://github.com/google/GoogleSignIn-iOS/releases), [Google 10.1.0 기본 manifest](https://raw.githubusercontent.com/google/GoogleSignIn-iOS/10.1.0/Package.swift), [Swift 5.7 manifest](https://raw.githubusercontent.com/google/GoogleSignIn-iOS/10.1.0/Package@swift-5.7.swift), [Kakao Android 시작](https://developers.kakao.com/docs/ko/android/getting-started), [Android 변경 이력](https://developers.kakao.com/docs/ko/android/download), [Kakao iOS 시작](https://developers.kakao.com/docs/ko/ios/getting-started), [iOS 변경 이력](https://developers.kakao.com/docs/ko/ios/download).

위는 **공급자의 네이티브 SDK 조건**이다. RN 브리지가 해당 버전을 실제로 사용하고 새로운 RN 아키텍처와 Expo SDK 58에서 동작한다는 검증은 아니다. 카카오의 공식 네이티브 지원을 공식 React Native/Expo SDK라고 부르지 않는다. Google의 Credential Manager·googleid 버전, iOS SDK와 브리지 버전도 같은 번호 체계가 아니다.

SDK 58의 전체 앱 SwiftPM 빌드 지원은 preview이고 CocoaPods가 기본·지원 경로다. 이것과 **앱에 Kakao Swift Package를 연결하는 작업**은 구분한다. Kakao가 SPM만 제공한다는 이유로 전체 Expo 앱을 미검증 SwiftPM 빌드 방식으로 바꿔야 한다고 결론 내리지 않는다. 기존 프로젝트의 SPM 연결을 유지할 config plugin/네이티브 변경의 소유 위치와 재생성 결과를 별도로 확인한다. [SDK 58 SwiftPM 설명](https://expo.dev/changelog/sdk-58#swift-package-manager-builds), [CNG와 템플릿](https://docs.expo.dev/workflow/continuous-native-generation/)

## 채택한 파일·SQLite·SecureStore·카메라/공유 요구의 대조

SDK 58의 대응 소스와 버전 문서는 FileSystem·SQLite·SecureStore·Camera 패키지를 제공한다. 원본은 앱 관리 영속 파일, 전송/열람 메타데이터는 SQLite, 작은 자격은 SecureStore라는 기존 경계와 양립할 문서상 경로다. 원본 파일과 SQLite의 중간 실패·App Group 인계·동시 갱신·자격 접근·캐시 정리가 자동으로 원자화되거나 실제 성공한 것은 아니다. [FileSystem 58](https://docs.expo.dev/versions/v58.0.0/sdk/filesystem/), [SQLite 58](https://docs.expo.dev/versions/v58.0.0/sdk/sqlite/), [SecureStore 58](https://docs.expo.dev/versions/v58.0.0/sdk/securestore/)

카메라의 권한·촬영·임시 사진에서 앱 관리 원본으로의 보관, 선택형 사진첩 저장은 기존 정책대로 구분해 검증한다. 공유 수신은 SDK 58 문서에서도 experimental이며 기존 조사에서 확인한 iOS 본체 실행 의존·확장 내부 미리보기/보관 요구를 다시 대조해야 한다. SDK 안정 릴리스 자체로 기존 수신 UX를 만족한다고 주장하지 않는다. [Camera 58](https://docs.expo.dev/versions/v58.0.0/sdk/camera/), [Sharing 58](https://docs.expo.dev/versions/v58.0.0/sdk/sharing/)

기존 근거와 미검증 항목은 [React Native 공통 개발 조사](react-native-platform-boundaries.md), [오프라인 인계 조사](offline-input-retry.md), [소셜 로그인 조사](social-authentication.md), [카카오 조사](kakao-login-scope.md)를 재사용한다. 수신 브리지 목록을 새로 늘리거나 CNG·직접 네이티브 관리 방식·브리지 제품을 이번 조사로 채택하지 않는다.

## 선택된 로컬 도구의 읽기 전용 확인

2026-10-30 현재 명령으로 선택된 값이다. 다른 설치본 전체를 조사하거나 도구를 바꾸지 않았다. 현재 저장소에서는 package.json·app.json/app.config·Podfile·build.gradle 등 모바일 의존성/네이티브 프로젝트 파일을 찾지 못했다. 따라서 미래 기준선 제안과 선택된 도구의 스냅샷이며, 기존 모바일 프로젝트의 의존성 조합을 검증한 결과가 아니다.

| 확인 대상 | 실제 반환값 | 판단 |
| --- | --- | --- |
| Node | v21.6.0 | Expo 58의 문서상 최소/지원 계열과 맞지 않는다. |
| Xcode | 15.2, build 15C500b | Expo 58·현행 Kakao iOS 조건에 미달한다. |
| Xcode 선택 경로 | `/Applications/Xcode.app/Contents/Developer` | 이 경로가 선택됐음을 확인했을 뿐 다른 Xcode 설치본의 부재를 확인한 것은 아니다. |
| macOS | 26.6.2 | Apple 표의 Xcode 26.4.1 및 27 계열 호스트 범위와 대조할 수 있다. 실제 설치·실행 적합성은 미검증이다. |
| Java | Zulu OpenJDK 21.0.7 | RN 권고 JDK 17과 다르다. 이 사실만으로 모든 빌드가 실패한다고 단정하지 않는다. |
| adb | 1.0.41, platform-tools 34.0.5-10900879 | 도구 존재만 확인했다. SDK Platform 37·Build Tools·가상 기기·Gradle 조합 준비 완료의 증거가 아니다. |

실행한 확인은 `node --version`, `xcodebuild -version`, `xcode-select -p`, `java -version`, `sw_vers -productVersion`, `adb version`이다. Xcode 버전 출력에 파일 이벤트 스트림 경고가 동반됐으나 버전은 반환됐다. 앱 빌드·프로젝트 검사 결과로 해석하지 않는다.

## 채택 전 남는 작은 확인

1. 지원되는 Node와 Xcode·Android SDK/JDK의 정확한 조합을 고정하고 최소 앱의 양쪽 개발 빌드를 확인한다. 설치된 도구가 있다는 사실과 실제 빌드 성공을 구분한다.
2. 선정 브리지 또는 직접 네이티브 모듈의 Google/Kakao SDK·SPM·Gradle·URL scheme·debug 서명/키 해시를 대조한다. RN/Expo 패치·의존성을 잠그고 가상 기기의 브라우저 복귀·취소·서버 검증을 시험한다.
3. iOS 확장 target/App Group과 Android 수신 등록을 포함한 원본 인계·중단·계정 전환·재전송을 확인한다. 오래된 원본/새 SDK의 취급 차이를 확인하고 최소 OS와 최신 OS의 범위를 나눠 기록한다.
4. 카메라·카카오톡 앱 전환·발신 앱 공유·OS 백그라운드 등 기기 의존 동작은 가상 기기 결과만으로 완료 처리하지 않는다. 실제 확인 수단·허용 범위는 후속 검증에서 정한다.

최소 OS 후보를 고르더라도 스토어 공개·제출 일정·Apple 단독 계정의 Android 접근을 새로 채택하지 않는다. 정확한 구현 의존성과 도구 준비·기기 검증이 남아 있으며, 이 조사는 기술 선택 근거를 좁힌 결과다.
