# Claude Max 포함 API 자원과 분석·검색 연동 조건

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [Claude Max 포함 API 자원과 분석·검색 연동 조건을 조사한다](https://github.com/Nebulaesthetic/repick/issues/24)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

관련 결정: [연결 정확성과 재사용 효용의 평가 계획을 정한다 — 최종 통합](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6484485601)

상태: 공개 공식 문서 조사다. 개인 계정의 자격·연결·잔액·키·한도를 확인하지 않았으며, 로그인·크레딧 활성화·키 발급·유료 호출·가입·결제·제품 구현·실측을 수행하지 않았다. 아래 후보·권고는 모델·검색 공급자·수치 기준의 채택과 구분한다.

## 결론

**Claude Max 포함 API 자원을 먼저 활용한다는 기존 계획은 공식 문서로 뒷받침된다.** 현재 Max 5x에는 월 $100, Max 20x에는 월 $200의 Claude API 크레딧이 포함된다. 구독 앱의 사용 한도와 Console API 자원은 별개지만, “Max에는 API 크레딧이 없다”는 과거 일반론을 현재 조건에 적용하면 안 된다. 사용자가 말한 월 $100 구독이 실제로 Max 5x인지와 수령 상태는 계정에서 확인할 사실이다. [공식 크레딧 안내](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), [공식 구독/API 결제 구분](https://support.claude.com/en/articles/9876003-i-have-a-paid-claude-subscription-pro-max-team-or-enterprise-plans-why-is-claude-api-usage-billed-separately-from-my-paid-claude-plan)

**설계 권고:** Python 워커에서 Console 조직의 서버용 API 인증으로 Messages API를 호출하는 경로를 기준 후보로 삼는다. 기본 이미지·텍스트 분석과 조건부 웹 검색을 분리하고, 검색의 인용 근거를 확보한 뒤 구조화 결과에 연결한다. 구독 앱 로그인 세션을 제품 API 인증으로 대체하거나 제품 안에 Claude Code 실행을 필수 도입할 이유는 이번 요구에서 확인하지 못했다. 근거가 되는 API 기능과 제약은 아래에 구분한다.

## 크레딧의 제공·연결·만료

| 항목 | 현재 공식 조건 |
| --- | --- |
| 대상·금액 | 유효한 Max 5x $100/월, Max 20x $200/월. 신규 가입자는 대상 플랜 유지 7일 후 수령할 수 있다. 모바일 구독도 대상이며 웹에서 연결한다. |
| 연결 주체 | Max 구독 본인과 Console 조직의 Owner·Admin·Billing 역할이 필요하다. |
| 연결 경로 | Claude 웹의 Settings → Billing → API credits에서 Console 조직을 선택하고 프로그램 조건에 동의해 연결한다. 크레딧은 Console Billing의 Promotional credits에 표시된다. |
| 조직 관계 | 플랜 하나와 Console 조직 하나를 연결한다. 사용자가 연결 조직을 직접 바꿀 수 없으며 변경은 지원 문의 대상이다. |
| 지급·만료 | 결제 주기별 지급, 해당 주기말 만료, 이월 없음. 연결 조직의 API 키·워크스페이스가 잔액을 공유한다. |
| 지급을 위한 결제수단 | Claude Platform에 별도 결제수단을 추가할 필요가 없다고 안내한다. |

근거: [Claude Platform — API credits for subscribers](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers). 금액은 USD의 API 사용 자원이며 추가 현금 지출이나 평가 예산으로 환산한 기록이 아니다.

포함 크레딧은 Claude API·Playground·Managed Agents·Agent SDK에 사용 가능하고, Claude 앱의 추가 사용·대화형 Claude Code에는 적용되지 않는다. API 키로 직접 실행한 Agent SDK/`claude -p`와 구독 플랜으로 인증한 실행도 구분한다. Bedrock·Vertex/다른 클라우드 경로의 결제에 포함 크레딧을 적용한다고 가정하지 않는다. [공식 포함 범위와 인증별 구분](https://support.claude.com/en/articles/17154008-monthly-api-credits-for-max-and-team-plans)

포함 크레딧이 먼저 소모되며, 소진 후 구매 잔액이 있으면 계속 사용한다. 자동 충전은 구매 잔액을 기준으로 작동하므로 포함 잔액이 남아 있어도 구매 잔액 조건에 따라 충전될 수 있다. 다른 잔액이 없다면 요청이 중단된다. 따라서 포함 크레딧 사용을 자동으로 “추가 지출이 생기지 않는 설정”과 동일시하지 않는다. [공식 적용·소진 규칙](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers), [공식 API 결제 안내](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage)

## Python 분석 워커의 공식 경로

Claude API는 `api.anthropic.com`의 REST API이며 Console API 키 또는 구성한 Workload Identity Federation으로 인증한다. Messages·Token Counting·Models·Files 등의 API와 Python SDK 경로가 있다. **설계 권고:** 현재 로컬 우선 구성에서는 Console API 키를 사용하는 서버 측 Python SDK 경로를 우선 검토하고, 키는 모바일 앱·공유 페이지·일반 로그에 포함하지 않는다. 인증 방식의 실제 설정은 아직 하지 않았다. [공식 API 개요](https://platform.claude.com/docs/en/api/overview)

| repick 요구 | 문서상 경로와 경계 |
| --- | --- |
| 이미지·텍스트 분석 | Messages에 이미지와 텍스트 content block을 함께 보낸다. 이미지 source는 base64·URL·Files API의 file_id 경로가 있다. 이는 이미지 속 대상의 정확한 식별 성능을 보장하지 않는다. |
| 입력 이미지 준비 | JPEG·PNG·GIF·WebP를 지원하며 애니메이션은 첫 프레임만 사용한다. HEIC 같은 원본은 필요한 분석용 변환을 별도로 검토하되 보관한 원본과 구분한다. |
| 크기와 비용 | API 이미지당 base64 기준 10MB, 최대 8000×8000px 등 공급자 제한이 있다. 이미지가 visual token을 소비하며 해상도·변환에 따라 비용과 판독 내용이 달라진다. 공급자 최대치를 repick 입력 상한으로 그대로 채택하지 않는다. |

근거: [공식 Vision 문서](https://platform.claude.com/docs/en/build-with-claude/vision). 실제 촬영·캡처의 글자·복수 대상·반사·단서 누락은 기존 개선용 표본으로 확인해야 한다. 이번 조사에서 별도 OCR 제품의 필요성이나 생략을 확정하지 않는다.

## 구조화 결과와 근거의 경계

Messages의 JSON outputs는 `output_config.format`에 schema를 지정하며 Python SDK의 Pydantic 파싱 경로가 문서화돼 있다. schema 적합성은 대상 식별의 사실 정확성·자료 근거의 일치를 뜻하지 않는다. `refusal`이나 `max_tokens`에서는 정상 JSON 결과로 처리할 수 없는 출력이 생길 수 있어 stop reason과 내용 검증이 필요하다. [공식 Structured outputs](https://platform.claude.com/docs/en/build-with-claude/structured-outputs)

**중요한 조합 제약:** citations와 JSON outputs는 같은 요청에서 호환되지 않으며, citations를 활성화하고 `output_config.format`을 지정하면 400이 반환된다. 따라서 검색 인용문과 엄격한 JSON 결과를 한 응답에서 동시에 얻는 구성을 당연하게 전제하지 않는다. [공식 feature compatibility](https://platform.claude.com/docs/en/build-with-claude/structured-outputs#feature-compatibility)

**설계 권고:** 검색 호출에서 URL·제목·인용 등 실제 결과와 식별자를 수집하고, 별도 구조화 단계에서는 그 근거 식별자만 참조하게 한다. 반환한 근거 식별자가 실제 입력/검색 결과에 있는지 워커·API에서 검사한다. 사용자 수정·현재 연결·공개 상태를 적용하는 책임은 기존 합의대로 핵심 API에 둔다. 이는 권고이며 구체 schema·호출 분할·캐시 정책을 채택한 기록은 아니다.

## 조건부 검색 보완

Claude의 web search는 Messages의 서버 도구로 제공된다. 도구를 넣으면 모델이 필요성을 판단해 한 요청 안에서도 검색을 반복할 수 있으며 `max_uses`로 호출 수를 제한할 수 있다. 기본 검색 `web_search_20250305`와 동적 필터링 등이 있는 후속 버전은 같은 설정으로 취급하지 않는다. 선정 모델의 Models API capability로 web search 지원을 확인할 수 있다. [공식 Web search tool](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool)

검색 결과에는 출처와 인용 정보가 포함된다. 검색 도구 실패가 HTTP 200 안의 오류 block으로 올 수 있으므로 응답 상태만으로 검색 성공을 판정하지 않는다. `pause_turn`은 후속 요청으로 계속할 수 있는 상태이며 완료·무제한 자동 반복과 구분한다. [공식 검색 응답·오류·계속 처리](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#errors)

**설계 권고:** 입력 분석 A에는 검색 도구를 주지 않고, 단서 부족·충돌 같은 채택된 정책을 만족할 때 보완 단계 B에 제한된 검색을 허용한다. 전체 job/attempt의 호출·시간·예산 한도도 따로 둔다. `max_uses` 하나는 재시도·다단계 작업 전체의 누적 한도를 대신하지 않는다. 임계값·검색 횟수·재시도 횟수는 개선용 점검 후 검증 전에 고정한다.

이 도구는 쿼리 기반 웹 검색 경로다. 이미지 입력을 해석해 텍스트 질의를 만들 수 있다는 것과, 원본 이미지를 업로드해 유사 이미지·등장 웹페이지를 찾는 역이미지 검색은 다르다. **조사 판단:** Claude web search 문서만으로 Google Web Detection 같은 이미지 기반 웹 탐색을 대체한다고 주장할 근거는 없다. 기존 [검색 보완 조사](search-assisted-identification.md)의 기능 구분을 유지한다.

## 현재 모델·요금의 검토 후보

공식 모델 목록과 가격표는 다음을 안내한다. 실제 계정에서 사용할 수 있는 모델은 실행 전 Models/Console에서 확인해야 한다. 수치는 조회 시점의 기본 USD 요금이며 캐시·추론·배치·도구 등의 추가 조건을 포함한 건당 실측 비용이 아니다. [공식 모델 개요](https://platform.claude.com/docs/en/models/overview), [공식 가격표](https://platform.claude.com/docs/en/about-claude/pricing)

| 후보 | 입력 / 출력 100만 토큰 기본 단가 | 설계상 검토 역할 |
| --- | --- | --- |
| Sonnet 5.5 (`claude-sonnet-5-5`) | $2 / $10 | 첫 이미지·텍스트 정리/식별의 기본 검증 후보. |
| Haiku 5.5 (`claude-haiku-5-5`) | 입력 100k 이하 프롬프트 $0.10 / $0.50; 초과 시 $0.50 / $2.50 | 같은 과제로 비용·실패·정확성을 비교할 저비용 후보. |
| Opus 5.5 (`claude-opus-5-5`) | $4 / $20 | 개선용 점검에서 복잡한 사례의 차이를 확인할 대안. 전건 사용을 전제하지 않는다. |

**권고:** Sonnet 5.5를 기본 후보로 삼고 Haiku와 필요할 때 비교한다. 모델을 다단계로 자동 교체하는 구성을 지금 의무화하지 않는다. 저렴한 단가나 공급자의 모델 설명만으로 repick의 품질·응답 속도가 충분하다고 판단하지 않는다. exact model ID·SDK/API 버전·프롬프트·입력 변환·도구 버전은 실제 호환 확인 후 고정한다.

web search는 **1,000검색당 $10와 토큰 비용**이 붙으며, 반환 결과 수가 아니라 검색 수행 수로 계산한다. 반복 질의·후속 턴의 검색 내용도 토큰 비용에 영향을 준다. 별도 검색 공급자의 API는 Claude 포함 크레딧으로 결제되는 것으로 보지 않는다. [공식 검색 요금](https://platform.claude.com/docs/en/agents-and-tools/tool-use/web-search-tool#usage-and-pricing)

## 호출 제한·비용 제어

API에는 조직/워크스페이스의 spend limit과 모델별 RPM·입력/출력 토큰 제한이 있다. 잔액이 있어도 rate limit에 도달할 수 있으며 Console에서 현재 tier·한도를 확인한다. 429의 `retry-after`가 있으면 해당 대기 조건을 따른다. 월간 한도 소진과 단기 rate limit은 복구 시점이 다르다. [공식 Rate limits](https://platform.claude.com/docs/en/api/rate-limits)

**설계 권고:** 워커의 제한 동시 실행과 재시도·검색 횟수/시간/예상 비용 상한을 두고, job/attempt별 모델·입력 변환·토큰·검색 수·오류·request ID·시간을 기록한다. 응답 유실 뒤 재호출의 중복 과금을 방지할 exactly-once 보장은 이번 조사로 얻지 못했다. 공급자도 성공 중인 요청에서 클라이언트가 끊기거나 timeout해도 과금될 수 있다고 안내한다. [공식 API 결제 안내](https://support.claude.com/en/articles/8977456-how-do-i-pay-for-my-claude-api-usage)

기존 예산 원칙은 유지한다. 구독료·포함 크레딧 사용량·추가 현금 지출을 분리하고, **30,000원은 추가 유료 API 지출 상한이며 필수 지출이 아니다.** 포함 자원이 있더라도 실제 요청 수·토큰·검색·실패·처리 시간을 기록한다. 단가만으로 120건 전체 평가 비용이나 처리 용량을 보장하지 않는다.

## 개인 계정에서 나중에 확인할 항목

아래는 공개 문서 조사로 확정할 수 없는 사실이다. **API 키 값·세션 토큰·결제수단을 채팅에 제공할 필요는 없다.** 이 조사는 계정을 열거나 설정을 변경하지 않았다.

1. 실제 Max 등급, 대상 플랜 유지 기간과 API credits 항목 노출 여부.
2. 연결할 Console 조직과 본인의 역할, 기존 연결 여부. 조직 연결 변경은 지원 문의가 필요하므로 작업할 조직을 확인한다.
3. Promotional credits의 지급 여부·현재 잔액·해당 결제 주기 만료일.
4. 구매 크레딧·자동 충전·청구형 계약 등 포함 크레딧 외 지출이 생길 수 있는 현재 설정.
5. API 키를 생성·보관할 수 있는 권한과 서버용 비밀 설정 경로. 키 값 자체는 수집하지 않는다.
6. Console의 조직/워크스페이스 spend limit·rate limit, 선정 모델·검색 사용 가능 여부.

공개 문서상 포함 크레딧의 존재는 확인했으나 실제 계정 준비 완료는 미확인이다. 해당 준비를 확인한 뒤 별도 소규모 호출로 인증·이미지 형식·검색·구조화 조합·실제 비용을 시험할 수 있다. 이번 조사에서 호출 시험·모델 채택·본 평가를 수행한 것으로 기록하지 않는다.
