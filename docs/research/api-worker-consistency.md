# 모듈형 API·분석 워커의 저장·전달·결과 적용 기술 비교

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [모듈형 API·분석 워커의 저장·전달·결과 적용 기술을 비교한다](https://github.com/Nebulaesthetic/repick/issues/20)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

상태: 공식 문서 조사다. 제품 코드·설치·서비스 계정·유료 API 호출·성능 측정·장애 실험을 수행하지 않았다. 문서가 설명하는 기능, repick에 대한 설계 해석, 추천과 미확인을 구분한다. 링크의 `current`·`stable`·버전 없는 문서는 이후 바뀔 수 있으므로 실제 도입 전에 호환 버전을 고정해야 한다. 이번 조회에서 PostgreSQL 문서는 18, RabbitMQ 가이드는 4.4, Celery stable은 5.6.3으로 표시되었으나 이 버전들을 채택한 것은 아니다.

## 요구와 조사 결론

사용자는 모듈형 핵심 API·별도 비동기 분석 worker·관계형 DB를 기준 구조로, 오프라인 원본 기기 보관과 연결 후 전송을 입력 범위로 채택했다. 언어 숙련도를 후보의 선행 제약으로 삼지 않는다. 기기의 원본 보관과 서버 보관·작업 전달·분석·현재 결과 적용은 서로 다른 성공이다.

**조사의 판단:** Spring Boot API + Python AMQP worker + PostgreSQL + RabbitMQ는 이 구조를 구성할 근거가 있는 후보다. 다만 요구 충족이 Spring만 가능한 것은 아니고, RabbitMQ도 별도 worker의 필수 전제는 아니다. API 프레임워크는 모듈·입력 검증·트랜잭션의 도구를 제공하지만 사용자 결정 보호, 메시지 중복 방지, DB와 메시지의 원자성, 공개 철회를 자동으로 보장하지 않는다. 핵심 선택은 이 책임을 어디서 검증하고 기록하는지다.

## API 후보의 실질적인 차이

| 후보 | 공식적으로 확인한 기능 | repick에 대한 해석·선택 비용 |
| --- | --- | --- |
| Spring Boot 기반 API | Spring MVC는 Bean Validation을 이용한 입력 검증을, Spring Framework는 선언적 DB 트랜잭션을 제공한다. Spring Modulith는 Boot 앱의 논리 모듈을 표현하고 모듈 간 순환·내부 접근·허용 의존성을 검사할 수 있다. | 저장·연결 판단·묶음·공유 등 도메인 경계와 트랜잭션 책임을 명시하고 구조 검사를 붙이려는 선택에 적합한 후보다. Modulith는 선택적 보조 도구이지 Boot를 쓴 순간 자동 적용되는 보장이 아니다. Java와 Python의 DTO/메시지 계약·빌드·관측을 함께 관리한다. |
| NestJS API | 모듈은 provider를 기본 캡슐화하고 export한 provider를 외부 인터페이스로 사용한다. Pipe로 변환·검증을 수행할 수 있다. 공식 DB 연동 예제도 트랜잭션용 객체를 실제 쿼리에 전달해야 함을 강조한다. | React Native와 API의 주 언어를 TypeScript로 맞추는 대안이다. Python worker를 두면 전체 단일 언어가 되지는 않는다. 타입 공유만으로 네트워크 입력 검증이나 트랜잭션 전파가 보장되지는 않는다. |
| Python API, 여기서는 FastAPI를 대표 후보로 비교 | `APIRouter`·의존성으로 API를 구성하고 Pydantic 요청 모델로 JSON 입력을 검증한다. SQLAlchemy의 트랜잭션 context는 성공 시 commit·예외 시 rollback을 지원한다. | API와 worker 사이의 언어·모델 재사용 범위를 넓힐 수 있다. router 분리는 도메인 모듈의 의존 방향을 자동 검증하는 장치와 같지 않다. API와 worker를 같은 언어로 작성해도 별도 실행·메시지·스키마 버전·결과 적용 경계는 남는다. |

Spring 근거: [MVC Validation](https://docs.spring.io/spring-framework/reference/web/webmvc/mvc-controller/ann-validation.html), [Using @Transactional](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html), [Modulith Fundamentals](https://docs.spring.io/spring-modulith/reference/fundamentals.html), [Verifying Application Module Structure](https://docs.spring.io/spring-modulith/reference/verification.html).

NestJS 근거: [Modules](https://docs.nestjs.com/modules), [Pipes](https://docs.nestjs.com/pipes), [Drizzle — transaction handling](https://docs.nestjs.com/data/drizzle). 이 조사에서는 Drizzle을 채택하지 않았다. 현행 Validation·TypeORM 전용 페이지는 조회 도구에서 시간초과가 발생해 그 페이지의 상세 설정을 채택 근거로 쓰지 않았다.

Python 근거: [FastAPI Bigger Applications](https://fastapi.tiangolo.com/tutorial/bigger-applications/), [Request Body](https://fastapi.tiangolo.com/tutorial/body/), [SQLAlchemy Transactions and Connection Management](https://docs.sqlalchemy.org/en/20/orm/session_transaction.html). ORM·드라이버의 최종 선택은 별도다.

**중요한 반대근거:** Spring의 기본 proxy 방식에서는 객체 내부의 자기 호출이 `@Transactional` 경계를 활성화하지 않는다. 선언을 붙였는지와 실제 실행 경계가 맞는지는 다르다. NestJS 예제의 주입된 DB repository도 트랜잭션 객체를 쓰지 않으면 해당 트랜잭션 밖에서 실행될 수 있다. 어느 프레임워크가 repick에서 더 빠르고 메모리가 적거나 개발이 쉽다는 비교 결과는 확보하지 않았다. [Spring transaction interception](https://docs.spring.io/spring-framework/reference/data-access/transaction/declarative/annotations.html), [NestJS Drizzle](https://docs.nestjs.com/data/drizzle)

## PostgreSQL이 표현할 수 있는 것과 남는 책임

PostgreSQL은 기본키·복합 UNIQUE·외래키를 지원한다. `CHECK`로 다른 행·테이블의 변화를 계속 보장하려 해서는 안 되며, 공식 문서는 교차 행 제약에 UNIQUE·외래키 등 적절한 수단을 사용하도록 설명한다. 부분 unique index는 특정 조건을 만족하는 행에만 유일성을 적용할 수 있다. [Constraints](https://www.postgresql.org/docs/current/ddl-constraints.html), [Partial Indexes](https://www.postgresql.org/docs/current/indexes-partial.html)

다음은 **repick 설계 후보**이며 물리 테이블 수·DDL을 확정한 것이 아니다.

- 보관함 식별자를 포함하는 복합 관계 제약으로 다른 보관함의 대상·항목을 잘못 참조하는 것을 방어한다. 인증·요청 권한 검사까지 외래키가 대신하지는 않는다.
- 항목의 현재 연결, 대상별 활성 공유 링크, 묶음의 자료 포함, 작업/결과 처리 식별자에 맞는 유일성 제약을 둔다. 과거 이력과 현재 상태를 같은 유일성 조건으로 묶지 않는다.
- 같은 요청 식별자로 다른 내용을 보냈을 때의 거부·충돌 처리와 중복 키의 보존 기간은 별도 정책으로 둔다. 단순히 오류를 무시하는 것을 성공적인 중복 방지로 보지 않는다.

Read Committed에서 경쟁 UPDATE는 먼저 실행한 갱신을 기다린 뒤 갱신된 행에 WHERE 조건을 다시 평가할 수 있다. Serializable은 직렬 실행과 동등한 결과를 목표로 하지만 충돌 시 전체 트랜잭션 재시도가 필요하다. 따라서 버전 조건을 포함한 갱신·영향받은 행 수 검사, 필요한 행 잠금·일관된 잠금 순서, 재시도 범위를 설계할 근거는 있다. 격리수준 하나가 업무상의 모든 불변조건을 자동으로 찾아 보장하는 것은 아니다. [Transaction Isolation](https://www.postgresql.org/docs/current/transaction-iso.html)

## RabbitMQ가 확인하는 구간

| 장치 | 확인하는 것 | 확인하지 않는 것 |
| --- | --- | --- |
| publisher confirm | 발행자와 broker 사이에서 broker가 메시지 책임을 받아들였는지 확인한다. | worker 실행·외부 AI 호출·DB 결과 적용·사용자 화면 반영의 완료가 아니다. |
| consumer acknowledgement | 소비자가 해당 전달을 처리했다고 broker에 알리고 제거할 수 있게 한다. | 응용 코드가 ack 전에 무엇을 보존했는지를 broker가 검증하지 않는다. |
| durable queue·persistent message | 재시작을 고려한 보존 구성의 일부다. | 적절한 confirm·복제·저장장치·복구 운영 없이 모든 장애에서 유실이 없다는 보장이 아니다. |

앞의 두 확인은 서로 독립적이다. 특히 라우팅되지 않은 메시지에도 confirm이 올 수 있어 필요한 경우 `mandatory`와 반환 처리를 함께 확인해야 한다. [Consumer Acknowledgements and Publisher Confirms](https://www.rabbitmq.com/docs/confirms)

confirm을 받지 못해 재발행했는데 원래 메시지가 broker에 도착해 있었다면 중복이 생긴다. 미ack 전달의 재전달도 고려해야 하므로 소비자는 중복 제거 또는 멱등 처리를 해야 한다. 공식 가이드는 durable/persistent 설정과 복제 구조를 구분한다. 단일 broker를 배치하는 것을 노드 장애에도 계속 작동하는 구성으로 표현하지 않는다. [Reliability Guide](https://www.rabbitmq.com/docs/reliability)

**설계 해석:** 적어도 한 번 전달을 전제로, 작업 식별자와 상태·시도 번호를 사용하고 처리 결과의 중복 적용을 DB에서 막는 방식이 적합한 후보다. ack의 시점은 결과가 지속 저장되거나 다음 단계에 안전하게 인계된 뒤로 정해야 한다. 빨리 ack하고 메모리에서 분석을 계속하면 프로세스 종료 때 작업을 잃을 수 있다. 반대로 분석 내내 미ack이면 장시간 호출·연결 단절·재전달을 처리해야 한다. prefetch·처리 동시성·재시도·실패 보관과 외부 호출 한도는 함께 조정해야 한다.

버전·queue 종류에 따라 acknowledgement timeout 동작이 다를 수 있다. 조회한 Consumers 가이드는 4.3부터 timeout 지원을 quorum queue로 한정한다고 명시하며, 기본 30분을 설명한다. 이 기본값을 repick의 처리 시간 목표로 채택하거나 모든 queue에 그대로 적용하지 않는다. [Consumers — acknowledgement timeout](https://www.rabbitmq.com/docs/consumers#acknowledgement-timeout)

## DB 기록과 메시지 발행: outbox의 원자성 범위

Spring AMQP는 DB 트랜잭션과 메시징의 동기화를 지원하지만 `RabbitTransactionManager`는 DB와 Rabbit을 묶는 XA 트랜잭션을 제공하지 않는다. 문서가 설명하는 Best Efforts 1 Phase Commit을 분산된 모든 효과의 원자성으로 확대하면 안 된다. [Spring AMQP Transactions](https://docs.spring.io/spring-amqp/reference/amqp/transactions.html)

outbox는 업무 변경과 발행할 이벤트 기록을 **같은 DB 트랜잭션**에 넣고 별도 전달 단계가 발행하도록 하는 패턴이다. 전달 단계가 중복을 만들 수 있어 소비자 멱등성이 여전히 필요하다. AWS의 공식 패턴 설명 중 이 일반적인 DB·발행 관계만 근거로 사용하며, 해당 페이지의 SQS별 동작을 RabbitMQ에 옮기지 않는다. [Transactional outbox pattern](https://docs.aws.amazon.com/prescriptive-guidance/latest/cloud-design-patterns/transactional-outbox.html)

**repick 설계 후보 흐름:**

1. 서버의 원본 보관을 확인하고 자료·처리 작업·outbox 기록을 같은 DB 트랜잭션으로 남긴다. 외부 파일 저장소에 대한 쓰기는 이 DB 트랜잭션만으로 원자적이지 않으므로 업로드 중단·고아 파일·메타데이터 누락의 복구 규칙을 별도로 둔다.
2. 전달기가 미발행 outbox를 읽고 작업을 발행한다. 라우팅·confirm을 확인한 후 발행 상태를 기록한다. 발행 뒤 DB 상태 기록 전에 중단되면 재발행할 수 있으므로 같은 작업 식별자를 유지한다.
3. worker는 작업을 확인하고 분석 결과를 지속 기록하거나 결과 전달을 안전하게 인계한다. 도메인에 결과가 적용됐는지와 worker 계산 완료는 구분한다.
4. API의 결과 적용 경계에서 작업 식별자·기준 버전·현재 사용자 결정과 공개 제약을 검사한다. 결과 수신·도메인 적용·중복/유효기간 경과 등의 처분을 구분해 기록한다.

이 흐름의 모든 단계가 한 트랜잭션이라는 뜻은 아니다. 특히 외부 AI가 응답했지만 worker가 결과를 남기기 전에 종료되면 재호출·추가 비용이 생길 수 있다. DB의 결과 중복 방지가 외부 공급자 호출·과금까지 exactly-once로 만드는 것은 아니다. 공급자별 요청 식별·조회·재시도 기능은 별도 확인 사항이다.

## Python worker와 Celery를 구분할 이유

RabbitMQ 공식 Python work-queue 예제는 AMQP 소비와 명시적 ack를 보여준다. 따라서 Python worker에 Celery가 반드시 필요한 것은 아니다. 범용 AMQP client를 쓰면 언어와 무관한 작업 schema·식별자·버전 계약을 정할 수 있지만 재시도·실패 분류·관측·종료·복구를 직접 설계해야 한다. [RabbitMQ Python Work Queues](https://www.rabbitmq.com/tutorials/tutorial-two-python)

Celery의 작업 메시지에는 `task`·`id` 등의 header, content type/encoding, 인자·키워드 인자·연결 작업 정보를 담는 정해진 body 구조가 있다. **Spring/TypeScript API가 RabbitMQ로 임의 JSON을 보내는 것과 Celery 작업을 발행하는 것은 다르다.** 직접 발행하려면 Celery 작업 이름·serializer·프로토콜과의 호환을 관리해야 한다. [Celery Message Protocol](https://docs.celeryq.dev/en/stable/internals/protocol.html)

Celery는 기본적으로 실행 전 acknowledgement를 사용하고, `acks_late`는 멱등 task에 대해 실행 후 ack를 선택하는 기능이다. 자식 프로세스 종료의 일부 상황에는 late ack를 설정해도 ack할 수 있고 `task_reject_on_worker_lost` 같은 별도 설정을 검토하게 되어 있다. 설정 하나로 모든 장애 재실행·결과 적용이 보장된다고 해석하지 않는다. [Celery Tasks](https://docs.celeryq.dev/en/stable/userguide/tasks.html)

**추천 후보:** 우선 언어 중립적인 AMQP 작업·결과 계약과 범용 Python 소비자를 비교 기준으로 둔다. Celery의 workflow·재시도·운영 기능이 실제로 필요하다면 (a) API가 Celery 프로토콜을 직접 구현하는 방식, (b) Python 측 어댑터가 범용 요청을 Celery 작업으로 바꾸는 방식, (c) Python API·worker로 구성하는 방식을 비교한다. 어댑터도 추가 전달·중복 경계를 만든다. FastAPI의 요청 후 `BackgroundTasks`는 별도 지속 작업 시스템의 대체로 채택하지 않는다. 공식 가이드 역시 무거운 계산의 다중 프로세스·서버 실행에 Celery 같은 도구를 별도 후보로 설명한다. [FastAPI Background Tasks](https://fastapi.tiangolo.com/tutorial/background-tasks/)

## broker 없이 PostgreSQL 작업 테이블을 쓰는 반대안

PostgreSQL 문서는 `FOR UPDATE SKIP LOCKED`를 여러 소비자가 접근하는 queue 성격의 테이블에서 경합을 피하는 용도로 사용할 수 있다고 명시한다. 일반 조회에는 일관되지 않은 뷰를 제공할 수 있어 범용 해결책은 아니다. `NOTIFY`는 LISTEN한 client에 전달하는 알림이며 테이블로 더 많은 데이터를 전달하는 구조를 설명한다. **설계 해석으로**, 작업의 지속 근거는 테이블에 두고 알림은 깨우기 보조로 사용하며 시작·재연결 후 다시 조회하는 편이 적합하다. [SELECT — locking clause](https://www.postgresql.org/docs/current/sql-select.html#SQL-FOR-UPDATE-SHARE), [NOTIFY](https://www.postgresql.org/docs/current/sql-notify.html)

| 비교 기준 | RabbitMQ + outbox | PostgreSQL 작업 테이블 + 별도 worker |
| --- | --- | --- |
| 업무 기록과 작업 생성 | DB 안에서 업무·outbox를 함께 기록하고 broker로 넘기는 전달기가 필요하다. | 업무·작업 행을 같은 DB 트랜잭션에 기록할 수 있다. 별도 broker 발행 구간을 없앤다. |
| 분리와 운영 | 전달·소비·흐름 제어의 broker 기능을 활용하지만 broker 설정·관측·저장·복구를 운영한다. | 별도 broker 운영은 없지만 poll·claim·lease·실패 복구·정리·관측을 앱이 설계한다. |
| 장시간 분석 | 미ack 처리 또는 안전 인계 후 ack 중 계약을 선택한다. | 짧은 claim 트랜잭션 후 lease/fencing을 쓰는 후보를 검토한다. 외부 AI 호출 내내 DB 잠금을 유지하는 것을 기본안으로 삼지 않는다. |
| 남는 문제 | 중복 전달·늦은 결과·외부 호출 중복·사용자 결정 보호는 앱 책임이다. | lease 만료 뒤 원래 worker가 돌아오는 상황, 중복 실행·늦은 결과·DB 경합도 앱 책임이다. |

위 표의 비용·복잡도 비교는 구조에서 나온 해석이며 운영비·속도 실측이 아니다. 기존 120/1,000건 및 동시 작업 1/5/10이라는 평가 조건만으로 RabbitMQ가 필요하거나 DB queue로 충분하다는 결과는 낼 수 없다. 별도 worker를 둔다는 이미 채택한 방향은 DB queue 대안에서도 유지된다.

## 늦은 결과와 사용자 결정 보호: 적용 전에 확인할 계약

다음은 기존 [연결 판단 정책](https://github.com/Nebulaesthetic/repick/issues/7#issuecomment-6462601412), [논리 데이터 구조](https://github.com/Nebulaesthetic/repick/issues/10#issuecomment-6484650962), [사진 위치 활용 해제 정책](https://github.com/Nebulaesthetic/repick/issues/9#issuecomment-6490947115)을 기술 경계로 옮기는 **설계 제안**이다. 알고리즘·전체 schema의 채택이 아니다.

- 작업 계약에 보관함·자료·항목·처리 회차, 분석 입력/근거 버전, 사용자 결정·위치 활용 선택의 기준 버전, schema 버전을 식별할 정보를 둔다. 이름·배열 순서만으로 재분석 항목을 대응시키지 않는다.
- worker는 생성한 결과와 근거를 반환하며 현재 사용자 결정을 임의로 덮어쓰지 않는다. 도메인 변경의 소유자는 한 적용 경계로 모으는 안을 추천한다. worker의 직접 DB 접근 여부는 결과/작업 영역으로 제한할지 별도로 결정한다.
- 결과 적용 트랜잭션에서 작업 중복, 현재 원본/근거·항목 존재, 기준 버전·사용자 결정 변경을 확인한다. 조건 불일치를 성공적인 적용으로 기록하지 않는다. 일부 항목만 적용 가능한지, 재분석·변경 제안으로 돌릴지는 정책에 맞게 구분한다.
- 사용자가 연결을 해제하거나 분류를 지운 뒤 같은 근거로 생성된 결과는 복원하지 않는다. 사진 위치 활용을 해제한 뒤 도착한 위치 의존 결과도 그대로 적용하지 않는다. 결과의 신뢰도 점수가 높다는 이유로 이 검사를 건너뛰지 않는다.
- 공개 버전 생성과 현재 제외·보류·지도 숨김·영구 종료는 구분한다. 오래된 갱신 작업을 재시도해도 현 제약을 우회하지 않게 하며, 읽기·첨부 경로에서도 최신 유효성을 검사할 경계를 정한다. 이미 내려받은 외부 사본까지 회수하는 보장은 아니다.
- 광범위한 한 개의 버전만 쓰면 무관한 사용자 수정 때문에 유효 결과를 버릴 수 있다. 반대로 너무 세분화하면 의존성을 빠뜨리기 쉽다. 자료·항목·값·공개 제약별 검사 범위를 실제 충돌 사례로 좁히는 것이 후속 확인 질문이다.

## 기술 선택 추천과 반대근거

**추천:** Spring Boot 기반 모듈형 API·PostgreSQL·Python worker를 우선 설계 후보로 제시할 수 있다. 도메인 모듈 검사, 트랜잭션 적용 경계, 언어 독립 작업 계약을 기술적 설명의 근거로 삼는다. RabbitMQ + outbox는 전달·복구를 명시적으로 검증하는 후보로, PostgreSQL 작업 테이블은 broker 운영과 이중 쓰기 경계를 줄이는 실질 대안으로 함께 남긴다. 후속 HITL에서 메시징을 별도 운영·검증할 목적과 서버 여건을 보고 선택한다.

**선택을 바꿀 반대근거:** TypeScript 중심 API 운영·계약 관리가 더 중요하면 NestJS, Python API·worker의 모델·처리 공통화를 더 중요하게 보면 FastAPI가 합리적이다. Spring이나 RabbitMQ의 기술적 깊이를 이름·구성요소 개수만으로 주장하지 않는다. 무료 서버의 실제 CPU·메모리·디스크·지속 실행·네트워크·백업·지원 기간을 확인하지 않아 구동 비용과 운영 가능성을 확정할 수 없다. 구현을 AI agent로 보조한다는 사실은 이 운영 제약을 없애지 않는다.

## 후속 확인 실험과 미확인

아래는 **실행하지 않은 후속 제안**이다. 제품 구현·본 평가·유료 호출의 실행 승인으로 해석하지 않는다.

1. **저장·발행 경계:** DB commit 전/후, 발행 후 confirm 유실, confirm 후 발행표시 전 중단을 각각 재현한다. 업무 기록 없는 작업·작업 없는 자료·중복 적용이 생기는지 관측한다. 원본 파일과 DB 상태 사이의 중단도 별도 점검한다.
2. **소비·결과 경계:** worker 수신 직후·외부 호출 뒤·결과 지속 저장 뒤·ack 직전 종료를 구분한다. 실행 중복·호출 수·결과 중복 적용·복구 시간과 비용을 따로 센다. poison message·반복 실패의 중단/보류를 확인한다.
3. **사용자 경쟁 수정:** 분석 중 값 수정·연결 해제/재연결·위치 활용 해제·공유 중단과 결과 도착 순서를 바꾼다. stale 결과가 덮어쓰지 않고 무관한 자료/항목은 보존되는지 확인한다.
4. **후보 전달 방식 비교:** 같은 작업 schema와 준비된 AI 응답을 사용해 RabbitMQ+outbox와 DB queue의 접수·대기·최종 완료·재시도·오류·DB/broker 자원을 비교할 수 있다. 소규모 확인에서의 결과를 대규모 처리 보장으로 일반화하지 않는다.
5. **버전·운영 환경:** JDK·Spring 계열·Python·client·RabbitMQ queue type·PostgreSQL/드라이버의 호환 조합, 종료 유예·동시성·timeout·lease·최대 재시도·보존 기간·관측 항목을 구체화한다. Spring/NestJS transporter의 기본 직렬화가 Python 계약과 맞는지도 확인한다. Nest의 RabbitMQ transporter는 기본 `noAck: true`이며 수동 ack는 명시적으로 설정해야 한다. [NestJS RabbitMQ](https://docs.nestjs.com/microservices/rabbitmq)

현재 미확인은 실측 성능·실제 운영비·무료 서버 조건·외부 API의 멱등 기능·기기에서 서버로 전달되는 실제 입력·첨부 저장 경로와 cache·공개 철회 반영 시간이다. 선택한 구조만으로 식별 정확성이나 장애 복구 성공률을 주장하지 않는다. 기존 [공통 평가 계획](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6463395778)과 [기능별 통합 결정](https://github.com/Nebulaesthetic/repick/issues/8#issuecomment-6484485601)의 표본·분할·비교·추가 비용 상한을 변경하지 않는다.
