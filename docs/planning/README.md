# repick 기획 안내

repick 첫 MVP를 구현 명세로 정리하기 위한 기획·설계를 진행한다. 아직 제품 구현이나 실제 실험 결과를 갖춘 단계가 아니다.

repick은 분야와 관계없이 여러 곳에서 발견한 관심 정보를 한곳에 저장·정리하고, 필요한 순간 다시 활용하도록 돕는 앱이다. 술·장소는 설명을 위한 예시이며 지원 분야나 기능 제공 수준의 경계가 아니다.

## 결정 기록

- [repick 첫 MVP를 구현 명세로 정리하기 위한 기획·설계 Map](https://github.com/Nebulaesthetic/repick/issues/1): 결정 현황의 기준이다. 개별 결정은 하위 이슈에서 다루고, 해결한 내용은 해당 이슈의 댓글에 기록한다.
- [첫 사용자와 대표 재사용 상황을 결정한다](https://github.com/Nebulaesthetic/repick/issues/2#issuecomment-6459200856): 2026-10-28 해결했다. 상세 합의와 선택 이유, 확인된 경험·불확실한 회상·검증할 가정은 결정 댓글에 기록했다.
- [개발 여건과 1차 제출 범위를 정한다](https://github.com/Nebulaesthetic/repick/issues/3#issuecomment-6459491838): 2026-10-28 해결했다. 개발 여건과 단계별 제출 준비 목표, 공식 기준과 미확인 사항의 구분은 결정 댓글에 기록했다.
- [분야 제한 없는 지원 원칙과 동일 대상의 식별 예시를 정한다](https://github.com/Nebulaesthetic/repick/issues/4#issuecomment-6461574578): 2026-10-28 사용자가 술·장소는 예시라고 명확히 정정했다. 분야 제한으로 적었던 과거 해석은 이 정정 댓글로 대체하며, 제품·지점의 세부 기준은 예시로 보존한다.
- [MVP의 완료 행동과 핵심 사용자 흐름을 정한다](https://github.com/Nebulaesthetic/repick/issues/5#issuecomment-6461124530): 2026-10-28 해결했다. 술·장소의 재사용 완료 지점, 채택한 기능 범위와 공통 흐름, 완료·실패 기준과 후속 결정은 결정 댓글에 기록했다.
- [MVP의 완료 행동과 핵심 사용자 흐름을 정한다 — 목표 후기의 우선순위](https://github.com/Nebulaesthetic/repick/issues/5#issuecomment-6463671279): 2026-10-28 재사용 효용 → 저장·정리의 편리함 → 취향 탐색의 즐거움 순으로 목표 가치를 정했다. 구체적인 추가 기능의 채택은 후속 결정으로 남긴다.
- [지원 입력과 식별 단서 부족·실패 처리를 정한다](https://github.com/Nebulaesthetic/repick/issues/6#issuecomment-6461759735): 2026-10-28 해결했다. 분야 제한 없는 이미지·링크·텍스트 입력, 공통 정보·자료별 특징·AI 설명형 정리, 조건부 검색 보완, 실패·재시도·사용자 수정 보호는 최종 결정 댓글이 기준이다.
- [지원 입력과 식별 단서 부족·실패 처리를 정한다 — 앱 내 카메라 촬영 입력](https://github.com/Nebulaesthetic/repick/issues/6#issuecomment-6463752481): 2026-10-28 첫 MVP에 앱 내 촬영 → 사진 저장 → 기존 이미지 식별·분류·재검색 흐름을 추가했다. 여행·일상에서의 현장 발견도 다루며 구체 동작은 보완 결정 댓글과 후속 화면·데이터·플랫폼·평가 티켓을 따른다.
- [연결·보류·확인·수정의 판단 규칙을 정한다](https://github.com/Nebulaesthetic/repick/issues/7#issuecomment-6462601412): 2026-10-28 해결했다. 이전에 저장한 사실을 잊고 같은 대상을 재발견해 재저장하는 상황을 주요 연결 시나리오로 반영했다. 자동 연결·후보/보류·수정·보호·재확인 정책은 최종 결정 댓글이 기준이다.
- [다중 분류와 목적별 묶음의 정리·제안 규칙을 정한다](https://github.com/Nebulaesthetic/repick/issues/12#issuecomment-6464298188): 2026-10-28 해결했다. 유연한 다중 분류·속성 검색, 자료 단위 묶음, 목적 확인과 생성 동의, 선택적 편입·제안 응답·사용자 수정 보호는 최종 결정 댓글이 기준이다.
- [대상 공유 페이지의 내용·갱신·공유 중단 규칙을 정한다](https://github.com/Nebulaesthetic/repick/issues/13#issuecomment-6464391585): 2026-10-28 해결했다. 선택·미리보기와 수동 갱신, 삭제·연결 정정·공개 보류, 활성 링크·공유 중단·재공유 규칙은 최종 결정 댓글이 기준이다.
- [장소 재사용에서 지도 확인을 지원할 범위를 정한다](https://github.com/Nebulaesthetic/repick/issues/14#issuecomment-6464722368): 2026-10-28 해결했다. 네이버 외부 지도 확인·검색 보조·웹/복사 대체, 사용자 수정 보호와 선택형 공유·지도 정보 정정·완료 기준은 최종 결정 댓글이 기준이다. 자동 전환·기기별 실제 동작은 후속 기술 검증 대상이다.
- [검색 보완으로 술·장소 식별을 개선할 방법과 검증 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/15#issuecomment-6461435984): 2026-10-28 공식 문서 조사를 마쳤다. 구현 후보의 기능·제약을 확인한 조사이며 공급자 채택이나 실측 성능 향상 결과가 아니다.
- [재사용·동일 대상 연결 평가의 비교 기준과 공식 근거를 조사한다](https://github.com/Nebulaesthetic/repick/issues/16#issuecomment-6463147133): 2026-10-28 공식 서비스 문서와 연구 원문 조사를 마쳤다. 기존 기능의 비교와 내부 과제·정답 대조·부하 시험의 해석 경계를 정리했으며 실제 성능은 측정하지 않았다.
- [네이버 지도 외부 열기·검색과 웹 대체 경로의 공식 지원 범위를 조사한다](https://github.com/Nebulaesthetic/repick/issues/17#issuecomment-6464687526): 2026-10-28 공식 문서 조사를 마쳤다. 검색·좌표·공유 URL과 앱/웹 대체, API 데이터 이용 조건의 경계를 확인했으며 실제 기기 동작·지점 식별 성능은 검증하지 않았다.
- [연결 정확성과 재사용 효용의 평가 계획을 정한다](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6484485601): 2026-10-29 기능별 과제를 최종 통합하고 해결했다. 24회 재사용 비교와 별도 기능 점검, 촬영·분류·묶음·공유·지도 과제의 완료·실패와 기록 방법은 최종 결정 댓글이 기준이다. 기존 공통 평가 결정과 Claude Max 포함 자원 우선 활용·추가 지출 상한의 구분도 해당 댓글에서 연결한다.

- [자료·대상·연결·출처를 표현할 데이터 구조를 정한다](https://github.com/Nebulaesthetic/repick/issues/10#issuecomment-6484650962): 2026-10-29 해결했다. 보관함별 자료·대상 항목·대상, 값별 근거와 사용자 결정, 분류·묶음·공개 버전과 현재 공개 제약, 빈 대상 유지 규칙의 상세는 최종 결정 댓글이 기준이다.
- [iPhone·Android 캡처 공유 입력의 공식 지원 경로와 제약을 조사한다](https://github.com/Nebulaesthetic/repick/issues/18#issuecomment-6485267124): 2026-10-29 공식 문서 조사를 마쳤다. 캡처 직후 공유와 OS별 이미지 수신 조건을 확인했으며 실제 기기·repick 구현의 동작을 검증한 결과는 아니다. 공유로 가져오기는 화면·플랫폼 티켓에서 구체화한다.
- [React Native 공통 개발과 공유 입력의 구현 경계를 확인한다](https://github.com/Nebulaesthetic/repick/issues/19#issuecomment-6515478587): 2026-10-30 공식 문서 조사를 마쳤다. Android·iOS 공통 개발과 플랫폼별 구현·빌드를 구분하고, 현재 Expo 기본 수신의 제약을 확인했다. 실제 앱·공유 확장·카메라의 기기 동작은 시험하지 않았다.
- [모듈형 API·분석 워커의 저장·전달·결과 적용 기술을 비교한다](https://github.com/Nebulaesthetic/repick/issues/20#issuecomment-6515695821): 2026-10-30 API·DB·워커 후보와 작업 전달·원자성·조건부 결과 적용의 공식 경계를 비교했다. 특정 스택·실제 성능·운영 가능성을 채택하거나 검증한 결과는 아니다.
- [React Native 오프라인 원본 보관과 재전송의 구현 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/21#issuecomment-6515671906): 2026-10-30 영구 파일·SQLite 대기와 iOS·Android 인계·재전송의 공식 경계를 확인했다. 네트워크 복구 즉시 실행과 실제 무손실을 검증한 결과는 아니다.
- [권장 서버 스택의 운영 적합성과 확장 한계를 재검토한다](https://github.com/Nebulaesthetic/repick/issues/22#issuecomment-6516191219): 2026-10-30 현행 지원·대안·확장/성능 병목과 필수 운영 조건을 재검토해 권장 기술군을 유지했다. 실제 처리 용량·고가용성을 측정한 결과는 아니다.

- [Expo·Spring Boot 소셜 로그인의 공식 경로와 계정 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/23#issuecomment-6516435153): 2026-10-30 공식 문서 조사를 마쳤다. 공급자별 OS·로컬 반환 경로·서버 검증과 내부 계정/세션의 책임을 구분했으며 공급자 채택·실제 로그인은 검증하지 않았다.
- [Claude Max 포함 API 자원과 분석·검색 연동 조건을 조사한다](https://github.com/Nebulaesthetic/repick/issues/24#issuecomment-6516435882): 2026-10-30 공식 포함 크레딧과 이미지·텍스트/검색·구조화 결과의 경계를 확인했다. 개인 계정 상태나 호출 성공·비용·식별 성능을 점검한 결과는 아니다.

- [카카오 로그인 추가의 공식 경로와 공급자 구성을 조사한다](https://github.com/Nebulaesthetic/repick/issues/25#issuecomment-6516581731): 2026-10-30 공식 문서 조사를 마쳤다. Google+카카오의 양쪽 OS 공통 후보와 공개 iOS 대안·SDK/계정 경계를 권고했다. 이후 공급자 채택은 아래 진행 합의를 따르며 실제 등록·로그인은 미검증이다.
- [Sonnet 5.5의 자료별 비용과 포함 크레딧 처리량을 검증한다](https://github.com/Nebulaesthetic/repick/issues/26#issuecomment-6516582382): 2026-10-30 공식 단가와 이미지·추론·검색·재시도를 반영한 가정별 비용을 계산했다. 실제 표본 비용·품질·개인 계정 잔액의 검증은 아니다.

- [로컬 우선 원본·첨부 저장과 공유 접근 제어의 기술 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/27#issuecomment-6517450329): 2026-10-30 공식 문서·저장소 조사를 마쳤다. 로컬 파일·S3 호환 후보와 보관 확인·삭제·공유 첨부 접근의 경계를 비교했다. 이후 저장·공유 전달 구성의 채택은 아래 진행 합의를 따르며 실제 호환/복구/성능은 미검증이다.

- [PostgreSQL 기반 재검색·동일 대상 후보 생성의 공식 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/28#issuecomment-6517735105): 2026-10-30 공식 문서·소스 조사를 마쳤다. 구조화/문자열 검색과 한국어·임베딩/근사 검색의 경계를 비교했다. 이후 기준 구성 채택은 아래 진행 합의를 따르며 실제 품질·후보 누락·성능은 미검증이다.

- [Expo·로그인 SDK의 안정 버전과 최소 지원 OS 후보를 확인한다](https://github.com/Nebulaesthetic/repick/issues/29#issuecomment-6518778814): 2026-10-30 공식 문서·소스와 선택된 로컬 도구를 읽기 전용으로 확인했다. Expo 58/RN 0.88과 Android 7/API 24·iOS 16.4 이상을 후보로 권고했다. 이후 기준선·지원 목표 채택은 아래 진행 합의를 따르며 실제 빌드/기기 호환은 미검증이다.

- [한 달 개발 기간에 맞춰 아키텍처를 단순화한다](https://github.com/Nebulaesthetic/repick/issues/32#issuecomment-6570375955): 2026-11-02 해결했다. 기능은 유지하고 Spring Boot 단일 앱(분석 모듈 포함)·PostgreSQL 작업 테이블·로컬 디스크 원본·Google/카카오와 단일 세션 토큰·앱 실행 중 재전송·공유 수신 라이브러리로 구현 구성을 줄였다. RabbitMQ/outbox·분리 워커·S3·회전 토큰·로그인 수단 연결/해제·Apple 로그인은 확장 시 목표 아키텍처로 남긴다. 아래 「설계의 상태」의 해당 기술 채택은 이 결정이 대체한다.

- [화면 설계로 핵심 흐름과 상태를 검토한다](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6571864618): 2026-11-02 해결했다. Figma ‘구현 기준 v1 인덱스’의 채택 프레임 111개(15개 영역)를 구현 기준으로 삼고, 채택 화면 43개를 연결한 클릭 프로토타입으로 흐름을 확인했다. 화면별 세부는 각 진행 합의 댓글이 기준이다.

Map과 하위 이슈는 GitHub에 생성했다. 의존 관계와 담당자는 GitHub의 기본 기능으로 관리한다. 기획 티켓을 구현 티켓으로 간주하지 않는다.

## 시작 문서

- [기획 브리프 v0.1](brief-v0.1.md): 프로젝트 방향, 확인한 본인 경험, 가설·예시·제안·미정 사항을 구분한 시작 자료다. 최신 결정은 Map과 해당 티켓에서 확인한다.
- [용어](../../GLOSSARY.md): 보관함·로그인 수단 연결/해제·계정 삭제, 기기 보관·서버 보관·분석 대기와 저장 자료·자료 속 대상 항목·대상·대상 대표 정보·연결 자료가 없는 대상, 식별 단서·판단 불가, 분류·분류값·분류 조건 조합·목적별 묶음·목적 확인·묶음 추가 후보, 연결·후보·보류·확인 필요·해제·재연결, 공유 페이지·공개 내용 버전과 지도 확인·검색·공유 지도 정보 숨김을 구분한다. 술 제품·개별 장소는 식별 단위의 예시다.
- [GitHub 이슈 관리 방식](issue-tracker.md): Wayfinder의 하위 이슈, 의존 관계, 담당자 지정과 해결 기록 방법이다.
- [검색 보완 조사 노트](../research/search-assisted-identification.md): 이미지 기반 웹 탐색·텍스트 검색의 구현 후보와 공식 제약, 실제 표본으로 검증할 질문을 구분한 자료다. 검색 실행·결과 처리 정책은 위 입력 결정의 최종 댓글을 따르며, 구체적인 기술·기준·평가는 후속 티켓에서 정한다.
- [평가 비교 기준 조사 노트](../research/evaluation-evidence.md): 기존 서비스의 문서화된 기능과 관련 연구, 지표·분할·내부 과제·부하 시험의 근거와 제안이다. 채택한 평가 계획은 위 평가 티켓의 기록을 기준으로 한다.
- [mymind 리뷰 가치 비교 조사 노트](../research/mymind-review-value-comparison.md): 제공된 긍정 리뷰와 공식 기능 안내를 대조한 자료다. 기능 제안은 제품 결정과 구분하며, 목표 후기의 우선순위는 위 보완 결정 댓글을 따른다.
- [네이버 지도 연동 조사 노트](../research/naver-map-handoff.md): 공식 앱 연동·지도 URL 공유·플랫폼 제약과 검색 API 이용 조건을 구분한 자료다. 채택한 사용자 정책은 지도 결정 댓글을 따르며, 실제 기기 시험과 구체 방식은 기술 결정에서 정한다.
- [캡처 공유 입력 조사 노트](../research/screenshot-share-input.md): iPhone·Pixel·Galaxy의 캡처 저장/공유 경로와 앱·PWA 수신 조건을 구분한다. 공유 이미지에 동반된 URL과 원문 출처의 보장, 외부 공유 후 화면 동작과 미실행 기기 시험도 다룬다.
- [React Native 공통 개발 조사 노트](../research/react-native-platform-boundaries.md): React Native·Expo·Expo Go·개발 빌드의 차이, 플랫폼별 공유 수신과 촬영 보관, 현재 Expo 수신의 실험 상태와 본체 실행 제약을 구분한다. 조사 노트 한 파일을 로컬 `research/react-native-platform-boundaries` 브랜치의 `c10608e40173caeaa246bcade360bcd436716de4`에 보존하고 작업 사본에도 복사했다. 이 브랜치는 아직 원격에 반영하지 않았다.
- [API·분석 워커 정합성 조사 노트](../research/api-worker-consistency.md): Spring Boot·NestJS·Python API와 PostgreSQL, RabbitMQ/outbox·DB 작업 테이블, Celery 프로토콜·조건부 결과 적용을 비교한다. 노트 한 파일을 로컬 `research/api-worker-consistency` 브랜치의 `b7f33b64387b14c79a348e2bbdf4ed75c9bb83d2`에 보존하고 작업 사본에도 복사했다. 원격에는 아직 반영하지 않았다.
- [오프라인 입력 재전송 조사 노트](../research/offline-input-retry.md): 앱 관리 파일·전송 대기, iOS App Group·백그라운드 전송, Android URI·WorkManager와 중간 실패·재시도 경계를 구분한다. 노트 한 파일을 로컬 `research/offline-input-retry` 브랜치의 `6dfcaec3c1e98941b125bf7d91b44794b7f82b3e`에 보존하고 작업 사본에도 복사했다. 원격에는 아직 반영하지 않았다.
- [서버 스택 운영·확장 재검토 노트](../research/production-stack-review.md): 현행 지원 상태, Spring/NestJS/FastAPI/Go·RabbitMQ/DB queue/Kafka 대안, 계층별 병목·확장·복구·관측·검증 조건을 비교한다. 노트 한 파일을 로컬 `research/production-stack-review` 브랜치의 `b30bd108e0cf2f6d10340023e26534cdaabbf34e`에 보존하고 작업 사본에도 복사했다. 원격에는 아직 반영하지 않았다.
- [소셜 로그인 조사 노트](../research/social-authentication.md): Google·Apple의 OS별 경로와 로컬 시험·서버 검증, 직접 연동·인증 중개와 보관함/세션 책임을 비교한다. 이 파일만 로컬 `research/social-authentication` 브랜치의 `f00f4f67e0cd3c757ce7224ac2c32d6b0033a7b3`에 보존했다. 원격에는 아직 반영하지 않았다.
- [Claude API 자원 조사 노트](../research/claude-api-resources.md): 포함 자원의 공식 조건과 Messages·Vision·조건부 검색·구조화 결과·모델/비용 경계를 구분한다. 이 파일만 로컬 `research/claude-api-resources` 브랜치의 `4d0c41e05aece2f85d5166aa695a3e13dbeb4b13`에 보존했다. 원격에는 아직 반영하지 않았다.
- [카카오 로그인 보완 조사 노트](../research/kakao-login-scope.md): 공식 양쪽 OS 지원·RN/Expo 연결·현행 iOS 설치·OIDC/계정 경계를 정리한다. 이 파일만 로컬 `research/kakao-login-scope` 브랜치의 `f83b460069a4218059046b56cb6bfe36cba96743`에 보존했다. 원격에는 아직 반영하지 않았다.
- [Sonnet 자료 처리 비용 노트](../research/sonnet-processing-cost.md): 총 청구 입력·추론 포함 출력·검색과 호출 여유를 명시한 가정별 산술, Haiku 비교·크레딧 조건을 구분한다. 이 파일만 로컬 `research/sonnet-processing-cost` 브랜치의 `143de4b92b53173724f068b97b1d596bf0325015`에 보존했다. 원격에는 아직 반영하지 않았다.
- [원본·첨부 저장 조사 노트](../research/original-attachment-storage.md): 로컬 파일·SeaweedFS/RustFS/Garage와 관리형 S3, DB/원본 보관 확인·삭제·공유 접근·캐시의 공식 경계와 기준 후보를 비교한다. 이 파일만 로컬 `research/original-attachment-storage` 브랜치의 `6f8ddc91fd937ef136d3f275263940e1910fb5bc`에 보존했다. 원격에는 아직 반영하지 않았다.
- [PostgreSQL 재검색 조사 노트](../research/postgresql-retrieval-boundaries.md): 분류/속성 필터·같은 항목 조건·한국어 문자열 검색과 pgvector/임베딩 추가의 공식 경계·확인 관문을 정리한다. 이 파일만 로컬 `research/postgresql-retrieval-boundaries` 브랜치의 `007b8691d8b7cad25603c298077afdb353071411`에 보존했다. 원격에는 아직 반영하지 않았다.
- [모바일 호환 기준 조사 노트](../research/mobile-compatibility-baseline.md): Expo 안정 계열·대응 RN/도구/최소 OS와 Google·카카오의 공식 조건, 공유 확장·앱 파일/DB와 로컬 도구 준비의 경계를 정리한다. 이 파일만 로컬 `research/mobile-compatibility-baseline` 브랜치의 `4beb9ac67926d98e076a17f8d6c8c15785d0a0cf`에 보존했다. 원격에는 아직 반영하지 않았다.
- [초기 탐색 구조 비교 자산](https://github.com/Nebulaesthetic/repick/tree/6a799880d10f7eb0b5b1c8a7044b6bec6bae4487/docs/prototypes/mobile-navigation), [확인·수정 흐름 자산](https://github.com/Nebulaesthetic/repick/tree/af2fdb80937f9777c2923c541991ba92bdf2307f/docs/prototypes/review-flow), [검색·필터 대안과 묶음 자료 선택 검토 자산](https://github.com/Nebulaesthetic/repick/tree/2dcf5e031e01f6affd7800b17ab71dea3b27f146/docs/prototypes/find-bundle-flow): 설계용 프로토타입을 별도 브랜치에 보존했다. 각 자산의 범위·사용자 합의와 검토 중인 수정안은 해당 README와 화면 티켓의 진행 댓글을 따른다. 최종 시각 디자인·지원 OS·제품 구현 결과가 아니다.

기획·용어 문서는 로컬 작업 사본에 작성했으며, 아직 커밋하거나 원격 저장소에 반영하지 않았다. 네이버 지도 조사 노트 한 파일은 로컬 `research/naver-map-handoff` 브랜치의 `0dbb78c3ef37907f39f717e25bec5900aeb82040`에 보존하고 이 작업 사본에도 복사했다. 해당 브랜치도 원격에는 반영하지 않았다. 캡처 공유 입력 조사 노트 한 파일은 `research/screenshot-share-input` 브랜치의 `9595f6b2baa01c856c4ba9376e11ff6ad495212e`에 보존하고 원격에도 반영했다. 그 파일은 [보존한 원격 사본](https://github.com/Nebulaesthetic/repick/blob/9595f6b2baa01c856c4ba9376e11ff6ad495212e/docs/research/screenshot-share-input.md)에서 읽을 수 있다. 나머지 GitHub 이슈에 적힌 파일 경로는 이 작업 사본을 가리킨다.

## 설계의 상태

화면 검토는 [화면 설계로 핵심 흐름과 상태를 검토한다](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6571864618)에서 2026-11-02 해결했다. Figma ‘구현 기준 v1 인덱스’의 채택 프레임이 화면·상태·행동의 구현 기준이며, 하단 탭과 ‘+ 저장’은 스크롤해도 항상 고정한다. [외부 공유와 플랫폼 미정의 진행 합의](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6485354080) 이후, 사용자는 2026-10-30 [React Native와 졸업프로젝트의 기술 선택 기준](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6515435484)에서 React Native로 앱을 개발하겠다고 결정했다. 이후 양쪽 OS 지원 목표·서버 기본 기술군과 Expo 자체 개발 빌드·필요한 OS별 네이티브 구현을 채택했다. Expo SDK 58/RN 0.88을 개발 기준으로 Android 7/API 24·iOS 16.4 이상을 최소 지원 목표로 정했으며, 실제 호환·공개 출시·구체 수신 구현과 나머지 기술은 계속 확인한다. 휴대폰 우선 초안은 흐름과 상태를 검토하는 자산이며, 최종 시각 디자인을 채택한 것이 아니다.

기술적 깊이·완성도·타당한 선택 근거를 졸업프로젝트의 기술 선택 목표로 삼는다. [학습 이력·구현 부담의 진행 보완](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6515537374)에 따라 기존에 배운 기술에 한정하지 않으며, 오르카·AI 에이전트로 개발할 여건을 반영한다. 상세 기준은 해당 댓글에 두며, 기술 티켓 전체의 해결이나 제품 구현 완료로 취급하지 않는다.

[모듈형 API·별도 분석 워커와 오프라인 원본 보관 합의](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6515613518): 관계형 DB를 기준으로 핵심 API를 모듈화하고 AI 분석 워커를 별도로 운영하는 추천안을 채택했다. 오프라인 원본 기기 보관·연결 후 전송도 포함하며, 분석·검색은 서버 연결 후 수행한다. 상세 범위와 후속 확인은 해당 댓글에 두고, 기기 보관·전송 대기·서버 보관·분석 완료를 화면에서 구분한다. 구체 제품·실기기 동작·전체 오프라인 사용을 채택한 기록은 아니다.

[배포 없이 로컬과 가상 기기로 먼저 검증](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6515833200): 초기에는 PC에서 API·DB·분석 워커 등 서버 프로그램을 실행하고 iOS Simulator·Android Emulator로 앱을 검증한다. 외부 서버 사양·실기기 보유를 지금의 선행 관문으로 두지 않는다. 가상 기기에서 가능한 기능 검증과 카메라·발신 앱 공유·OS 백그라운드 등 기기 의존 확인을 구분하며, 최종 평가 전체를 가상 기기로 대체한 결정은 아니다.

[Android·iOS 양쪽 지원과 미전송 자료의 계정 정책](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516077926): 첫 MVP의 양쪽 OS 지원을 목표로 하고, 최초 로그인 후 오프라인 저장을 허용하는 추천안을 채택했다. 미전송 원본은 원래 계정에 묶어 기기에 유지하고 재로그인 후 전송을 재개하며 직접 삭제할 수 있다. 세부 정책은 해당 댓글을 따르고, 최소 OS 버전·스토어 공개·인증 공급자·보존 기간을 이번 합의로 확정하지 않는다.

[운영·성능·확장 재검토 후 서버 기본 기술군 채택](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516207284): 재검토 후 권고가 유지되면 진행하라는 사용자의 조건부 승인에 따라 Spring Boot 모듈형 API·Python 분석 워커·PostgreSQL·RabbitMQ/outbox를 채택했다. API의 업무 상태 변경 소유, 독립 확장, 중복/늦은 결과 보호·제한된 부하와 재시도·관측·복구 시험을 설계 기준으로 삼는다. 상세 선택 근거·대안·성능/규모의 해석과 잔여 결정은 해당 댓글을 따른다. 실제 제품 구현·운영 성능을 달성한 기록이 아니다.

[Expo 개발 빌드·소셜 로그인·서버 보관 후 기기 사본 정리](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516330984): 2026-10-30 세 추천안을 채택했다. Expo SDK·자체 개발 빌드와 필요한 OS별 네이티브 구현, 소셜 로그인 중심, 서버 원본·자료 기록의 보관 확인 후 전송용 기기 사본 정리를 기준으로 한다. 미전송 원본 보호와 기존 계정 정책을 유지한다. 구체 공급자·세션·수신 구현·캐시 수치·버전은 계속 결정하며, 상세 범위와 실패·재확인 경계는 해당 댓글을 따른다.

[Google·카카오 로그인과 모델 비교 방식](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516685157): 2026-10-30 추천안을 채택했다. Google·카카오 양쪽 OS 공통 로그인과 공개 iOS의 Apple 포함 방향, 명시적인 로그인 수단 연결·이메일만으로 자동 병합하지 않는 원칙을 따른다. Sonnet 5.5를 비교 기준으로 두고 같은 개선용 자료에서 Haiku 5.5와 품질·실제 비용을 비교한 뒤 기본 모델을 정한다. 공개 출시·Apple의 Android 경로·세션/구체 연동·최종 기본 모델·자동 분기는 계속 결정하며 상세 범위는 해당 댓글을 따른다.

[직접 인증·로그인 수단 관리와 Apple 기기 전환 범위](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517149326): 2026-10-30 Spring Boot 직접 인증과 재인증 후 로그인 수단 연결·해제, 마지막 수단 해제 전 대체 수단 확보, 다른 계정에 연결된 신원 추가 중단을 채택했다. Apple 단독 계정의 Android 접근은 현재 MVP 지원·검증 범위에서 제외하며, Google·카카오 공통과 공개 iOS의 Apple 방향은 유지한다. 상세 범위와 잔여 결정은 해당 댓글을 따른다.

[로그인 수단 해제 후 재로그인과 최근 열람 자료의 오프라인 읽기](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517223082): 2026-10-30 추천안을 채택했다. 해제한 수단으로 인증한 로그인 상태만 재로그인을 요구하고, 다른 수단의 로그인과 미전송 원본의 계정 귀속을 유지한다. 최근 열람 자료의 제목·썸네일·정리 내용을 임시 보관해 오프라인 읽기를 지원하며 전체 보관함의 오프라인 사용은 제외한다. 상세 범위와 인증·임시 보관의 잔여 결정은 해당 댓글을 따른다.

[로그아웃·재인증 시 임시 사본과 서버 원본 보존](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517318334): 2026-10-30 추천안을 채택했다. 명시적 로그아웃은 최근 열람용 임시 사본을 삭제하고, 재인증이 필요한 상태에서는 숨긴 뒤 같은 계정 재로그인 시 남은 사본을 다시 이용한다. 미전송 원본은 원래 계정에 보존하며 서버 원본은 사용자 자료/계정 삭제 전까지 유지한다. 용량·구체 정리와 구현 경계는 해당 댓글을 따른다.

[비공개 S3 저장 경계·로컬 SeaweedFS와 공유 요청 확인·전달](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517553038): 2026-10-30 추천안을 채택했다. 비공개 S3 호환 객체 저장과 로컬 SeaweedFS 우선 검증, 공유 페이지·첨부의 새 요청마다 현재 공개 허용을 확인하고 전달하는 구성을 따른다. 관리형 Amazon S3는 이후 운영 후보로 남기며 실제 호환·복구·전송 부하와 구체 버전·용량·공유 웹은 계속 확인한다.

[서버 용량 부족 시 전송 대기와 최근 열람용 임시 사본 정리](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517610531): 2026-10-30 추천안을 채택했다. 서버 용량 부족 시 기존 자료를 유지하고 새 원본은 기기에 보관해 전송 대기로 두며, 기기에도 공간이 없으면 저장 실패를 알린다. 최근 열람용 임시 사본은 마지막 열람이 오래된 순서로 정리하고 서버/미전송 원본은 유지한다. 용량·기간 수치와 실제 감지·재개·정리 검증은 남긴다.

[PostgreSQL 중심 재검색·후보 생성 기준안과 임베딩 비교 관문](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517817393): 2026-10-30 추천안을 채택했다. 분류·속성 필터와 이름·원문 검색을 기본으로 pg_trgm을 검증하고, 실제 개선용 자료의 누락·품질·비용·속도를 근거로 임베딩/pgvector 도입 여부를 비교한다. 후보 검색과 동일 대상 판단은 분리하며 상세 구현·한국어 품질·수치는 계속 확인한다.

[멀티모달 직접 추출과 판독 실패 시 전처리·OCR 비교](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517919442): 2026-10-30 추천안을 채택했다. 확보한 이미지·텍스트를 멀티모달 모델에 직접 전달하는 추출을 기본으로 하고, 실제 판독 실패가 확인되면 전처리 조정·OCR 추가 효과를 비교한다. 기존 모델 비교와 근거/동일 대상 판단의 구분을 유지하며 최종 모델·프롬프트·변환·호출 분할·실제 품질/비용은 계속 확인한다.

[Claude 조건부 웹 검색과 근거 수집·정리 결과 생성 분리](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518174617): 2026-10-30 추천안을 채택했다. 검색 없는 기본 추출과 기존 보완 조건에 따른 Claude 웹 검색, 검색 근거 수집/구조화 결과 생성의 단계 분리와 전체 작업의 검색 횟수·시간·누적 비용 한도를 따른다. 역이미지 검색은 별도 미채택 비교 후보이며 모델·도구 호환·실제 효과·구체 수치는 계속 확인한다.

[앱 관리 파일·SQLite 채택과 공유 웹 방식 검토 대기](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518398907): 2026-10-30 Q25를 채택했다. 원본은 앱 관리 파일 공간에, 계정 귀속·전송 대기·최근 열람 기록은 SQLite에 두고 Expo FileSystem·SQLite를 기본 경로로 삼는다. 실제 앱/확장 인계·동시 갱신·중간 종료는 검증한다. 당시 Q24는 설명을 위해 보류했으며, 이후 공유 웹의 필요성·방식과 기술은 아래 공유 웹 채택 합의로 결정했다.

[메신저 링크 수신용 공유 웹과 Spring Boot·Thymeleaf](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518501985): 2026-10-30 설명 후 Q24 추천안을 채택했다. 메신저 등으로 전달한 repick 링크를 설치·가입 없이 열어 선택 내용을 보는 작은 웹 화면을 Spring Boot·Thymeleaf로 제공한다. 기존 공개 버전·현재 공개 제약·새 페이지/첨부 요청 확인을 유지하며 실제 전달 경로·화면·버전·메신저/브라우저·운영 환경은 계속 확인한다.

[기기별 서버 세션·접근/회전 갱신 토큰과 SecureStore](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518575200): 2026-10-30 Q26 추천안을 채택했다. 기기별 서버 세션과 짧은 접근/회전 갱신 토큰으로 로그인을 유지하고 갱신 자격을 SecureStore에 보관한다. 통신 실패·접근 토큰 만료와 확인된 재인증 필요 상태를 구분하며 기존 임시 사본 숨김·원본 보호를 유지한다. 정확한 토큰 형식·수명·동시 갱신과 실제 폐기/인계 동작은 계속 확인한다.

[명시적 로그아웃 후 새 저장과 원본 전송 네트워크](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518662635): 2026-10-30 Q27·Q28 추천안을 채택했다. 명시적 로그아웃 후 새 저장은 재로그인 뒤 허용하고 기존 미전송 원본은 원래 계정에 유지한다. 원본 전송은 Wi-Fi·모바일 데이터 모두 기본 허용한다. 설정은 ‘모바일 데이터로도 원본 보내기’(기본 켜짐)로 표현하며, 끄면 Wi-Fi에서만 보낸다([2026-11-02 표현 정정](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6570944033)). 일시적 통신/갱신 대기와 로그아웃을 구분하며 실제 인계·네트워크 변경·재개는 검증한다.

[Expo 58·RN 0.88 개발 기준과 Android 7·iOS 16.4 지원 목표](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6518932207): 2026-10-30 Q29 추천안을 채택했다. 개발·검증 기준은 안정 Expo 58/대응 RN 0.88, 최소 지원 목표는 Android 7/API 24·iOS 16.4 이상이다. 정확한 패치·로그인/공유 확장·도구 준비·실제 빌드/기기 호환은 확인한다. 실제 비교 표본은 아직 준비 전이며 모델·품질·수치의 실측과 구분해 추적한다.

[계정 삭제와 AI 예산 소진 시 대기·재개](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516778663): 2026-10-30 추천안을 채택했다. 명시적 계정 삭제 시 로그인·공유 접근을 먼저 중단하고 서버 원본·자료·정리 결과를 삭제 처리하며 미전송 원본은 사전에 안내한다. AI 예산 소진 시 원본 저장을 유지하고 분석을 대기시키며 자원 회복 후 정해 둔 한도 안에서 순서대로 재개한다. 미전송 기기 원본의 최종 처리 범위는 아래 보완 합의로 정했으며 구체 정리·재개 수치는 계속 결정한다.

[계정 삭제 시 미전송 기기 원본의 처리](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516854579): 2026-10-30 추천안을 채택했다. 사전 안내와 취소 기회를 거쳐 계정 삭제를 최종 확인하면 해당 계정의 앱 관리 원본·전송 대기를 함께 삭제하고 다른 계정 자료·사진첩 사본은 유지한다. 오프라인 기기의 삭제 상태 확인과 정리·재전송 거절·늦은 결과 차단은 해당 댓글을 기준으로 구체화한다.

[선택형 사진첩 저장](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6516416510): 2026-10-30 앱에서 촬영한 사진은 앱 관리 원본 보관을 기본으로 하고 사진첩에는 필요할 때 별도 저장하기로 했다. 구체 권한·저장 실패/재시도는 후속 검토 대상이다.

[필터 표현과 디자인 시점의 진행 조정](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6490613228): 검색·필터 배치와 메뉴 위치는 Claude Design 등에서 시안을 만들 때 정할 수 있다. 자료·선택·실행의 동작 규칙을 우선 유지하며, 지금 특정 UI를 선택해야만 논의를 진행할 수 있는 것으로 취급하지 않는다. 실제 디자인 검토와 이 티켓의 완료는 별도로 남아 있다.

[보완용 새 사진·빈 대상 재접근·사진별 위치 활용의 진행 합의](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6490843138): 보완용 사진의 별도 자료 보관, 연결 자료가 없는 대상의 직접 열람과 재사용, 해당 사진에 한정한 위치 활용 선택을 정했다. 전체 화면·디자인 검토는 계속 진행 중이다.

[보완 처리·위치 해제 합의와 디자인 전달 인덱스](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6490947115): 지정 항목의 자동 보완 처리와 위치 사용 해제의 영향 범위를 합의했다. 현재 드러난 사용자 동작에 관한 추가 필수 질문은 없으며, 실제 시안의 상태·행동 대조와 구현 기준 디자인 확정을 남겨 화면 티켓은 열린 상태로 유지한다.

첫 MVP의 우선 결과는 사용자가 선택한 분류·재검색이다. 분야 제한 없는 제품 방향, 첫 사용자와 대표 재사용 상황, 개발 여건과 단계별 제출 준비 목표, MVP의 채택 기능·공통 흐름·완료 기준, 입력·정리·실패 처리와 연결 판단 정책, 다중 분류·목적별 묶음의 정리·제안 정책, 공유 페이지 규칙과 외부 지도 지원 범위는 위 결정 댓글을 기준으로 한다. 술·장소로 든 재사용·식별 사례가 전체 관심 정보의 목록을 뜻하지는 않는다. 공통 평가 계획과 판정 원칙, 기능별 평가 과제의 최종 통합은 위 평가 티켓의 결정 댓글로 확정했다. 자료·대상·근거와 연결·분류·묶음·공유·지도 상태를 표현하는 논리 구조는 위 데이터 구조 티켓의 최종 결정 댓글로 확정했다. 앱은 React Native와 Android·iOS 양쪽 지원 목표, 서버 기본 기술군은 Spring Boot·Python 분석 워커·PostgreSQL·RabbitMQ/outbox로 정했다. 앱은 Expo SDK 58·대응 RN 0.88의 자체 개발 빌드와 필요한 OS별 네이티브 구현, Android 7/API 24·iOS 16.4 이상의 최소 지원 목표, 로그인은 Google·카카오 공통과 공개 iOS의 Apple 포함 방향, Spring Boot 직접 인증과 명시적인 로그인 수단 연결·해제 정책, 기기별 서버 세션·접근/회전 갱신 토큰과 SecureStore 보관으로 구체화했으며, 서버 보관이 확인된 전송용 기기 사본은 정리 가능한 방향으로 정했다. 모델은 Sonnet 5.5 비교 기준과 Haiku 5.5 동일 자료 비교 후 선택하는 방식을 채택했다. 기본 추출은 확보한 이미지·텍스트의 멀티모달 직접 분석으로 하고 실제 판독 실패를 근거로 전처리·OCR 추가 효과를 비교한다. 조건부 외부 검색은 Claude 내장 웹 검색으로 시작하며 근거 수집과 구조화 결과 생성을 분리하고 전체 작업 한도를 둔다. 로그인 수단을 해제하면 해당 수단으로 인증한 로그인 상태만 재로그인을 요구하며 다른 수단의 로그인 상태와 미전송 원본의 계정 귀속을 유지한다. 최근 열람 자료의 제목·썸네일·정리 내용은 제한된 오프라인 읽기를 지원하며, 명시적 로그아웃 시 임시 사본 삭제와 재인증 필요 시 숨김을 구분한다. 명시적 로그아웃 후 새 저장은 재로그인 뒤 허용하고 원본 전송은 Wi-Fi·모바일 데이터 기본 허용과 ‘모바일 데이터로도 원본 보내기’ 설정(기본 켜짐, 끄면 Wi-Fi에서만 전송)을 제공한다. 서버 원본은 사용자 자료/계정 삭제 전까지 유지하고 용량 상한 수치는 별도로 정한다. 서버 용량 부족 시 새 원본은 기기 보관·전송 대기로 두고, 최근 열람용 임시 사본은 마지막 열람이 오래된 순서로 정리한다. 기기 저장은 Expo FileSystem의 앱 관리 파일과 SQLite의 계정/전송/열람 기록을 기본 경로로 채택했다. 원본·썸네일은 비공개 S3 호환 객체 저장과 로컬 SeaweedFS 우선 검증을 채택했으며, 공유 페이지·첨부의 새 요청마다 서버가 현재 공개 허용을 확인하고 전달한다. 링크 수신용 작은 공유 웹 화면은 Spring Boot·Thymeleaf로 제공한다. 내부 재검색·후보 찾기는 PostgreSQL의 분류·속성 필터와 이름·원문 검색을 기본으로 pg_trgm을 검증하고, 실제 누락과 추가 효과를 근거로 임베딩/pgvector 도입 여부를 비교한다. Apple 단독 계정의 Android 접근과 전체 보관함의 오프라인 사용은 현재 MVP 범위에서 제외했다. 화면 검토와 최소/최신 OS의 실제 호환·수신 구현·구체적인 분석 전처리/구조화 계약·검색 발동/중단과 연결 방법·내부 검색 구현·최종 기본 모델·인증 SDK/토큰 형식·수명·동시 갱신·원본/첨부 저장 계약과 권한·용량·공유 전달 경로·공유 웹 구현/캐시·수치·버전과 측정 환경은 후속 결정으로 남아 있다. 기존 Claude Max의 포함 자원을 우선 활용할 계획이며 공식 포함 조건·연동 경로는 조사했으며 실제 계정별 자원과 호출 적합성은 기술 선택에서 별도로 확인한다. 분류·검색·연결·목적 제안의 구체적인 방법·수치 기준·실제 성능과 지도 앱/웹의 실제 동작도 후속 결정과 검증이 필요하다. 본인의 경험이 다른 사람에게도 유효한지와 정리·대상 식별·동일 대상 연결·묶음 제안의 효용은 검증할 가설이다. 후기 축적과 맞춤 추천의 채택 여부는 아직 미정이며, 여러 분야의 관심 정보를 다루는 방향 자체는 후속 확장으로 미루지 않는다.

[모델·검색 비교에 쓸 개선용 원본과 정답 근거를 준비한다](https://github.com/Nebulaesthetic/repick/issues/30): 실제 표본은 아직 준비 전이다. 기존 평가 계획의 예비 개선용 24건과 추적 가능한 정답 근거를 준비하는 HITL 선행 작업으로 관리한다. 최종 모델·판독/검색 품질·수치의 선택은 이 근거를 기다리며, 독립적인 기술 계약 정리는 병행할 수 있다. 전체 120건을 지금 모두 요구하거나 새로운 표본 수를 추가한 것은 아니다.

현재 Map의 목적은 구현 명세를 작성할 수 있는 상태를 만드는 것이다. 최종 명세와 구현 티켓, 논문·발표 자료의 제작은 결정 내용을 바탕으로 후속 진행한다.
