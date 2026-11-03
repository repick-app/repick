# 화면 구현 기준

repick 앱 화면은 Figma 파일 [repick](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick)의 **‘구현 기준 v1 인덱스’**([147:2178](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=147-2178))에 오른 채택 프레임을 기준으로 만든다. 기준은 화면·상태·행동이다. 색·간격·문구는 구현 중 다듬을 수 있다. ‘(비채택)’ 프레임과 ‘비교 메모’는 기록일 뿐이다. 결정 근거는 [화면 설계 해결 댓글](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6571864618)이다.

화면별 프레임 목록은 각 명세 이슈(#33~#39)의 **‘화면 기준 프레임’** 절에 있다. 이 문서는 모든 화면이 함께 쓰는 것만 담는다.

## 화면을 구현하는 순서

1. 명세 이슈의 ‘화면 기준 프레임’에서 해당 프레임 링크를 고른다.
2. Figma MCP가 연결돼 있으면 그 프레임의 디자인 컨텍스트(레이아웃·변수·스크린샷)를 읽는다. 받은 코드는 웹 기준 참고 자료다. React Native 컴포넌트와 아래 테마 토큰으로 다시 쓴다.
3. 아래 공통 컴포넌트가 이미 있으면 그것을 조합한다. 화면마다 색·글꼴 값을 직접 적는 대신 테마 토큰을 쓴다.
4. 완성한 화면의 시뮬레이터 스크린샷을 프레임 스크린샷과 나란히 놓고 상태·행동이 같은지 확인한다. PR에 두 이미지를 함께 남긴다.

Figma MCP가 없는 환경에서는 프레임 링크를 브라우저로 열어 확인하고, 토큰은 아래 표를 쓴다.

## 공통 규칙

- 하단 탭 4개(홈·보관함·묶음·대상)와 ‘+ 저장’ 버튼은 스크롤해도 화면 아래에 항상 고정한다. 목록 끝에는 하단 바 높이만큼 여백을 둔다.
- 앱의 첫 화면은 홈이다. ‘확인할 내용’ 진입과 배지는 홈에만 둔다.
- 자료 카드 상태 배지는 [B10](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=121-1178)의 일곱 가지만 쓴다: 기기에 보관 · 연결되면 보내요 / Wi-Fi 연결을 기다려요 / 서버 공간을 기다려요 / 보내는 중 / 저장됨 · 정리 중 / 정리 대기 / 정리 문제. 저장 실패는 배지가 아니라 저장 화면에서 알린다.
- 상태 톤은 정보·주의·문제·중립 네 가지다. 실패는 ‘문제’, 확인이 필요한 일은 ‘주의’, 진행·안내는 ‘정보’, 대기·기록은 ‘중립’ 톤을 쓴다.
- 시안은 휴대폰 390×844, 라이트 모드 기준이다.
- 화면 문구는 [GLOSSARY.md](../../GLOSSARY.md)의 용어를 따른다.

## 공통 컴포넌트

| 컴포넌트 | Figma |
| --- | --- |
| 상태 배지 (정보/주의/문제/중립) | [repick/Status Badge](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=31-55) |
| 버튼 | [repick/Button](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=31-62) |
| 하단 탭 4개 | [repick/하단 탭 · 4개](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=47-425) |
| 대상 카드 (기본·빈 대상) | [repick/대상 카드](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=65-737) |
| 앱 헤더 로고 | [repick/로고 · 가로](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=51-579) |
| 그 밖의 시안용 부품(자료 카드 등) | [컴포넌트 · 화면 시안용](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=31-46) 섹션 |

클릭 프로토타입은 [P · home](https://www.figma.com/design/QrCMwDaMt0TSoDjQaSBnRd/repick?node-id=147-1924)에서 시작한다. 화면 사이의 이동을 확인할 때 쓴다.

## 디자인 토큰 (라이트 모드, 2026-11-03 Figma 변수에서 읽음)

Figma 변수 이름을 그대로 테마 키로 쓴다. 값이 바뀌면 Figma가 기준이며 이 표를 함께 고친다.

| 변수 | 값 | 변수 | 값 |
| --- | --- | --- | --- |
| `bg/page` | #FFFFFF | `text/primary` | #141416 |
| `bg/ground` | #F4F1EA | `text/secondary` | #3C3C40 |
| `bg/card` | #F2F2F4 | `text/muted` | #6B6B67 |
| `bg/wallpaper` | #E6E2DA | `text/logo` | #141416 |
| `border/subtle` | #E3DFD6 | `text/on-action` | #FFFFFF |
| `action/primary` | #1335C8 | | |
| `status/info-text` | #1335C8 | `status/info-bg` | #E6EBFB |
| `status/warn-text` | #7A4B00 | `status/warn-bg` | #FFF1D2 |
| `status/danger-text` | #A1260F | `status/danger-bg` | #FDE7E4 |
| `status/neutral-text` | #4A4A46 | `status/neutral-bg` | #ECEAE4 |

글자 스타일은 모두 Noto Sans KR이다.

| 스타일 | 굵기 | 크기 | 줄 높이 |
| --- | --- | --- | --- |
| `repick/Title` | Bold 700 | 22 | 1.4 |
| `repick/Heading` | Bold 700 | 17 | 1.4 |
| `repick/Body` | Regular 400 | 15 | 1.5 |
| `repick/Body Strong` | Medium 500 | 15 | 1.5 |
| `repick/Label` | Medium 500 | 13 | 1.4 |
| `repick/Caption` | Regular 400 | 12 | 1.4 |

자간은 Figma 값이 -1이다. Figma 텍스트 스타일에서 단위(퍼센트인지 픽셀인지)를 확인해 옮긴다. 퍼센트라면 글자 크기의 -1%다. Figma 파일에는 다크 모드 변수도 있지만 MVP 시안과 검증은 라이트 모드 기준이다.
