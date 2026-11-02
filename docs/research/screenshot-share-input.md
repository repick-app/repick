# iPhone·Android 캡처 공유 입력의 공식 지원 경로와 제약

확인일: 2026-10-29 (Asia/Seoul)

조사 티켓: [iPhone·Android 캡처 공유 입력의 공식 지원 경로와 제약을 조사한다](https://github.com/Nebulaesthetic/repick/issues/18)

후속 결정: [화면 설계로 핵심 흐름과 상태를 검토한다](https://github.com/Nebulaesthetic/repick/issues/9), [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

상태: 공식 사용자·개발자 문서와 구현 상태의 원본 자료를 조사했다. repick 앱·공유 확장을 구현하거나 실제 iPhone·Android에서 동작을 시험하지 않았다. 아래 구현 후보·설계 제안은 플랫폼·기술스택의 채택이나 사용자 화면 검토의 완료를 뜻하지 않는다. 자료 보존 브랜치·커밋은 조사 해결 댓글에서 연결한다.

## 질문과 결론

사용자는 앱 안의 통합 저장 진입에 더해, **iPhone에서 캡처한 직후 미리보기·편집 화면의 공유 버튼으로 repick에 넣는 것이 가능하면 지원**하라고 요청했다. Android에서 캡처 후 어떻게 저장·공유하는지도 질문했다.

공식 경로는 양쪽에 있다. iPhone에는 캡처 화면의 공유와 앱의 Share Extension, Android에는 캡처 미리보기·도구막대의 공유와 앱의 공유 수신 기능이 있다. **repick이 그 이미지 입력을 받을 수 있도록 구현·설치된 경우의 가능성**이며, 현재 repick이 공유 목록에 표시되거나 저장에 성공한 결과가 아니다. iPhone에서 사진 앱을 먼저 열어 이미지를 다시 고르는 단계 없이 캡처 화면의 공유를 이용할 근거가 있다. [Apple 캡처 안내 — iOS 26](https://support.apple.com/guide/iphone/iphc872c0115/26/ios/26), [Apple 공유 확장 안내](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html), [Android 공유 수신](https://developer.android.com/develop/ui/compose/sharing/receive)

## 사용자가 거치는 경로와 저장 시점

| 환경 | 문서상 캡처 직후 동작 | repick으로 넣는 경로의 후보 |
| --- | --- | --- |
| iPhone의 전체 화면 미리보기 | Apple의 현재 iOS 27 가이드는 전체 화면 캡처를 사진 보관함에 저장하려면 위로 쓸어올리거나 완료 버튼에서 옵션을 선택한다고 설명한다. 캡처 설정 문서는 전체 화면 미리보기가 기본이며 이를 끄면 일시적인 좌하단 썸네일로 바꿀 수 있다고 설명한다. | 캡처 → 필요하면 자르기·마크업 → 공유 → repick 공유 확장 → 저장 흐름. |
| iPhone의 썸네일 방식·이전 버전 | 현재 가이드는 썸네일 캡처는 자동 저장된다고 명시한다. iOS 18 가이드도 좌하단 썸네일과 사진 보관함 자동 저장을 설명한다. | 썸네일을 열어 공유하거나, 나중에 사진 앱에서 공유·가져오기. |
| Google Pixel | 전원+볼륨 아래로 캡처하면 화면을 저장하고 좌하단에 미리보기를 표시한다. 방금 찍은 미리보기를 눌러 열거나 Photos의 Screenshots에서 열어 Share를 누를 수 있다. | 캡처 → 미리보기 → 공유 → repick. 미리보기를 놓쳤다면 Photos → Screenshots → 공유. |
| Samsung Galaxy | 일반 버튼 캡처는 Gallery에 자동 저장된다. 캡처 직후 하단 도구막대에서 편집·공유할 수 있다. 도구막대 표시는 설정으로 제어할 수 있다. | 캡처 → 하단 공유 → repick. 도구막대가 보이지 않으면 Gallery → Screenshots → 공유. |
| 다른 Android 기기 | Google의 공통 안내는 미리보기가 일부 기기에서는 화면 위의 캡처 아이콘으로 나타날 수 있고, 동작이 다르면 제조사 안내를 확인하라고 설명한다. | 제조사별 캡처 공유 또는 사진 앱 공유를 확인한다. 모든 Android의 버튼 위치·단계를 동일하게 가정하지 않는다. |

iPhone의 두 행은 [Apple 현재 캡처 안내 — iOS 27](https://support.apple.com/guide/iphone/iphc872c0115/27/ios/27), [현재 캡처 설정](https://support.apple.com/guide/iphone/iph2d2500abc/27/ios/27), [iOS 18 캡처 안내](https://support.apple.com/guide/iphone/iphc872c0115/18.0/ios/18.0)를 따른다. **“iPhone은 캡처하면 앨범에 자동 저장되지 않는다”를 모든 버전·설정에 공통인 설명으로 쓰지 않는다.** iOS 26 문서에는 공유 버튼을 눌러 공유 옵션을 고르는 단계가 명시되어 있으며, 같은 문서의 기본 사진 보관함 저장 설명도 있다. 버전·미리보기 설정별 동작을 구분해 후속 기기 시험에서 확인한다. [Apple iOS 26 캡처·공유·저장](https://support.apple.com/guide/iphone/iphc872c0115/26/ios/26)

Pixel 행의 근거는 [Pixel 캡처 안내](https://support.google.com/pixelphone/answer/2811098?hl=en-GB)다. 안내의 일부 단계는 Android 11 이상, 스크롤 캡처는 Android 12 이상이라는 조건이 있으므로 이 번호를 repick의 최소 지원 버전으로 대신 사용하지 않는다. 다른 Android 기기의 차이는 [Android 공통 안내](https://support.google.com/android/answer/9075928?hl=en)를 따른다.

Galaxy의 자동 저장·Gallery 공유는 [Samsung 공식 캡처 안내](https://www.samsung.com/ca/support/mobile-devices/take-a-screenshot-with-your-samsung-galaxy/)를 따른다. 2026-06-09 갱신한 [Samsung 현재 캡처·도구막대 안내](https://www.samsung.com/ae/support/mobile-devices/record-and-capture-your-galaxy-phone-screen/)는 캡처 후 하단 도구막대의 편집·공유, 설정의 `Screenshots and screen recorder`에서 도구막대·형식을 조정하는 경로를 설명한다. 모델·소프트웨어 버전에 따라 화면과 메뉴가 달라질 수 있다고 명시하므로 선정 기기에서 다시 확인한다.

## repick이 공유 대상으로 표시되기 위한 구현 조건

### iPhone: 이미지 수신이 가능한 Share Extension

- Apple은 공유 버튼의 시스템 공유 영역에서 앱의 Share Extension을 선택하고, 확장이 받은 텍스트·링크·이미지 등의 첨부를 처리하는 방식을 설명한다. Share Extension target을 포함하는 앱 배포와 실제 이미지 수신 처리가 필요하다. 이미지 지원 개수는 `NSExtensionActivationSupportsImageWithMaxCount` 같은 활성화 규칙으로 선언한다. 앱 아이콘이나 웹사이트만 만든 것으로 공유 목록에 등록되는 것은 아니다. [Apple 공유 확장](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/Share.html), [현재 이미지 지원 활성화 키](https://developer.apple.com/documentation/bundleresources/information-property-list/nsextension/nsextensionattributes/nsextensionactivationrule/nsextensionactivationsupportsimagewithmaxcount)
- 확장과 앱 본체가 데이터를 나눠 쓰려면 App Groups 같은 공유 보관 구성이 공식 후보가 된다. 저장 위치와 동시 접근·완료 기록의 구체 방식은 기술 선택에서 정한다. [Apple 현재 App Groups 설정](https://developer.apple.com/documentation/xcode/configuring-app-groups)
- 확장은 앱 본체와 다른 실행 단위다. Apple의 **Documentation Archive**는 확장이 요청을 마치거나 백그라운드 전송을 시작하면 종료될 수 있으며, 일반적인 장기 실행을 허용하지 않는다고 설명한다. 이 오래된 가이드를 현재 모든 SDK 동작의 실측 보장으로 쓰지 않는다. **설계상 해석:** 확장 화면이 살아 있는 동안 AI 정리 전체를 마쳐야 저장되는 흐름을 피하고, 보관·전송과 나중 분석을 분리할 후보를 검증해야 한다. [확장의 생명주기·제약 — Archive](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionOverview.html), [백그라운드 전송·공유 보관 — Archive](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionScenarios.html)
- **앱 본체 자동 실행을 필수 전제로 삼지 않는다.** 위 아카이브는 공유 확장이 호스트 문맥에서 실행되고 사용자가 이전 문맥으로 돌아가는 생명주기를 설명한다. 공유 확장 표시와 앱 본체 열기는 다른 동작이다. 본체로 이동시키는 구체 방식의 최신 SDK 허용 범위·배포 적합성은 별도로 확인해야 하며, 우회 구현을 공식 지원처럼 채택하지 않는다. [확장과 앱 본체의 관계 — Archive](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionOverview.html)

### Android: 이미지 공유 요청 수신

- 수신 Activity에 `ACTION_SEND`·`CATEGORY_DEFAULT`·실제 지원 MIME 유형(`image/*` 등)의 intent filter를 선언하고 이미지 URI를 `EXTRA_STREAM`에서 읽는 공식 경로가 있다. 복수 이미지는 별도 `ACTION_SEND_MULTIPLE` 처리다. 실제로 지원하지 않는 유형까지 등록하지 않고, 들어온 MIME·첨부·크기 등을 검증하며 무거운 파일 처리는 비동기로 실행한다. [Android 공유 수신](https://developer.android.com/develop/ui/compose/sharing/receive)
- 공유된 파일의 접근 권한은 일시적일 수 있다. 발신 쪽의 `FLAG_GRANT_READ_URI_PERMISSION`과 수신 쪽의 파일 접근·복사를 확인해야 한다. 임시 URI 문자열만 보관하고 나중에도 항상 원본을 열 수 있다고 가정하지 않는다. 보관용 읽기·복사와 저장 성공의 경계를 확인한다. [Android 파일 공유와 임시 URI 권한](https://developer.android.com/training/secure-file-sharing/share-file), [수신 파일 접근](https://developer.android.com/training/secure-file-sharing/request-file)

### 웹·PWA만으로 같은 경험을 만들 수 있는가

- 웹에서 다른 앱으로 **보내는** Web Share API와 OS에서 웹으로 **받는** Web Share Target API는 별개다. Google은 수신 지원 범위를 Android WebAPK·ChromeOS로 설명한다. [web.dev OS integration — Web Share Target](https://web.dev/learn/pwa/os-integration#web_share_target)
- Android의 설치형 PWA는 manifest의 `share_target`을 선언해 수신 대상으로 등록하는 후보가 된다. 파일 수신에는 `POST`, `multipart/form-data`, `params.files`와 지원 파일 유형 설정이 필요하다. 일반 웹페이지 방문만으로 수신 대상이 되는 것은 아니며 설치가 선행한다. [Chrome Web Share Target 공식 안내](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target)
- 조회일에 WebKit의 Web Share Target 구현 요청은 `NEW` 상태이고 MDN 원본 호환성 데이터도 Safari를 미지원으로 표시한다. 따라서 **iPhone의 캡처 공유 → repick 요구를 Safari PWA만으로 충족한다고 계획할 수 없다**는 조사 판단이다. iOS 공유 확장을 포함하는 앱 구성을 플랫폼 선택의 후보로 검토한다. 이것이 특정 크로스플랫폼 프레임워크나 전체 네이티브 구현을 선택한 결정은 아니다. [WebKit 구현 요청](https://bugs.webkit.org/show_bug.cgi?id=194593), [MDN 원본 호환성 데이터](https://raw.githubusercontent.com/mdn/browser-compat-data/main/manifests/webapp/share_target.json)

## 캡처 이미지와 원래 게시물의 출처 정보

**이미지만 받았다는 사실로 원래 앱 이름·게시물 URL을 자동 확보했다고 표시하지 않는다.** 다만 URL이 절대 함께 오지 않는다고 단정해서도 안 된다.

Android의 현재 공식 수신 문서는 **Screenshot URL sharing** 절에서 캡처 이미지에 associated URL을 함께 공유할 수 있다고 설명하며, 수신 앱에서 `EXTRA_TEXT`도 확인하라고 권장한다. 따라서 공유 요청에 실제로 포함된 이미지와 부가 텍스트·URL을 각각 처리하고, 모든 발신 앱·기기에서 원문 게시물 URL이 제공된다고 보장하지 않는다. [Android Screenshot URL sharing](https://developer.android.com/develop/ui/compose/sharing/receive)

웹 수신도 이미지 파일과 `title`·`text`·`url`이 별도 값이다. Chrome은 발신 앱이 예상한 값·필드로 전달한다고 보장하지 않으며 Android URL이 텍스트 필드에 올 수 있다고 설명한다. **설계상 해석:** 함께 온 URL은 수신 근거로 보관하되, 이미지에 담긴 대상의 실제 원문이라는 판단과 구분한다. 없으면 출처 미확보 상태로 저장하고 사용자의 선택적 보완을 허용한다. [Chrome 수신값 검증](https://developer.chrome.com/docs/capabilities/web-apis/web-share-target#verifying_shared_content)

## 화면·기술 결정으로 넘길 제안

아래는 조사에서 나온 **설계 제안**이며 사용자와 화면·플랫폼 결정에서 채택할 내용이다.

1. **입력 경로 추가:** 앱 안의 저장 버튼과 별도로 ‘다른 앱/캡처 화면의 공유 → repick’을 이미지 입력의 진입점으로 표현한다. 공유 화면의 작은 미리보기·선택 자료를 확인하고 저장하는 방식과, 선택 직후 저장하는 방식은 화면 결정에서 검토한다.
2. **저장 우선:** 원본 보관·전송 완료를 확인한 뒤 저장 성공을 알린다. 공유 확장의 요청 종료, 서버 업로드 접수, 분석 완료, 앱 본체 열기를 한 성공 상태로 섞지 않는다. 실제 오프라인 보관 범위는 아직 정하지 않는다.
3. **공유 후 문맥:** 앱 안에서 저장한 뒤 보관함에 돌아가는 합의를 모든 외부 공유 수신에도 강제 적용하지 않는다. 외부 공유에서는 저장 후 원래 보던 앱·캡처 문맥으로 돌아갈 수 있는 경로를 검토하고, 결과는 나중에 repick에서 확인할 수 있게 한다.
4. **실패·취소:** 첨부 읽기/복사 실패, 지원하지 않는 형식, 사용자의 공유 취소, 저장 실패, 확장 종료·중복 전달을 구분한다. 보관하지 못했는데 성공이라고 알리지 않고, 사진 앱에 남은 이미지는 기존 사진 가져오기로 다시 넣을 수 있게 한다. 캡처의 사진 앱 저장·삭제 여부를 repick이 임의로 결정하거나 보장하지 않는다.
5. **최소 입력·메타데이터:** OS가 실제로 제공한 입력만 보관한다. 이미지와 함께 오지 않은 URL·촬영 위치·발신 앱 정보를 만들어내지 않는다. 수신한 부가 텍스트·URL은 근거와 함께 구분한다.

## 후속 확인 실험

아직 수행하지 않았다. 선정한 플랫폼·OS·기기에서 다음을 확인한다.

| 확인 범위 | 관찰할 사실 |
| --- | --- |
| iPhone 전체 화면·썸네일 방식 | 자르기·마크업한 이미지가 어떻게 전달되는지, 사진 앱 저장 여부와 repick 보관의 독립성, 공유 목록 노출과 미노출 대체 경로. |
| Pixel·Galaxy와 선정 Android 버전 | 미리보기/도구막대 공유와 Photos/Gallery 공유, 이미지 및 부가 URL 수신, 도구막대 설정 차이. |
| 수신·보관 | 앱 본체 미실행, 최초 실행·로그인 상태, 파일 권한 만료 전 읽기·복사, 이미지 유형·크기·복수 첨부, 실패·재시도·중복. |
| 공유 완료·종료 | 저장 성공 전에 닫기·취소·강제 종료, 보관 성공 후 본체 미실행 상태, 네트워크 연결/끊김과 확장 종료. |
| 후속 처리 | 공유 화면이 종료된 뒤 자료를 다시 찾을 수 있는지, 분석 실패에도 원본이 남는지, 저장 완료와 분석 완료를 구분하는지. |
| 웹 후보 | 설치된 Android PWA의 실제 목록 노출·파일 수신과 배포 조건. iOS Safari의 보내기 기능을 수신 지원으로 혼동하지 않는지. |

문서상 지원 경로와 실제 repick의 완료·실패를 분리해 기록한다. 이 조사만으로 최소 OS 버전·공유 파일 수·용량·허용 형식·백그라운드 실행 시간·동작 성공률을 확정하지 않는다.
