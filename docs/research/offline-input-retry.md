# React Native 오프라인 원본 보관과 재전송의 구현 경계

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [React Native 오프라인 원본 보관과 재전송의 구현 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/21)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

선행 조사: [React Native 공통 개발과 공유 입력의 구현 경계를 확인한다](https://github.com/Nebulaesthetic/repick/issues/19)

상태: 공식 문서 조사다. 제품 코드·공유 확장·큐·전송 처리를 구현하거나 패키지 설치, 실제 빌드·실기기 시험·가입·결제·API 호출을 수행하지 않았다. 아래 후보는 특정 패키지·최소 OS·보존 기간·파일 제한·암호화·로그아웃 삭제 정책을 채택한 결정이 아니다.

## 질문과 결론

사용자가 선택한 방향은 촬영·공유로 가져온 원본을 기기에 보관하고 연결 후 서버로 전송하며, 분석·검색은 서버에서 수행하는 것이다. 이를 지원할 영속 저장·OS 수신·재전송의 공식 경로와 검증할 실패 경계를 조사했다. 전체 보관함·검색·분석을 오프라인으로 제공하는 요구로 확대하지 않는다.

**문서상 구현 경로는 있다.** 앱 관리 파일과 재시작 후 유지되는 SQLite에 원본 위치·전송 대기를 기록할 수 있다. iOS는 App Group에 앱 본체와 공유 확장이 접근하는 파일·DB를 둘 수 있고, Android는 수신 URI의 접근이 유효할 때 앱 파일로 보관한 뒤 지속 작업을 예약할 수 있다. [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/), [Expo SQLite](https://docs.expo.dev/versions/latest/sdk/sqlite/), [Apple App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups), [Android 공유 파일 권한](https://developer.android.com/training/secure-file-sharing/share-file)

**연결 복구 즉시 자동 전송은 보장할 수 없다.** 백그라운드 작업은 네트워크·전력·OS 예약·사용자 종료에 제약받는다. 원본·대기 기록의 보관과 실제 전송 시점은 별개다. OS가 허용한 실행 기회와 앱 재실행·재개에서 대기를 재확인하는 경로를 함께 검증해야 한다. [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/), [Apple 작업 시작 시점](https://developer.apple.com/documentation/backgroundtasks/bgtaskrequest/earliestbegindate), [Android 지속 작업](https://developer.android.com/develop/background-work/background-tasks/persistent)

## 앱 관리 파일과 전송 대기 기록

Expo FileSystem은 파일 복사·이동과 `Paths.document`·`Paths.cache`를 제공한다. 문서는 cache를 저장 공간 부족 시 시스템이 지울 수 있는 위치로, document를 시스템의 캐시 삭제로부터 보호되는 보관 위치로 설명한다. **설계상 판단:** 재전송을 기다리는 원본의 유일한 사본을 캐시에 두거나 임시 URI 문자열만 기록해서는 보관 완료를 설명할 수 없다. 앱 관리 보관과 기기 사진첩의 별도 사본은 다른 범위다. [Expo FileSystem](https://docs.expo.dev/versions/latest/sdk/filesystem/#paths)

Expo SQLite는 앱 재시작 후 DB가 유지된다고 설명하며 트랜잭션 API를 제공한다. iOS App Group의 공유 컨테이너를 DB 경로로 사용하는 공식 예제도 있다. 비동기 트랜잭션의 범위·동시 실행에 관한 주의가 있으므로 여러 프로세스·작업이 같은 상태를 갱신하는 방식을 실제로 확인해야 한다. [Expo SQLite — 영속성·트랜잭션](https://docs.expo.dev/versions/latest/sdk/sqlite/), [앱·확장 간 DB 공유](https://docs.expo.dev/versions/latest/sdk/sqlite/#sharing-a-database-between-appsextensions-ios)

이 영속성은 모든 원본 손실을 막는 보장이 아니다. Android의 앱 전용 파일은 앱 삭제 시 제거된다고 문서화되어 있다. 사용자 삭제·앱 데이터 초기화·기기 손실 등에 대비한 정책이나 업로드 후 원본 삭제 시점을 이번 조사로 정하지 않는다. [Android 앱 전용 저장소](https://developer.android.com/training/data-storage/app-specific)

**설계 추천이며 아직 미채택:** 원본과 큐를 서로 다른 자원으로 다루고, 임시 보관·파일 확인·대기 기록 완료 사이의 중간 실패를 복구할 수 있게 한다. DB 트랜잭션만으로 별도 파일 복사까지 하나의 원자적 작업이 되었다고 가정하지 않는다. 파일만 남은 경우와 기록만 남은 경우를 구분해 재개·실패 표시·사용자 재입력을 판단할 근거가 필요하다. 구체 쓰기 순서·파일명·트랜잭션·동시 접근 방법은 구현 후보를 정한 뒤 확인한다.

## iOS: 공유 확장과 App Group 인계

Apple의 현재 App Groups 문서는 앱과 확장이 공유 컨테이너에 접근할 경로와 entitlement 구성을 설명한다. 앱 본체의 일반 컨테이너와 확장 컨테이너가 자동으로 공유되는 것은 아니다. 공유 컨테이너 URL을 얻어 파일을 읽고 쓸 수 있다. [Apple App Groups](https://developer.apple.com/documentation/xcode/configuring-app-groups)

Apple의 **Documentation Archive**는 공유 컨테이너에서 데이터 손상을 막기 위한 접근 조정을 요구하며 SQLite 등을 예로 든다. 확장 완료 요청 뒤에는 시스템이 언제든 확장을 종료할 수 있다고 설명한다. 따라서 확장 안에서 원본과 인계 기록을 보관한 뒤 완료하는 후보가 있으나, 구체 SDK·기기의 동작 보장은 실험으로 남는다. 오래된 아카이브의 예제를 최신 구현의 실측 결과로 취급하지 않는다. [App Extension 공통 시나리오 — Archive](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionScenarios.html)

입력 파일의 수명도 구분한다. `NSItemProvider.loadFileRepresentation(forTypeIdentifier:completionHandler:)` 문서는 반환한 임시 파일이 completion handler 반환 뒤 삭제된다고 설명한다. **설계상 판단:** 이 API를 사용하는 후보라면 유효 기간 안에 관리하는 보관 위치로 복사를 완료해야 한다. 모든 item provider API의 수명이 동일하다는 뜻은 아니며 선정 경로별로 확인한다. [Apple 임시 파일 표현](https://developer.apple.com/documentation/foundation/nsitemprovider/loadfilerepresentation(fortypeidentifier:completionhandler:))

**본체 미실행 인계의 후보:** 공유 확장이 유효한 입력을 읽어 App Group에 원본·대기 기록을 쓰고 종료한 뒤, 앱 본체 또는 허용된 전송 실행 경로가 이를 다시 읽는다. 이것은 공식 저장·인계 기능을 조합한 **설계 제안**이며 repick에서 확인한 결과가 아니다. 확장·본체가 동시에 같은 대기를 집어 들거나 원본 복사 도중 종료되는 경우를 검증해야 한다.

기존의 짧은 미리보기·저장·취소·원래 문맥 복귀 요구는 유지한다. 현재 `expo-sharing` 수신은 experimental이며 iOS에서 공유 ViewController 대신 본체를 여는 방식에 대한 경고가 있다. 따라서 이 기능의 채택만으로 본체를 열지 않는 인계와 기존 UX가 충족된다고 볼 수 없다. RN/Expo 전체가 불가능하다는 판단은 아니며 수신 구현은 별도 선택·검증 대상이다. [Expo Sharing — 수신](https://docs.expo.dev/versions/latest/sdk/sharing/#sharing-to-your-app-from-other-apps)

## iOS: 전송과 백그라운드 예약을 구분한다

### 파일 전송용 background URLSession

Apple은 background URLSession이 별도 프로세스로 HTTP(S) 전송을 수행하며 시스템에 의한 앱 중지·종료 후에도 진행 가능한 경로를 설명한다. 재실행 시 같은 session identifier로 연결하는 경로가 있다. 반면 **사용자가 멀티태스킹 화면에서 앱을 강제 종료하면 해당 세션의 백그라운드 전송이 취소되고 자동 재실행되지 않으며 사용자가 앱을 다시 열어야 한다.** 이를 일반적인 시스템 종료와 구분한다. [Apple background URLSession](https://developer.apple.com/documentation/foundation/urlsessionconfiguration/background(withidentifier:))

백그라운드 업로드는 파일에서 만든 task가 지원되며, 메모리 data·stream 업로드는 앱 종료 후 실패할 수 있다고 명시한다. 전송 시작 시점도 시스템의 재량·예약에 영향을 받는다. 일반 JavaScript fetch 호출이 이 네이티브 전송 경로와 같다고 가정하지 않는다. [Apple 백그라운드 전송 제한](https://developer.apple.com/documentation/foundation/downloading-files-in-the-background)

확장이 background URLSession을 시작할 경우 공유 컨테이너와 `sharedContainerIdentifier`가 필요하다. Apple 아카이브는 확장·본체의 세션 식별자를 분리하고 인계 이벤트를 처리하는 구성을 설명한다. **설계상 판단:** 단순 대기 보관과 이미 OS에 등록된 전송의 식별·결과 복구는 따로 기록·검증할 대상이다. 확장 종료가 곧 업로드 완료를 뜻하지 않는다. [Apple 공유 컨테이너 요구](https://developer.apple.com/documentation/foundation/nsurlerrorbackgroundsessionrequiressharedcontainer-swift.var), [확장 백그라운드 전송 — Archive](https://developer.apple.com/library/archive/documentation/General/Conceptual/ExtensibilityPG/ExtensionScenarios.html)

### BGTaskScheduler와 Expo BackgroundTask

`BGProcessingTaskRequest`는 네트워크 연결이 필요한 작업임을 표시할 수 있지만, `earliestBeginDate`는 가장 빠른 시작 경계이며 해당 시각 실행을 보장하지 않는다. 작업을 실행할 시점은 시스템이 결정한다. 이를 네트워크 연결 이벤트마다 즉시 앱을 깨우는 계약으로 사용하지 않는다. [Apple 처리 작업 요청](https://developer.apple.com/documentation/backgroundtasks/bgprocessingtaskrequest), [시작 시각의 경계](https://developer.apple.com/documentation/backgroundtasks/bgtaskrequest/earliestbegindate)

Expo BackgroundTask는 Android WorkManager·iOS BGTaskScheduler를 이용하는 지연 가능한 작업 API다. 전력·네트워크와 OS 판단에 따라 실행하며 최소 간격을 정확한 실행 시각으로 보장하지 않는다. 문서는 사용자 종료와 시스템 종료를 구분하고 Android 제조사별 차이도 언급한다. iOS 백그라운드 작업은 실기기 확인이 필요하며 디버그 강제 실행은 자연 예약 시점을 입증하지 않는다. 이는 공유 확장 안의 임의 장기 실행 권한도 아니다. [Expo BackgroundTask](https://docs.expo.dev/versions/latest/sdk/background-task/)

**설계 추천이며 아직 미채택:** 화면에서 처리 가능한 동안 대기를 재확인하고, 선택한 OS 백그라운드 경로가 허용한 때에도 재시도하되, 앱 재실행·재개 시 누락을 회수하는 경로를 기본 복구 수단으로 검토한다. 백그라운드 API 하나로 항상 즉시·영구 실행하는 전송 데몬을 만든다고 설명하지 않는다.

## Android: 공유 URI 보관과 WorkManager

Android는 `ACTION_SEND`·`ACTION_SEND_MULTIPLE`로 이미지 등의 데이터를 받는 경로를 문서화한다. 파일 URI를 얻었다는 사실과 앱이 장기 보관할 사본을 확보했다는 사실은 다르다. 공유 권한은 일시적일 수 있고 수신 앱 task stack이 끝나면 만료되는 경로가 있다. **설계 추천:** 실제 권한이 유효할 때 원본을 앱 관리 파일로 복사하고 읽기 성공·대기 기록 완료를 확인하는 후보를 검토한다. 모든 발신 앱의 URI에 영구 권한을 얻을 수 있다고 가정하지 않는다. [Android 공유 수신](https://developer.android.com/develop/ui/compose/sharing/receive), [공유 파일 권한의 수명](https://developer.android.com/training/secure-file-sharing/share-file)

WorkManager는 지속 작업을 내부 DB에 기록하고 앱 종료·기기 재부팅에 걸친 재예약을 지원한다. 네트워크 같은 실행 조건과 재시도·backoff를 설정할 수 있다. 실행 중 조건이 충족되지 않으면 worker가 중지될 수 있다. 이는 연결 복구 시각에 즉시 실행하거나 무제한 재시도한다는 계약이 아니다. [Android 지속 작업](https://developer.android.com/develop/background-work/background-tasks/persistent), [작업 조건·재시도](https://developer.android.com/develop/background-work/background-tasks/persistent/getting-started/define-work)

WorkManager의 unique work는 같은 이름의 작업을 중복 예약하는 문제를 다룬다. 그러나 서버가 요청을 처리한 직후 응답을 받지 못한 상황까지 자동으로 한 번만 저장되게 한다는 뜻은 아니다. **설계상 판단:** 로컬 중복 예약 방지와 서버 요청의 중복 적용 방지는 구분해야 한다. 저장 시도 식별·서버 확인 결과·이미 진행 중인 전송을 대조할 방식은 서버 경계와 함께 정한다. [Android unique work](https://developer.android.com/develop/background-work/background-tasks/persistent/how-to/manage-work)

## 구현 후보를 선택할 때 확인할 경계

React Native 공통 코드와 Expo 개발 빌드는 필요한 사용자 네이티브 코드·구성을 포함할 수 있다. 파일·SQLite API를 쓴다는 사실만으로 iOS 수신 확장이나 Android native worker에 같은 JavaScript 런타임이 항상 살아 있다고 가정하지 않는다. 확장·앱·작업 실행기 사이의 실제 읽기·쓰기 경로와 네이티브 전송 결과의 인계가 필요하다. [Expo 네이티브 코드 추가](https://docs.expo.dev/workflow/customizing/), [Expo 개발 빌드](https://docs.expo.dev/develop/development-builds/introduction/)

특정 패키지 채택 전 최소 확인 질문은 다음과 같다. 이는 실기기 시험 계획의 후보이며 아직 수행한 결과가 아니다.

| 실패·전환 지점 | 확인할 사실 |
| --- | --- |
| 임시 입력 읽기·복사 중 종료 | 원본이 실제 보관되었는지, 불완전 파일을 성공으로 표시하지 않는지, 재입력 필요를 판별할 수 있는지. |
| 파일 완료 뒤 DB 실패 / DB 기록 뒤 파일 실패 | 파일·기록의 불일치를 다음 실행에서 발견·회수할 수 있는지. 파일 없는 대기를 무한 전송하지 않는지. |
| iOS 확장 완료·취소·강제 종료 | 본체 미실행 상태에서 보관·대기가 유지되는지, 저장 전 취소와 저장 뒤 분석 대기가 구분되는지, 원래 문맥으로 돌아가는지. |
| Android task 종료·URI 권한 만료 | 임시 URI가 사라진 뒤에도 관리 사본을 읽을 수 있는지. 복사 미완료 상태를 저장 완료로 처리하지 않는지. |
| 네트워크 단절·복구·서버 응답 유실 | 전송 대기와 완료가 구분되고 재시도가 서버의 중복 저장·중복 분석을 만들지 않는지. |
| 앱·확장·worker의 동시 재시도 | 같은 대기를 동시에 가져가는 경우와 OS에 이미 등록된 전송을 다시 예약하는 경우를 구분하는지. |
| OS 중지·재부팅·절전·사용자 강제 종료 | 원본·대기는 남아 있는지, OS가 허용한 기회와 앱 재개에서 회수하는지. 즉시 실행 보장 없이 실제 지연을 기록하는지. |
| 로그인 만료·로그아웃·계정 변경 | 누구의 보관함으로 보낼 대기인지 유지하고, 다른 계정으로 잘못 전송하지 않는지. 인증 대기와 파일 손실을 구분하는지. |
| 저장 공간 부족·접근 실패·데이터 삭제 | 불완전 보관·누락을 알 수 있는지. 보존·삭제·재입력 정책은 사용자 결정과 별도로 맞춰야 한다. |

## 후속 결정으로 남는 사항

- 영구 파일·전송 대기 기록의 구체 구현, 공유 확장과 앱 본체의 동시 접근·인계 방식.
- OS별 전송 경로와 앱 재실행·재개 시 회수 범위, 사용자에게 보여줄 저장·전송 상태.
- 전송 시도 식별·서버 확인·중복 방지, 제한적인 재시도·인증 대기와 수동 재시도의 경계.
- 원본 보존 기간·파일 제한·암호화·기기 사진첩 저장·백업·로그아웃 삭제 정책. 이번 조사에서 채택하지 않았다.

문서상 기능의 존재를 repick의 원본 무손실·즉시 자동 전송·백그라운드 성공률·실제 사용자 효용의 검증 결과로 쓰지 않는다. 선택한 SDK·라이브러리·OS·실기기에서 위 중간 실패와 복구를 확인한 후 구체 동작을 고정한다.
