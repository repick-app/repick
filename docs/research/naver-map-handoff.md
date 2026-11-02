# 네이버 지도 외부 열기·검색과 웹 대체 경로의 공식 지원 범위

확인일: 2026-10-28 (Asia/Seoul)

조사 티켓: [네이버 지도 외부 열기·검색과 웹 대체 경로의 공식 지원 범위를 조사한다](https://github.com/Nebulaesthetic/repick/issues/17)

후속 결정: [장소 재사용에서 지도 확인을 지원할 범위를 정한다](https://github.com/Nebulaesthetic/repick/issues/14), [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

상태: 공식 문서 조사다. 앱·웹 동작 시험, API 호출, 계정 등록, 결제, 제품 구현을 수행하지 않았다. 조사 파일은 로컬 `research/naver-map-handoff` 브랜치에 보관한다. 아래 **설계 제안**과 **미확인**은 검증 결과나 사용자를 대신한 결정이 아니다.

## 제품 요구와 결론

사용자는 개별 장소의 외부 지도 확인, 네이버 지도 우선 지원, 공유자가 선택·미리보기한 위치 정보의 공유, 지점 불명확 시 지도 검색, 앱 열기 실패 시 웹 지도·복사·재시도를 채택했다. 앱 내 지도·여러 장소의 지도 비교·일정/동선 생성은 이번 요구에 포함하지 않았다.

**조사의 판단:** 외부 지도 이동을 제품 범위로 정할 근거는 있다. 그러나 모든 기기에서 정확한 업체 상세 페이지를 자동으로 찾아 열거나, 앱 실행 실패를 감지해 웹 지도로 항상 자동 전환한다고 약속할 근거는 없다. 외부 이동, 지점 식별, 좌표 위치 표시, 실제 사용자 확인의 성공을 따로 다뤄야 한다. 근거는 아래 공식 문서와 플랫폼 제약이다.

## 네이버가 문서화한 앱 연동

| 기능 | 문서상 입력·동작 | repick에서의 해석 |
| --- | --- | --- |
| 통합 검색 | `nmap://search`의 `query`에 인코딩한 검색어를 전달한다. | 이름·지역의 **검색 결과**이며 특정 지점 확정이 아니다. |
| 위치 마커 | `nmap://place`는 `lat`·`lng`·`name`으로 좌표에 마커를 표시한다. | 업체 상세 페이지나 고유 지점 ID를 조회하는 기능과 다르다. 이름을 붙였다고 그 업체임이 증명되지 않는다. |
| 길찾기 | `/route/public`·`/route/car`·`/route/walk`·`/route/bicycle` 등이 있고 목적지 좌표를 받는다. | 외부 앱이 경로를 처리하는 기능이다. repick의 자체 길찾기·현재 위치 수집을 필수로 만들 근거가 아니다. |

모든 Scheme URL에 `appname`이 필수다. Android는 application ID, iOS는 bundle ID, 모바일 웹은 페이지 URL을 넣는다. 가이드는 별도의 장소 ID 파라미터를 명세하지 않는다. 문서에 없는 업체 상세 URL을 합성하지 않는다. 앱 설치가 전제이며, 네이버의 Android·iOS·모바일 웹 예제는 미설치 시 **스토어 이동**을 제시한다. iOS 웹 예제의 타이머를 설치 여부나 지점 확인의 확정 신호로 해석하지 않는다. [NAVER Cloud, 지도 앱 연동 URL Scheme — 새 Maps](https://guide.ncloud-docs.com/docs/application-maps-url-scheme-vpc)

## 웹 지도와 확보한 공유 URL

- 네이버 고객센터는 PC 지도의 공유 버튼에서 현재 지도 URL을 복사하는 방법을 안내한다. 검색 결과와 **장소 정보**의 공유 기능도 설명한다. 따라서 원문 또는 사용자가 제공한 네이버 지도 공유 URL을 외부 이동 후보로 보존할 수 있다는 **설계상 해석**이다. 이 안내가 업체 ID를 추출해 URL을 임의 생성하는 공개 API 명세는 아니다. [지도 URL 복사 방법](https://help.naver.com/service/5637/contents/18760?lang=ko&osType=PC), [지도를 블로그/SNS 보내기](https://help.naver.com/service/5637/contents/18766?osType=PC)
- 공식 고객센터는 **네이버 지도 리스트 공유**에 한해 PC 웹, 모바일 앱 설치 시 앱, 미설치 시 모바일 웹 열람을 명시한다. 이 사실을 모든 개별 장소 URL이나 임의 생성 링크의 자동 전환 보장으로 확대하지 않는다. repick에 네이버 리스트를 만들거나 공개하는 기능을 추가할 근거도 아니다. [리스트 공유/저장 방법](https://help.naver.com/service/5637/contents/21479?lang=ko&osType=COMMONOS)
- **미확인:** 이번에 확인한 공식 가이드·고객센터에서 웹 장소 검색·업체 상세를 임의 생성하는 URL 계약과 모든 개별 공유 URL의 앱/웹 전환 조건은 확인하지 못했다. 인터넷에서 흔히 쓰이는 주소 패턴을 공식 지원으로 확정하지 않는다. 웹 지도 서비스 자체의 실패 여부도 문서 조사로 검증하지 않았다.
- **설계 제안:** 확보한 지도 공유 URL을 우선 사용한다. 사용할 URL이 없거나 동작이 불확실하면 ‘웹 지도 열기’와 ‘장소명·주소 복사’를 함께 제공해 사용자가 웹 지도에 붙여넣어 검색할 수 있게 한다. 자동 검색어 전달·앱 실패 감지·자동 전환은 후속 플랫폼 확인 실험을 통과한 경로에 한해 채택한다. 정확한 지점 확인과 검색 보조의 완료를 섞지 않는다.

## 플랫폼별 실패 감지의 경계

| 환경 | 공식 근거 | 설계에 넘길 요구 |
| --- | --- | --- |
| Android 네이티브 | 앱 열기 시도 자체에는 package visibility가 필수는 아니다. 미리 조회하는 기능은 Android 11 이후 가시성 선언의 영향을 받는다. | 네이버 예제의 조회 결과만으로 미설치를 단정하지 않도록 대상 OS·선언·실패 예외를 확인한다. [Android package visibility use cases](https://developer.android.com/training/package-visibility/use-cases), [Declare package visibility needs](https://developer.android.com/training/package-visibility/declaring) |
| iOS 네이티브 | `canOpenURL`은 선언된 Scheme을 처리할 앱의 존재를 확인하며 URL 유효성·리소스 존재를 보증하지 않는다. `open`은 열기 실패를 completion에 알려 준다. | Scheme 선언과 실행 실패를 처리하되 실제 장소가 맞다는 검증과 구분한다. [Apple canOpenURL](https://developer.apple.com/documentation/uikit/uiapplication/canopenurl(_:)), [Apple open](https://developer.apple.com/documentation/uikit/uiapplication/open(_:options:completionhandler:)) |
| Android Chrome | Intent의 `S.browser_fallback_url`을 지원한다. 사용자의 직접 동작이 없는 호출·주소창 리디렉션 등에서는 외부 앱 실행이 제한된다. | 정상적인 HTTPS 대체 URL을 확보한 경우의 구현 후보다. Chrome의 지원을 다른 인앱 브라우저에 일반화하지 않는다. [Chrome Android Intents](https://developer.chrome.com/docs/android/intents) |
| iOS 모바일 웹·인앱 브라우저·데스크톱 웹 | 앞의 네이버 예제와 웹 공유 안내만으로 모든 브라우저의 설치 감지·자동 대체를 보장할 수 없다. | 사용자가 직접 선택하는 웹 열기·복사·재시도를 유지한다. 대상 환경별 실제 동작은 미검증이다. |

화면 이동·앱 열기 성공 신호는 **외부 이동 성공**의 자료일 뿐이다. 정확한 지점·주소 확인은 별도 평가해야 한다는 **설계상 해석**이다. 브라우저가 성공 신호를 주지 않는 경우 ‘열기 시도’와 확인된 결과를 따로 기록한다.

## URL 이동·검색 API·지도 SDK의 구분

| 경로 | 등록·요금·데이터 조건 |
| --- | --- |
| 확보한 외부 공유 URL 또는 앱 Scheme | URL 이동을 위해 지도 SDK를 삽입하거나 장소 검색 API를 호출하도록 가정할 필요는 없다는 **설계상 해석**이다. Scheme의 `appname`을 Cloud API 인증키와 혼동하지 않는다. 별도의 전용 요금·지원 계약은 이번 문서에서 확정하지 않는다. |
| 업체 후보를 가져오는 지역 검색 API | 새 NAVER API HUB에는 `GET /search/v1/local`이 있고 인증키가 필요하다. `display`는 1~5, `start`는 1이다. 응답은 이름·주소·좌표 등이지만, `link` 예시는 업체 홈페이지이며 모든 항목의 네이버 지도 상세 URL이나 장소 ID를 보장하지 않는다. [지역 검색 결과 조회](https://api.ncloud-docs.com/docs/naver-api-hub-search-local), [HUB 인증·공통 설정](https://api.ncloud-docs.com/docs/naver-api-hub-overview) |
| 좌표 변환·앱 내 지도 | Maps는 Geocoding/Reverse Geocoding과 Dynamic/Static Map을 별도 제공한다. Cloud Application 등록·인증 및 서비스 환경 설정이 필요하다. 주소 좌표 변환은 업체 식별의 증명이 아니다. 현재 채택한 외부 이동만으로 이를 필수 채택하지 않는다. [Maps 개요](https://guide.ncloud-docs.com/docs/application-maps-overview), [Application](https://guide.ncloud-docs.com/docs/application-maps-app-vpc) |

### 검색 API를 지점 DB·AI 입력으로 가정하면 안 되는 이유

2026-10-07 개정 NAVER API 약관의 검색 특약은 네이버 검색결과의 표시 목적, 가공 없는 독립 노출, 네이버 표시와 원본 링크를 요구한다. 목적 밖의 복사·저장·캐싱, 제3자 제공, AI 입력·학습·개선·평가·노출 등을 제한하며 서비스 연속성용 임시 보관만 정한 범위에서 예외로 둔다. 신규 검색 API 신청은 2026-07-31부터 HUB로 이관했고 기존 키의 유예는 2027-06-30까지다. [NAVER API 서비스 이용약관 — 검색 특약·부칙](https://developers.naver.com/products/intro/terms/terms.md)

HUB의 2026-09-20 시행 개정 공지도 같은 제한을 명시한다(공지 등록 2026-08-20, 마지막 수정 2026-09-01). 공지의 등록·수정일과 약관 시행일을 구분한다. 그러므로 지역 검색 결과를 장기 보관하거나 AI로 가공해 지점을 확정하는 방식을 기본 허용 경로로 선택할 수 없다는 **설계상 판단**이다. 실제 도입 시 적용 약관 최신본과 필요한 허용 범위를 다시 확인한다. 이 제한을 사용자가 제공한 모든 원본·사진의 보관 금지나 외부 지도 URL 열기의 금지로 확대하지 않는다. [NAVER API HUB 검색 특약 개정 공지](https://www.ncloud.com/support/notice/all/2243)

### 요금·한도에서 확정한 것과 남은 것

HUB 개요의 공식 안내는 한시적 무료, 검색 API 월 775,000회와 키당 50 RPS를 안내한다. 반면 지역 검색 개별 API 페이지에는 하루 25,000회 설명이 남아 있어 문서의 한도 설명이 일치하지 않는다. 이를 무제한·영구 무료나 확정된 운영 한도로 간주하지 않고 도입 시 콘솔·적용 공지로 확인한다. [HUB 개요·호출 한도](https://guide.ncloud-docs.com/docs/apihub-overview), [지역 검색 API](https://api.ncloud-docs.com/docs/naver-api-hub-search-local)

Maps API에는 별도 과금과 대표 계정에 따른 무료 이용 조건이 있다. 이를 외부 URL 이동의 요금으로 적용하지 않는다. 사용 API·계정·환경이 정해지면 최신 요금과 호출 단위를 확인하고 기존 평가 비용 상한에 반영한다. 이번 조사에서 계정의 무료 자격이나 최종 청구액을 확인하지 않았다. [Maps 요금 안내](https://www.ncloud.com/charge/price/ko), [Maps 대표 계정 안내](https://guide.ncloud-docs.com/docs/application-maps-overview)

## 후속 결정과 확인 실험

아래는 **제안**이며 이번 조사에서 실행하지 않았다.

1. **위치 자료 구분:** 확보한 원문 지도 URL, 사용자 확인 URL, 이름·지역 검색어, 근거가 있는 좌표와 그 출처를 구분한다. API 결과의 장기 저장을 전제로 데이터 구조를 설계하지 않는다.
2. **최소 경로:** 정확한 공유 URL이 있으면 그 URL, 근거 있는 좌표가 있으면 위치 마커, 지점이 모호하면 검색 보조를 제공하는 후보를 비교한다. 좌표 마커를 업체 상세로 표시하지 않는다.
3. **환경 점검:** 선정 플랫폼의 네이티브/웹·주요 브라우저에서 앱 설치/미설치, 사용자 클릭/리디렉션, 외부 열기 취소/실패, WebView, 네트워크 실패를 확인한다. iOS·Android 전체 지원을 미리 확정하지 않는다.
4. **지점 점검:** 이름이 같은 다른 지점, 주소만 아는 장소, 동일 건물의 다른 업체, 좌표 오류, 폐업·이전·깨진 URL, 복수 대상 자료를 사용한다. 외부 열기 성공과 정확한 장소 확인 성공을 따로 센다.
5. **공유 점검:** 가입 없는 공유 페이지에서 선택·미리보기한 위치만 보이는지, 연결 정정·지도 정보 수정 후 오해를 주는 지도 정보가 유지되지 않는지, 수신자가 웹·복사를 선택할 수 있는지 확인한다. 상세 갱신 정책은 지도 범위 티켓에서 사용자와 결정한다.
6. **명세 문구 후보:** “확보한 지도 공유 URL 또는 근거를 확인한 좌표로 해당 장소의 위치를 외부 지도에서 확인한다. 좌표 표시는 위치 마커이며 업체 상세 페이지 확인과 구분한다. 지점을 특정할 수 없으면 지도 검색으로 안내한다. 자동 전환을 확인하지 못한 환경에서도 웹 지도 열기·장소명/주소 복사·재시도를 선택할 수 있다.”

기존 평가의 표본·과제 횟수·비용 상한을 이 조사만으로 변경하거나 실제 재사용 효용·연동 성공률을 주장하지 않는다. 추가 근거가 없는 웹 URL 생성 규칙은 기술스택에서 미확인으로 유지한다.
