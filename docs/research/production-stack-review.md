# 권장 서버 스택의 운영 적합성과 확장 한계 재검토

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [권장 서버 스택의 운영 적합성과 확장 한계를 재검토한다](https://github.com/Nebulaesthetic/repick/issues/22)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

상태: 공식 문서·프로젝트 자료에 대한 조사다. 설치·제품 구현·실제 모델/API 호출·성능/장애 실험·배포·계정 변경을 하지 않았다. 문서화된 기능과 repick에 대한 설계 판단·추천을 구분한다. 이 노트는 기술군의 재검토 근거이며 최종 채택 기록은 후속 결정 티켓에 남긴다. 현행 문서와 지원표는 나중에 바뀔 수 있다.

## 결론: 기술군 추천을 유지하되 보장하는 범위를 명확히 한다

**권고는 Spring Boot 기반 모듈형 API + 별도 Python 분석 worker + PostgreSQL + RabbitMQ/outbox를 유지한다.** 현재 repick이 요구하는 업무 트랜잭션·사용자 수정 보호·비동기 분석·작업 복구와 관측을 구성할 수 있고, API와 분석 처리를 독립적으로 늘리는 경로가 있다. 현행 안정 문서·지원 계열과 운영 기능도 확인했다.

이것은 모든 조건에서의 절대적 최선이나 특정 사용자 수·RPS·처리 시간의 보장이라는 결론은 아니다. 처리 부하와 공급자 한도를 측정하지 않아 실제 용량을 정할 수 없다. 추천의 근거는 유행이나 구성요소 수가 아니라 아래의 책임 분리·운영 기능·대안 전환 조건이다.

다음 두 전제는 보완한다.

- **Python은 AI 호출에 필수인 언어가 아니다.** 분석·전처리·후보 비교·평가 코드를 API의 업무 처리와 다른 실행환경으로 관리하려는 선택이다. 외부 HTTP API 호출과 단순 변환만 남는다면 Java/TypeScript worker도 대안이다.
- **worker에 FastAPI 서버를 추가하지 않는다.** 우선 worker는 큐를 소비하고 결과를 지속 인계하는 실행 프로그램이다. 별도의 HTTP 추론 제공이 필요한 요구가 생겼을 때 서버를 검토한다. FastAPI는 API 자체를 Python으로 구성하는 대안과 구분한다.

## 현재 안정·지원 상태의 확인 범위

| 기술 | 공식 확인 | repick에서의 해석 |
| --- | --- | --- |
| Spring Boot | 프로젝트·현행 문서는 4.1.2를 표시한다. 요구사항 페이지는 Stable과 4.2.0-RC1 Preview·Snapshot을 구분한다. 4.1.2는 Java 17 이상~27, Spring Framework 7.0.10 이상을 명시한다. | 현행 안정 계열을 출발점으로 삼을 수 있다. 메뉴에 과거 버전이 Stable로 남아 있다는 사실을 모든 계열이 현재 커뮤니티 지원 중이라는 뜻으로 쓰지 않는다. 실제 패치·JDK·라이브러리 조합은 구현 시작 시 고정한다. |
| PostgreSQL | 공식 정책은 major 5년 지원이다. 지원표는 18을 지원 중이며 종료일 2030-11-14로 표시한다. 현행 문서에서 19는 development/RC로 표시된다. | 관계형 DB로 계속 유지할 근거가 있다. RC를 최신이라는 이유로 기본 선택하지 않는다. |
| RabbitMQ | 릴리스 표는 4.4.0의 출시 2026-10-20, community 지원 종료 2027-07-31을 표시한다. 장기 commercial 지원은 유효한 유료 지원 자격을 전제로 한다. | 커뮤니티 지원 계열과 업데이트 계획이 필요하다. 무료 사용만으로 장기 유료 지원 자격까지 있다고 기록하지 않는다. |
| Python | 공식 상태표에서 3.15·3.14는 bugfix, 3.13은 security 단계다. | 분석 의존성·SDK의 실제 호환 범위와 함께 선택한다. 가장 새 버전을 자동 채택하지 않는다. |
| NestJS·FastAPI·Go 대안 | NestJS 공식 릴리스와 FastAPI 릴리스 노트에서 최근 유지보수를 확인했다. Go 공식 이력은 1.27·1.26 계열과 두 개 후속 major가 나오기 전까지의 지원 정책을 설명한다. | 대안을 오래된 기술이나 운영 불가능한 선택으로 배제하지 않는다. NestJS/FastAPI의 최근 릴리스 확인을 별도의 고정 LTS 계약으로 해석하지 않는다. |

근거: [Spring Boot 프로젝트](https://spring.io/projects/spring-boot/), [System Requirements](https://docs.spring.io/spring-boot/system-requirements.html), [Spring 지원 안내](https://enterprise.spring.io/), [PostgreSQL Versioning Policy](https://www.postgresql.org/support/versioning/), [RabbitMQ Release Information](https://www.rabbitmq.com/release-information), [Python versions](https://devguide.python.org/versions/), [NestJS releases](https://github.com/nestjs/nest/releases), [FastAPI release notes](https://fastapi.tiangolo.com/release-notes/), [Go Release History](https://go.dev/doc/devel/release).

Spring Enterprise 안내는 상용 지원의 별도 존재를 확인하는 근거이지 이 프로젝트가 구매했거나 그 기간을 보장받는다는 근거가 아니다. 이번 조사에서는 대안 전체의 모든 패치·전이 의존성 지원표를 고정하지 않았다.

## Spring 권고를 유지하는 구체 근거와 대안

Spring Boot에는 Actuator health·readiness/liveness, Micrometer 기반 metrics·tracing, Prometheus 출력, OpenTelemetry/OTLP 연계, graceful shutdown을 구성할 공식 경로가 있다. graceful shutdown은 진행 요청을 마칠 유예와 새 요청 거절을 다룬다. 별도 시스템과의 작업 인계나 강제 종료의 복구까지 대신하지는 않는다. [Endpoints](https://docs.spring.io/spring-boot/reference/actuator/endpoints.html), [Metrics](https://docs.spring.io/spring-boot/reference/actuator/metrics.html), [Tracing](https://docs.spring.io/spring-boot/reference/actuator/tracing.html), [Graceful Shutdown](https://docs.spring.io/spring-boot/reference/web/graceful-shutdown.html)

Spring Modulith는 모듈 수준 순환, 공개 API 밖의 내부 접근, 선언한 허용 의존성 위반을 검사할 수 있다. 이는 자료·대상/연결·정리/묶음·공유 등 업무 경계를 한 API 안에서 유지할 선택 근거다. 도구를 설치했다는 사실만으로 올바른 업무 경계나 정합성이 입증되지는 않는다. [Verifying Application Module Structure](https://docs.spring.io/spring-modulith/reference/verification.html)

| 대안 | 바꿀 실질적인 이유 | 바꾸기 전에 확인할 것 |
| --- | --- | --- |
| NestJS API | React Native와 API의 TypeScript 중심 계약·운영을 우선하고 팀이 그 이점을 택할 때. 모듈·DI·검증·트랜잭션 적용을 구성할 수 있다. | Node의 event loop를 긴 CPU 계산으로 막지 않는 경계가 필요하다. Fastify adapter도 선택 가능하지만 plugin·middleware 호환이 달라진다. 단일 HTTP benchmark가 전체 저장/AI 처리 우월성을 뜻하지 않는다. |
| FastAPI API + Python worker | 분석 모델·검증 형식·평가 코드와 API의 공통화 이득이 별도 JVM 업무 계층의 이점보다 클 때. | router 분리·별도 worker는 계속 유지할 수 있다. 다중 프로세스는 메모리를 보통 공유하지 않으므로 모델/큰 파일을 각 프로세스에 올리는 비용을 측정한다. |
| Go API 또는 worker | 프로파일 결과 API/작업 처리 CPU·메모리·배포 자원이 주요 병목이고 Go로 바꿀 실측 근거가 있거나, 표준 라이브러리 중심 구성 자체를 목표로 할 때. | `net/http`의 서버·graceful shutdown과 공식 진단 도구는 있다. 업무 모듈·인증·트랜잭션·메시지·관측의 조합도 직접 선택해야 한다. Go로 바꾸어 DB 잠금·외부 모델 지연·요금이 자동 개선되지는 않는다. |

근거: [NestJS Modules](https://docs.nestjs.com/modules), [HTTP adapters](https://docs.nestjs.com/techniques/performance), [Node.js event loop](https://nodejs.org/learn/asynchronous-work/dont-block-the-event-loop), [FastAPI Deployment Concepts](https://fastapi.tiangolo.com/deployment/concepts/), [Go net/http](https://pkg.go.dev/net/http), [Go Diagnostics](https://go.dev/doc/diagnostics).

**설계 판단:** 현재 요구는 동기 업무 변경의 관계·근거·공개 제약이 복잡하고 분석을 별도 처리한다. 이 조건에서 Spring의 명시적 업무/트랜잭션 경계와 운영 연계를 선택할 이유는 유지된다. 현재 자료로 NestJS·FastAPI·Go보다 실제 응답이 빠르다고 결론 낼 수는 없다. 쉬운 구현·기존 숙련도는 이번 권고의 결정적 전제가 아니다.

## Python 분리의 이유·비용·폐기 조건

분석 경계에서는 입력 분석, 조건부 검색, 후보 비교, 방법/설정 버전 기록과 반복 평가를 수행한다. **설계 판단으로**, 이 파이프라인과 전처리·실험 코드를 Python 실행환경에 모으면 업무 API와 별도로 배포·중단·동시성·의존성을 조정할 수 있다. CPU/GPU 처리가 실제로 들어간다면 그 자원을 분리하는 경계로도 쓸 수 있다. 해당 로컬 모델·OCR·임베딩 도입을 이번에 자동 채택하는 것은 아니다.

반대근거도 있다. Anthropic은 Python뿐 아니라 TypeScript·Java·Go 등의 공식 client SDK를 제공한다. 따라서 외부 모델 호출만 한다는 이유로 Python이 필수라는 설명은 틀리다. 언어 분리는 작업/결과 schema·버전 호환·trace 전파·배포 환경과 중복 적용 제어의 비용을 추가한다. 공통 로직 재사용이 없다면 Java/TypeScript worker로 통일할 대안을 남긴다. [Claude client SDKs](https://platform.claude.com/docs/en/cli-sdks-libraries/overview)

Python `asyncio.to_thread()`도 일반적으로 blocking I/O를 event loop에서 분리하는 용도이며 CPU 병렬성에는 GIL 해제 확장·실행환경 등의 조건이 있다. 비동기 함수·worker 수를 늘리기만 하면 전처리 CPU·모델 메모리가 해결된다고 가정하지 않는다. [Python Coroutines and Tasks](https://docs.python.org/3/library/asyncio-task.html)

**권고:** Python worker를 분석·평가 경계의 구현 언어로 유지하되, 별도 FastAPI inference server·agent framework·Celery를 필수 구성으로 붙이지 않는다. 범용 AMQP 계약으로 시작하는 추천을 유지한다. Celery를 채택할 때는 자체 task protocol과 acknowledgement·종료 동작을 별도로 검토한다. [RabbitMQ Python Work Queues](https://www.rabbitmq.com/tutorials/tutorial-two-python), [Celery Message Protocol](https://docs.celeryq.dev/en/stable/internals/protocol.html), [Celery Tasks](https://docs.celeryq.dev/en/stable/userguide/tasks.html)

## 작업 전달: RabbitMQ·DB queue·Kafka의 재비교

| 경로 | 현 요구에 맞는 점 | 바꿀 조건·남는 부담 |
| --- | --- | --- |
| RabbitMQ + DB outbox | 작업 분배와 소비량 제어·전달 확인·재전달을 업무 DB와 다른 처리 경계로 표현한다. 실패·재시도·결과 적용을 나누어 검증하려는 현재 방향과 맞는다. | broker 운영·업데이트·저장·복제를 책임진다. outbox 전달기와 consumer 중복 방지도 필요하다. 운영 부담 최소화가 더 중요하고 작업이 단순하면 DB queue를 다시 비교한다. |
| PostgreSQL 작업 테이블 | 업무와 작업 생성을 같은 DB 트랜잭션에 넣는다. `SKIP LOCKED`는 공식적으로 queue-like table 소비자의 경합 회피에 사용할 수 있다. 별도 worker는 유지된다. | claim/lease·종료 후 회수·재시도·관측을 앱이 설계한다. 작업 갱신과 업무 조회/쓰기의 DB 자원 경합을 측정한다. 작은 규모라는 이유만으로 충분하다는 성능 결과는 없다. |
| Kafka 계열 로그·stream | 장기 이벤트 보관, 여러 독립 소비자의 replay, stream processing이 핵심 요구일 때 강한 대안이다. | 현재는 개별 AI 작업의 분배·실패·복구가 중심이며 독립 replay의 구체 필요가 정해지지 않았다. 최신 Kafka Share Consumer는 개별 ack·시간제 lock과 공유 분배도 제공하므로 “Kafka는 작업 큐가 불가능하다”는 이유로 배제하지 않는다. 기능의 존재만으로 현재 구조를 바꿀 이유가 생기는 것은 아니다. |

근거: [RabbitMQ confirms](https://www.rabbitmq.com/docs/confirms), [PostgreSQL SELECT](https://www.postgresql.org/docs/current/sql-select.html), [Kafka introduction](https://kafka.apache.org/44/getting-started/introduction/), [Kafka Share Consumer](https://kafka.apache.org/44/design/design/#the-share-consumer). Kafka의 두 페이지는 병렬 반대검토에서 확인한 공식 근거를 반영했다. 본 조사 도구의 직접 재조회에서는 접근 오류가 발생했으므로 Kafka 최종 도입 판단 시 해당 버전·client 지원을 다시 대조한다.

publisher confirm은 broker 인수를, consumer ack는 소비자의 처리를 확인하며 서로 독립적이다. 라우팅되지 않은 발행도 confirm될 수 있어 필요한 경우 mandatory/return 처리를 해야 한다. confirm 유실·재전송·미ack 재전달은 중복을 만들 수 있다. [RabbitMQ Confirms](https://www.rabbitmq.com/docs/confirms), [Reliability](https://www.rabbitmq.com/docs/reliability)

outbox의 원자성은 업무 기록과 발행할 기록을 같은 DB 트랜잭션에 두는 범위다. 발행 후 상태 기록 전 종료의 중복과 외부 AI 호출 뒤 결과 기록 전 종료의 재호출은 남는다. 외부 AI 과금까지 exactly-once가 되지 않는다. Spring AMQP의 Rabbit transaction manager는 DB와 Rabbit을 공유하는 XA를 제공하지 않는다. [Transactional outbox](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html), [Spring AMQP Transactions](https://docs.spring.io/spring-amqp/reference/amqp/transactions.html)

**권고:** 작업 복구·부하 제어를 독립적으로 다루려는 현재 요구에서 RabbitMQ/outbox를 유지한다. Kafka는 replay/stream 요구가 실제로 커질 때, DB queue는 별도 broker의 비용에 비해 기능 이득이 작다고 관측될 때 재검토한다. 중복 방지와 결과 조건부 적용은 어느 경로에서도 생략하지 않는다.

## 확장 경로와 병목은 계층별로 다르다

다음 표는 **설계·운영 제안**이며 실측 결과가 아니다.

| 계층 | 확장·개선 경로 | 우선 관측할 병목·한계 |
| --- | --- | --- |
| 핵심 API | 공유 영속 상태와 일관된 권한 검사 위에서 API 인스턴스를 늘린다. 긴 분석을 요청 스레드/이벤트 루프에서 분리한다. | CPU·메모리·동시 요청·응답 p95, DB connection 대기, 큰 원본 전송. 인스턴스 내 상태에 의존하면 증설 전에 그 상태의 소유/공유를 정해야 한다. |
| 분석 worker | 작업 종류·자원에 따라 worker 수와 동시성을 독립 조정한다. 오래 걸리는 작업과 짧은 작업의 경합을 필요 시 분리한다. | 처리 시간 분포·오래된 대기 작업·재시도·외부 API 대기·프로세스 메모리·CPU/GPU. worker가 늘면 공급자 quota와 예산도 늘어난다고 보지 않는다. |
| broker | 소비 prefetch·동시성·작업 크기와 필요 시 workload별 queue 분리를 조정한다. | queue별 backlog/age·발행 confirm 지연·디스크·복제·hot queue. RabbitMQ 단일 queue replica의 hot path에는 단일 CPU core 제약이 있어 worker 증가만으로 선형 확장하지 않는다. |
| PostgreSQL | 실제 query plan·색인·필요 데이터량·트랜잭션 길이·connection pool을 개선한 뒤 자원·읽기 복제·적절한 partition을 검토한다. | 느린 조회·잠금·쓰기/WAL·I/O·connection. API와 worker 각각의 pool을 합산해야 한다. 읽기 복제는 쓰기 병목이나 공개 철회의 최신성을 자동 해결하지 않는다. |
| 원본/첨부·검색 | 원본 파일 보관/전송을 DB 메타데이터와 구분하고 크기·썸네일·접근/철회를 설계한다. 후보 검색은 정확도·지연 측정 뒤 색인/벡터/별도 검색을 비교한다. | 큰 파일 I/O·저장량·전송비용·cache, 검색 누락/조건 오류·색인 갱신비용. 서비스를 미리 늘리는 것이 해답이라는 근거는 없다. |

RabbitMQ queue의 단일 core 경로 근거: [Queues — CPU utilisation](https://www.rabbitmq.com/docs/queues#cpu-utilisation-and-parallelism-considerations). PostgreSQL은 connection 수를 높이면 그 값에 따라 공유 메모리 등 자원도 늘어난다고 명시한다. 색인은 조회를 돕지만 갱신 비용도 있고, EXPLAIN은 실제 계획을 살피는 도구다. [Connections](https://www.postgresql.org/docs/current/runtime-config-connection.html), [Indexes introduction](https://www.postgresql.org/docs/current/indexes-intro.html), [Using EXPLAIN](https://www.postgresql.org/docs/current/using-explain.html)

hot standby는 read-only이며 primary와 replica 사이의 지연/충돌을 고려해야 한다. **설계 해석으로**, 즉시 중단해야 하는 공유 링크/첨부의 유효성을 지연된 복제본만 보고 판정하면 안 된다. 캐시·읽기 경로와 최신 제약 적용의 일관성을 별도 결정한다. [Hot Standby](https://www.postgresql.org/docs/current/hot-standby.html)

색인·읽기 복제·partition을 추가하는 것을 쓰기의 무제한 수평 확장으로 설명하지 않는다. partition은 자료 접근과 pruning에 맞아야 하며 불필요하게 많은 partition은 planning·메모리 비용을 늘릴 수 있다. 규모가 커지면 업무별 쓰기 경합·보존·분할 기준을 다시 측정한다. [Table Partitioning](https://www.postgresql.org/docs/current/ddl-partitioning.html)

Claude 공식 API 문서는 request·token 등의 rate limit과 제한 오류를 설명한다. 실제 사용자 조직의 한도·잔액·포함 자원은 확인하지 않았다. **설계 해석으로**, 전역/모델별 실행량·예산을 제한하고 지연·retry-after·재시도 비용을 관리해야 한다. broker의 흐름 제어나 worker 증설만으로 제품의 예산·공급자 할당량을 보호하지 못한다. [Claude Rate Limits](https://platform.claude.com/docs/en/api/rate-limits)

## 로컬 실행·다중 인스턴스·고가용성을 구분한다

현재 선택은 한 PC에서 서버 프로그램을 실행하고 Simulator/Emulator로 먼저 확인하는 것이다. 이 구성에서 메시지·트랜잭션·종료·재시도 정책을 검증할 수는 있지만 PC·디스크가 공통 장애점이다. 같은 PC에서 여러 프로세스/컨테이너를 띄워도 host 장애를 제거하지는 않는다.

RabbitMQ quorum queue는 다수 멤버의 합의를 사용한다. 공식 표에서도 한 노드는 노드 장애를 허용하지 않으며, 세 노드에서 한 노드 실패를 견디는 구성을 설명한다. 이는 독립 장애 영역·디스크·연결 등 운영 조건을 갖춘 배포에서의 설명이다. 로컬 단일 broker를 quorum 형식으로 선언했다고 고가용성이 되는 것은 아니다. [Quorum Queues](https://www.rabbitmq.com/docs/quorum-queues)

PostgreSQL도 복제·장애 전환·백업은 별도 운영 주제다. API나 worker 인스턴스를 늘리는 것과 DB/broker/첨부 저장의 가용성은 다르다. 최종 외부 배포의 replica 수·장애 전환·백업/복원 목표는 대상 인프라와 요구 가용성이 정해질 때 구체화한다. 현재 작업을 그 배포부터 시작하는 것으로 확대하지 않는다. [PostgreSQL High Availability](https://www.postgresql.org/docs/current/high-availability.html)

## 현업 수준을 위해 반드시 설계·검증할 조건

아래는 **필수 설계·확인 제안**이며 구현·시험을 완료한 기록이 아니다.

1. **권한과 업무 변경 소유:** 보관함 범위·업무 모듈·트랜잭션 경계를 정한다. worker가 현재 연결·사용자 수정·공개 내용을 임의 갱신하지 않고 한 적용 경계에서 검사하는 추천을 유지한다.
2. **지속 보관·전달 계약:** 원본 수신/보관, DB 작업 생성, outbox 발행, worker 완료, 결과 보관·적용을 구분한다. 파일 저장과 DB 변경 사이의 중단도 복구한다. 중복 요청의 동일 내용/상이한 내용·만료·보존 규칙을 둔다.
3. **늦은 결과 보호:** 작업·자료·항목·근거·사용자 결정/위치 선택의 기준 버전을 검사한다. 연결 정정·사진 위치 해제·공유 종료 뒤 도착한 결과와 과거 갱신 재시도가 보호 규칙을 우회하지 않는지 확인한다. 최신 제약을 첨부 읽기/캐시에서도 적용한다.
4. **제한된 부하·재시도:** 접수량·동시 실행·timeout·재시도/실패 보관·예산을 명시한다. queue 길이 제한의 기본 overflow가 drop-head일 수 있으므로 작업을 조용히 버리는 구성이 되지 않게 확인한다. reject-publish/confirm과 DB 작업 복구의 연결을 검토한다. [Queue Length Limit](https://www.rabbitmq.com/docs/maxlength)
5. **관측:** request/job/attempt 식별자로 API→outbox→broker→worker→결과 적용을 추적한다. 대기 시간·실행 시간·최종 완료·실패·중복·기준 버전 불일치·호출 수/비용을 구분한다. Micrometer/OTel 도구의 존재와 실제 Python/AMQP context 전파·수집 완료는 다른 사실이다. [Spring Observability](https://docs.spring.io/spring-boot/reference/actuator/observability.html), [Tracing](https://docs.spring.io/spring-boot/reference/actuator/tracing.html)
6. **단계별 시험:** 준비된 AI 응답으로 API/DB/queue 병목을 먼저 분리하고 실제 AI/검색의 시간·실패·비용은 별도로 측정한다. broker confirm 전후, DB commit 전후, AI 호출 후 결과 기록 전, 결과 기록 후 ack 전의 종료·중복·재시도를 점검한다. 장기 호출과 ack timeout의 상호작용은 queue 종류/버전에 맞춰 확인한다. [Consumers](https://www.rabbitmq.com/docs/consumers#acknowledgement-timeout)
7. **측정 뒤 확장 결정:** 첫 개선용 측정에서 병목과 운영 목표를 정하고 검증 전에 고정한다. API CPU가 원인이면 API/runtime, DB query·잠금이 원인이면 질의/모델, 외부 quota가 원인이면 호출/대기 정책을 먼저 바꾼다. 무조건 worker·queue·서비스를 추가하지 않는다.

기존 [공통 평가 계획](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6463395778)과 [기능별 통합 결정](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6484485601)의 120건·개선/검증 분할, 재사용 24회, 준비된 AI 응답 부하 시험과 실제 연동의 구분, 추가 지출 상한을 유지한다. 그 부하 조건의 결과는 해당 workload의 관측이지 실제 동시 사용자 수 보장으로 환산하지 않는다.

더 큰 규모의 경계를 찾으려면 기존 120/1,000건 × 동시 작업 1/5/10의 본 평가를 고쳐 쓰는 대신 **별도 capacity 확인 계획**으로 둔다. 데이터량·요청 도착률·작업 크기·AI 실행 지연/할당량을 따로 변화시키며 queue 적체가 안정화되는지, 오류·지연·자원이 어디서 악화되는지 찾는 제안이다. 이번 조사에서는 이 확인을 실행하지 않았고 새 수치 목표·보장 용량을 정하지 않았다.

## 남겨 둘 판단

기술군은 유지할 근거가 있지만 실제 API 내부 모듈·schema/ORM·작업/결과 계약·재시도 숫자·공개 웹/첨부 경로·인증·구체 분석/검색 방법과 모델 공급자는 계속 정해야 한다. 현 기술군 채택을 이 세부 결정들의 자동 승인으로 처리하지 않는다. 사용자에게 묻는 선택과 사실 조사·작은 확인 실험으로 정해야 할 수치를 분리한다.

현업 수준이라는 표현은 위 계약·관측·복구·지원 버전·재현 가능한 측정을 갖추려는 설계 목표다. 이미 production 운영이나 특정 규모의 충분한 성능을 달성했다는 결과가 아니다. 더 큰 규모에서 전환이 필요할 수 있지만, 현재 근거에서 먼저 API 프레임워크나 broker를 교체해야 한다는 병목은 확인되지 않았다.
