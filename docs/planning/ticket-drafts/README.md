# 티켓 초안

GitHub 이슈로 올리기 전의 구현 티켓 초안이다. 이슈로 올리면 이 폴더의 초안에 이슈 번호를 적고, 이후 기준은 이슈다.
초안은 결정이 아니다. 화면이 필요한 티켓은 Figma 프레임이 생긴 뒤에 구현을 시작한다(CLAUDE.md ‘디자인 구현 규칙’).

| 초안 | 내용 | 이슈 |
| --- | --- | --- |
| [capture-detect-android.md](capture-detect-android.md) | Android: 새 캡처를 감지해 알림으로 저장 여부를 묻는다 | 미등록 |
| [capture-save-ios.md](capture-save-ios.md) | iOS: 단축어로 캡처와 저장을 한 번에 하고, 앱을 열 때 새 캡처를 모아 묻는다 | 미등록 |
| [capture-save-settings.md](capture-save-settings.md) | 두 OS 공통: 새 캡처 처리 방식(묻기·자동 저장·끄기) 설정 | 미등록 |

## 배경

가장 많이 받은 피드백은 “왜 굳이 캡처냐”다. 캡처가 링크 복붙보다 나은 점 중 하나는 어느 앱에서나 같은 한 동작이라는 것인데,
지금은 캡처한 뒤 repick을 열거나 공유 시트를 거쳐야 해서 이 장점이 사라진다. 세 티켓은 사용자가 따로 하는 일을 ‘캡처’ 하나로 줄이는 것이 목표다.

플랫폼 제약(조사 근거: [캡처 공유 입력 조사 노트](../../research/screenshot-share-input.md), [React Native 공통 개발 조사 노트](../../research/react-native-platform-boundaries.md)):

- Android는 사진 저장소(MediaStore)의 변경을 앱이 꺼져 있어도 작업 트리거로 받을 수 있다.
- iOS는 다른 앱이 백그라운드에서 캡처나 사진 보관함 변경을 감지할 공개 방법이 없다. `userDidTakeScreenshotNotification`·`PHPhotoLibraryChangeObserver`는 repick이 실행 중일 때만 온다.
  그래서 iOS는 ‘캡처하면 바로 묻기’ 대신 ‘한 동작으로 캡처+저장’(App Intent·단축어)과 ‘앱을 열 때 모아 묻기’로 대신한다.
