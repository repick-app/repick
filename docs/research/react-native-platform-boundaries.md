# React Native 공통 개발과 공유 입력의 구현 경계

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [React Native 공통 개발과 공유 입력의 구현 경계를 확인한다](https://github.com/Nebulaesthetic/repick/issues/19)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

관련 결정: [화면 설계로 핵심 흐름과 상태를 검토한다](https://github.com/Nebulaesthetic/repick/issues/9), [iPhone·Android 캡처 공유 입력의 공식 지원 경로와 제약을 조사한다](https://github.com/Nebulaesthetic/repick/issues/18)

상태: React Native·Expo 공식 문서를 조사했다. 앱·공유 확장·수신 화면을 구현하거나 패키지 설치, 실제 빌드·배포·결제·API 호출·실기기 시험을 수행하지 않았다. 아래 구현 후보와 설계상 판단은 Expo, 특정 수신 라이브러리, SDK 버전, 최소 지원 OS, 양쪽 OS 동시 출시를 채택한 결정이 아니다.

## 질문과 결론

사용자가 React Native로 만들겠다는 의사를 밝힌 상황에서 Android·iOS 공통 개발이 가능한지, repick의 공유로 가져오기·앱 내 촬영 요구가 어떤 플랫폼별 구현과 검증을 남기는지 확인한다. 기술 선택의 근거와 확인할 경계를 졸업프로젝트 설계에 설명할 수 있도록, 문서상 제공 기능과 실제 검증 결과를 구분한다.

**React Native로 Android·iOS 공통 개발은 가능하다.** 공식 문서는 공통 기능을 한 번 작성하는 경로와 필요한 플랫폼별 분기를 설명한다. 공통 코드 재사용은 두 OS의 기능·생명주기·빌드·시험이 모두 같아진다는 뜻이 아니다. [React Native 시작 안내](https://reactnative.dev/docs/environment-setup), [플랫폼별 코드](https://reactnative.dev/docs/platform-specific-code)

**중요한 수신 제약:** 현재 Expo Sharing 문서는 Android·iOS 수신을 제공하지만 해당 기능을 experimental로 표시한다. 특히 iOS에서는 공유용 ViewController 안에서 처리하는 대신 앱 본체를 여는 방식이며, Expo 문서 자체가 Apple 공식 지원이 아니고 향후 iOS에서 중단될 수 있다고 경고한다. 따라서 이 기능만으로 기존의 짧은 미리보기·저장·원래 문맥 복귀 요구를 충족한다고 결론 낼 수 없다. [Expo Sharing — 다른 앱에서 받기](https://docs.expo.dev/versions/latest/sdk/sharing/#sharing-to-your-app-from-other-apps)

이 제약을 React Native·Expo 전체의 구현 불가능으로 확대하지 않는다. 요구에 맞는 확장 내부 처리와 보관·복귀 방식을 별도로 확인해야 한다는 조사 판단이다. 이 조사에서는 특정 대체 라이브러리의 적합성을 검증하지 않았다.

## 공통 코드와 플랫폼별 구현

React Native는 작은 차이에 `Platform` 모듈을 사용하고, 큰 차이는 `.ios.*`·`.android.*` 파일로 나누어 해당 플랫폼 파일을 불러오는 방식을 제공한다. 보관함 화면과 공통 처리 로직을 공유하면서 OS별 동작을 분리할 문서상 경로가 있다. 다만 실제 공유 가능 비율이나 개발 기간을 측정한 것은 아니다. [플랫폼별 코드](https://reactnative.dev/docs/platform-specific-code)

기본 라이브러리로 필요한 기능을 얻지 못하면 네이티브 모듈·컴포넌트를 연결할 수 있다. 공식 문서는 Swift·Objective-C·Kotlin·Java·C++ 코드와 JavaScript 연결을 설명한다. repick에서 어느 부분을 직접 작성해야 하는지는 선택한 라이브러리와 확인 실험 이후의 결정이다. [React Native Native Platform](https://reactnative.dev/docs/native-platform)

## React Native·Expo·Expo Go·개발 빌드의 구분

| 구분 | 공식 문서에서 확인한 역할 | repick에서의 해석 |
| --- | --- | --- |
| React Native | 공통 기능을 작성해 네이티브 앱을 만드는 기반. 신규 앱에서는 Expo 같은 프레임워크를 권장하지만 프레임워크 없는 개발도 지원한다. | React Native 채택과 Expo 사용 여부는 서로 다른 결정이다. |
| Expo | React Native 프레임워크와 SDK·개발 도구를 제공한다. 기존 React Native 앱에도 Expo SDK를 설치·구성할 수 있다. | Expo를 선택하면 사용자 네이티브 코드를 쓸 수 없다는 가정은 맞지 않는다. |
| Expo Go | 미리 포함된 네이티브 라이브러리·설정을 사용하는 실행 앱이다. 임의의 네이티브 코드·앱 설정을 추가할 수 없다. | 화면·일부 기능 확인과 앱 고유의 공유 확장·수신 등록 검증을 구분한다. |
| 개발 빌드 | 앱 고유의 네이티브 라이브러리·설정을 포함할 수 있는 자체 앱 빌드다. 네이티브 기능·설정 변경에는 다시 빌드하는 과정이 필요하다. | 공유 확장·수신·권한·생명주기를 앱의 실제 구성에서 검증할 후보 경로다. |
| EAS | Expo를 보완하는 선택 서비스이며 클라우드 빌드 등의 경로를 제공한다. Expo CLI와 로컬 네이티브 도구로 빌드하는 경로도 있다. | Expo 사용을 EAS 결제·클라우드 빌드 필수 채택과 같은 뜻으로 사용하지 않는다. |

근거: [React Native 시작 안내](https://reactnative.dev/docs/environment-setup), [Expo SDK](https://docs.expo.dev/versions/latest/), [Expo Go와 개발 빌드 FAQ](https://docs.expo.dev/develop/development-builds/faq/), [개발 빌드 안내](https://docs.expo.dev/develop/development-builds/introduction/)

Expo는 Swift·Kotlin 사용자 모듈과 config plugin을 지원한다. CNG(Continuous Native Generation)를 사용하는 경우 네이티브 프로젝트 설정을 config plugin에 반영하는 방식을 설명하며, 생성된 네이티브 디렉터리의 직접 수정은 이후 prebuild 과정에서 잃을 수 있다고 경고한다. 따라서 공통 개발 도구를 사용하면서도 OS별 구현의 소유 위치·재생성·유지 방법을 결정해야 한다. [Expo 사용자 네이티브 코드](https://docs.expo.dev/workflow/customizing/)

## 공유로 가져오기: 제공 기능과 요구의 차이

현재 Expo Sharing 문서는 보내기뿐 아니라 Android·iOS의 수신도 설명한다. Android에서는 단일·복수 공유용 intent와 MIME 유형, iOS에서는 공유 확장의 활성화 규칙을 설정할 수 있다. 설정 변경은 새 앱 바이너리 빌드가 필요한 구성이다. 문서의 예제 개수·파일 유형을 repick의 허용 개수·용량 결정으로 대신 사용하지 않는다. [Expo Sharing — 구성](https://docs.expo.dev/versions/latest/sdk/sharing/#configuration-in-app-config)

**수신 기능은 experimental이다.** 문서는 수신 시 앱을 앞으로 열고 incoming deep link를 처리하도록 설명한다. iOS에서 확장 자체의 ViewController로 처리하지 않고 main target을 여는 경고가 명시되어 있다. 이 경고는 Expo의 현재 구현에 대한 공식 설명이며 이번 조사에서 Apple 심사 정책 원문을 별도로 조사하거나 실제 승인 여부를 확인한 결과는 아니다. [Expo Sharing — 수신](https://docs.expo.dev/versions/latest/sdk/sharing/#sharing-to-your-app-from-other-apps)

| 기존 repick 요구 | 현재 문서와 대조한 판단 | 남은 질문 |
| --- | --- | --- |
| 다른 앱·캡처 공유에서 이미지를 받기 | Android·iOS 수신 후보는 문서화되어 있다. | 선정 OS·기기·발신 앱에서 공유 목록에 나타나 실제 파일을 받는가? |
| 짧은 미리보기에서 저장·취소하고 원래 문맥으로 돌아가기 | 문서의 기본 흐름은 앱 본체를 앞으로 열어 처리한다. 기존 경험과 같은 것으로 취급할 수 없다. | 확장·수신 화면 안에서 미리보기와 보관을 끝내고 올바르게 복귀할 수 있는가? |
| 앱 본체 자동 실행을 필수 전제로 하지 않기 | 특히 iOS의 현재 Expo 수신 방식은 본체 실행에 의존한다. | 본체를 열지 않는 경로의 구현·지원 범위는 무엇인가? |
| 저장 우선, 분석은 이후에 진행하기 | 수신·화면 표시 API가 원본의 영구 보관·분석 완료를 보증하지 않는다. | 종료 전에 원본이 보관됐음을 무엇으로 확인하고 이후 처리로 연결할 것인가? |

위의 요구 대조는 **설계상 판단**이다. Android의 본체 실행 설명에 iOS 전용 Apple 지원 경고를 그대로 적용하지 않으며, 두 OS의 수신 화면·복귀·파일 권한을 각각 확인한다. API 존재만으로 중복 전달·강제 종료·네트워크 단절에서 자료가 안전하다고 주장하지 않는다.

Expo의 iOS App Extensions 문서는 config plugin으로 Xcode 확장 target을 추가하는 경로를 설명한다. 다만 CNG 프로젝트의 확장 구성 지원을 experimental로 표시하며, 기존 네이티브 프로젝트의 확장 감지·자격증명 처리도 별도 설명한다. 이는 빌드 구성 경로의 근거이며 확장 내부 저장·취소·복귀의 동작 검증이나 특정 라이브러리 추천은 아니다. [Expo iOS App Extensions](https://docs.expo.dev/build-reference/app-extensions/)

## 카메라 입력과 사진 보관

`expo-camera`는 Android·iOS 실기기에서 카메라 미리보기·사진 촬영과 권한 요청을 제공한다. 따라서 앱 내 촬영을 공통 React 컴포넌트로 구성할 후보가 있다. 에뮬레이터·시뮬레이터의 화면 확인을 실기기 카메라 시험으로 대신하지 않는다. [Expo Camera](https://docs.expo.dev/versions/latest/sdk/camera/)

사진은 앱 캐시에 기록되며 네이티브의 촬영 URI는 임시값이다. 문서는 영구 보관이 필요하면 파일을 복사하라고 설명한다. **설계상 판단:** 촬영 성공, 앱이 관리하는 원본 보관 완료, 서버 업로드, 분석 완료, 기기 사진첩 저장은 각각 구분해야 한다. 이 조사로 사진첩 자동 저장이나 완전한 오프라인 보관을 채택한 것은 아니다. [Expo Camera — takePictureAsync](https://docs.expo.dev/versions/latest/sdk/camera/#takepictureasyncoptions)

## 빌드·버전과 개발 여건

로컬 빌드는 Android용 네이티브 도구와 iOS용 Xcode를 사용하며, Expo CLI는 플랫폼별 네이티브 프로젝트 생성·빌드·설치 경로를 제공한다. 클라우드 빌드는 별도 경로다. 앱에 실제 포함되는 네이티브 코드·설정이 바뀌면 개발 빌드를 다시 만드는 과정이 필요하다. [개발 빌드 안내](https://docs.expo.dev/develop/development-builds/introduction/), [React Native 개발 환경](https://reactnative.dev/docs/set-up-your-environment)

Expo SDK와 React Native에는 지원 조합이 있고 Node·Xcode·Android SDK·최소 기기 OS 조건도 버전에 따라 달라진다. 설치된 도구가 있다는 사실만으로 선정할 조합을 곧바로 빌드할 수 있다고 가정하지 않는다. 조회일의 latest 문서 숫자를 그대로 제품 채택 버전이나 최소 지원 OS로 고정하지 않고, 실제 버전을 고를 때 해당 공식 표·패키지 호환성을 다시 확인한다. [Expo SDK 버전과 React Native 대응](https://docs.expo.dev/versions/latest/#each-expo-sdk-version-depends-on-a-react-native-version), [OS 지원 범위](https://docs.expo.dev/versions/latest/#support-for-android-and-ios-versions)

## 후속 확인 실험

아래는 기술 선택을 위해 구체화된 확인 질문이며 아직 실행하지 않았다. 전체 제품 구현이나 본 실험을 시작하는 지시가 아니다. 기존 평가 표본·비교 조건·비용 상한을 이 조사만으로 바꾸지 않는다.

| 확인 대상 | 관찰할 사실 |
| --- | --- |
| iOS 수신 방식 | 앱 본체를 열지 않는 미리보기·저장·취소 경로의 가능성, 확장 종료와 원래 앱 복귀, 허용된 확장 생명주기 안에서의 보관. |
| Android 수신 방식 | 단일·복수 이미지와 실제 부가 텍스트·URL 수신, 앱 미실행 상태, 수신 화면과 원래 앱 복귀, 임시 파일 접근이 끝나기 전 보관. |
| 공유 목록·발신 입력 | 선정 기기의 캡처 화면과 사진 앱 공유에서의 노출, 편집된 이미지 수신, 지원하지 않는 형식·개수·크기의 거절. |
| 보관·실패 복구 | 미로그인·취소·종료·네트워크 끊김·재시도·중복 전달, 원본 보관 전 성공 표시 방지, 보관 후 분석 실패에도 원본 유지. |
| 카메라 | 권한 허용·거부·철회, 촬영 성공·실패·취소, 임시 사진의 영구 보관과 재접근, 선택한 위치·메타데이터 범위. |
| 공통 개발·빌드 | 선정 RN·Expo·라이브러리 조합의 양쪽 빌드·설치, 플랫폼별 코드와 생성 설정 유지, 실제 기기에서의 입력·열람. |

수신·촬영 후보의 문서상 존재와 repick의 기능 완료·실제 성능을 구분해 기록한다. React Native 공통 개발 가능성만으로 양쪽 OS 동시 출시, 특정 SDK·라이브러리·수신 방식, 자동 복귀·영구 보관의 성공률을 확정하지 않는다.
