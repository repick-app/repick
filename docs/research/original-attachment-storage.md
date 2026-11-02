# 로컬 우선 원본·첨부 저장과 공유 접근 제어의 기술 경계

확인일: 2026-10-30 (Asia/Seoul)

조사 티켓: [로컬 우선 원본·첨부 저장과 공유 접근 제어의 기술 경계를 조사한다](https://github.com/Nebulaesthetic/repick/issues/27)

후속 결정: [구현 여건과 확인 실험을 근거로 플랫폼·기술스택을 정한다](https://github.com/Nebulaesthetic/repick/issues/11)

보관 정책: [로그아웃·재인증 시 임시 사본과 서버 원본 보존](https://github.com/Nebulaesthetic/repick/issues/11#issuecomment-6517318334)

상태: 공개 공식 문서·공식 저장소 조사다. 아래 권고는 사용자 채택과 구분한다. 저장 서버·SDK 설치, 제품 구현·기기 전송·API 호출·파일 저장/삭제·성능 측정·서비스 가입·키 발급·결제·외부 배포는 수행하지 않았다.

## 결론과 기준 후보

**로컬에서도 두 경로가 가능하다.** API 뒤의 전용 디렉터리에 파일을 보관하는 방식은 구성요소가 적다. S3 호환 저장 서버를 별도로 실행하는 방식은 API와 Python 워커가 같은 파일 경로를 공유하지 않고 객체 API로 접근하도록 만들 수 있다. 어느 쪽도 PostgreSQL 자료 기록과 파일 저장을 자동으로 한 트랜잭션에 묶어 주지는 않는다. 아래 Java 파일 API·S3 계약에 근거한 설계 판단이다.

**설계 권고이며 미채택:** 원본·썸네일을 비공개 객체로 보관하고 API가 자료/첨부 식별자·소유자·현재 접근 허용을 관리하는 경계를 기준으로 삼는다. 현재의 별도 API·분석 워커와 이후 실행 환경 분리를 고려하면 **S3 API를 사용하고, 로컬 확인용 저장 서버로 SeaweedFS 단일 노드 구성을 우선 검증**하는 안을 추천한다. 관리형 Amazon S3는 이후 외부 운영 후보로 두고 지금 가입·배포를 선행 조건으로 삼지 않는다.

이 추천은 SeaweedFS의 현행 릴리스, 공식 단일 프로세스/Docker 경로와 명시적인 호환표에 근거한 선택 판단이다. 실제 repick 부하·복구 성공, 다른 후보보다 우월한 성능·안정성을 측정한 결론은 아니다. 단순 로컬 파일 보관도 유효한 대안이며 현재 구성의 최우선 목표가 추가 실행 프로그램을 줄이는 것이라면 다시 선택할 수 있다. [SeaweedFS 공식 시작 안내](https://github.com/seaweedfs/seaweedfs#quick-start), [S3 호환표](https://github.com/seaweedfs/seaweedfs/wiki/Amazon-S3-API)

## 후보 비교와 확인한 현행 상태

| 후보 | 공식 근거로 확인한 범위 | repick에서의 비용·한계에 관한 판단 |
| --- | --- | --- |
| API 뒤의 로컬 파일시스템 | Java는 파일 생성·복사·이동·삭제와 채널의 강제 반영 API를 제공한다. 원자적 이동 지원·파일시스템과 반영 보장을 구분해야 한다. | 저장 프로그램을 추가하지 않아 가장 간단하다. 서버 전용 영속 경로, API/워커 간 접근, 백업·권한·디스크 부족·원자성·증설 때 파일 접근을 직접 설계한다. 사용자에게 서버 파일 경로를 공개할 필요는 없다. |
| SeaweedFS 로컬 S3 | Apache-2.0. 공식 최신 릴리스 API는 **4.51, 2026-10-25**, prerelease=false를 반환했다. `weed mini`와 Docker의 영속 볼륨 경로를 안내한다. 공식 S3 표는 PUT/GET/HEAD/DELETE·멀티파트·서명 URL 등을 지원한다고 명시하며 AWS와의 차이도 적는다. | 우선 확인 후보. 단일 명령이어도 내부에는 master·volume·filer·S3 역할이 있다. 문서의 단일 노드 제공을 복제·고가용성·백업 완료로 표현하지 않는다. 파일/폴더 경로 및 삭제 차이 때문에 객체 키와 삭제 범위를 제한해 시험한다. |
| RustFS 대안 | Apache-2.0. 공식 최신 릴리스 API는 **1.0.4, 2026-10-25**, prerelease=false를 반환했다. 공식 Docker·데이터/로그 볼륨 안내가 있다. | 현행 대안으로 보존한다. 릴리스 번호만으로 성숙도·모든 S3 의미의 일치를 추론하지 않고 필요한 API와 재시도·삭제를 직접 대조한다. |
| Garage 대안 | 공식 quick start는 단일 노드와 Docker를 제공한다. 호환표는 핵심 객체·멀티파트·SigV4/서명 URL을 지원하지만 bucket versioning과 일부 ACL/policy 기능은 제공하지 않는다고 명시한다. | 작은 자체 운영의 대안이지만 AWS 정책·버전 기능에 의존하는 설계와 그대로 교환할 수 없다. 문서의 기본 Docker 예시는 data/metadata 영속 볼륨을 별도로 붙여야 한다. 단일 노드는 중복 보관이 없다고 경고한다. |
| 관리형 Amazon S3 | 강한 객체 읽기 일관성·조건부 쓰기·버전 관리 등 아래 계약이 공식 문서에 있다. | 이후 외부 운영 후보. 계정·권한·리전·저장/요청/전송 비용과 네트워크 의존이 추가된다. 지금 선택·무료 사용·실제 가용 자원을 확인한 것은 아니다. |

근거: [Java Files](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/nio/file/Files.html), [Java FileChannel](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/nio/channels/FileChannel.html), [SeaweedFS 저장소·라이선스](https://github.com/seaweedfs/seaweedfs), [SeaweedFS 4.51](https://github.com/seaweedfs/seaweedfs/releases/tag/4.51), [RustFS 1.0.4](https://github.com/rustfs/rustfs/releases/tag/1.0.4), [RustFS Docker](https://docs.rustfs.com/en/installation/container/docker), [Garage quick start](https://garagehq.deuxfleurs.fr/documentation/quick-start/), [Garage 호환표](https://garagehq.deuxfleurs.fr/documentation/reference-manual/s3-compatibility/).

**MinIO community를 새 기본값으로 추천하지 않는다.** 공식 저장소는 2026-04-25 archived 상태이고 README에 더 이상 유지보수하지 않는다고 명시한다. 과거의 기본 Docker 이미지·바이너리 안내를 현행 지원으로 가정하지 않는다. AIStor 등 별도 제공 형태와 원래 community 저장소의 지원 상태는 구분한다. [MinIO 공식 저장소](https://github.com/minio/minio)

릴리스·README·Wiki는 변경될 수 있다. 본문은 조사일의 현황이며 **문서의 최신 main에 적힌 기능이 선택한 태그의 모든 빌드에 들어 있다는 뜻은 아니다.** 실제 채택 전에 태그·이미지 digest·SDK 조합을 고정해 필요한 API만 확인한다. Garage의 비교표에 적힌 다른 제품 평가는 그 제품의 최신 사실로 사용하지 않았다.

## SDK와 저장 경계

AWS SDK for Java 2.x는 `endpointOverride`로 로컬·제3자 endpoint를 지정할 수 있고 region은 서명에 계속 사용한다. Garage도 Python boto3의 endpoint·SigV4 설정 예시를 제공한다. 따라서 Spring Boot의 Java 클라이언트와 Python 워커가 객체 API를 사용하는 문서상 경로는 있다. 이것은 모든 S3 호환 서버가 모든 SDK 기본값·체크섬·주소 지정·정책을 동일하게 지원한다는 보장이 아니다. [Java SDK endpoint 설정](https://docs.aws.amazon.com/sdk-for-java/latest/developer-guide/endpoint-config.html), [Garage Python](https://garagehq.deuxfleurs.fr/documentation/build/python/)

**설계 권고:** DB에는 영구 공개 URL 대신 보관 위치·객체 식별과 크기/무결성·상태를 대응시키고, 사용자 앱의 접근은 repick API의 계정/자료 권한을 거치게 한다. 워커의 읽기 권한과 사용자의 보관함 접근을 분리한다. 특정 SDK 버전·키 체계·DB 필드·공유 웹 프레임워크는 이 조사로 확정하지 않는다.

로컬 파일 보관에서는 파일 복사 완료·파일시스템 반영·이동·DB commit의 경계를 구분한다. Java `Files.copy`는 전체 복사의 원자성을 보장하지 않으며 `ATOMIC_MOVE`는 지원하지 않으면 실패할 수 있다. `FileChannel.force`의 보장은 로컬 저장 장치와 채널 변경 범위 등의 조건을 갖는다. 이를 전원 손실·디스크 고장·다른 OS까지 무손실이라는 주장으로 확대하지 않는다. [Java Files](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/nio/file/Files.html), [FileChannel.force](https://docs.oracle.com/en/java/javase/25/docs/api/java.base/java/nio/channels/FileChannel.html#force(boolean))

## 서버 보관 확인·재전송·삭제

Amazon S3는 성공한 PUT 뒤의 GET/LIST 및 HEAD 메타데이터에 강한 일관성을 제공한다. PutObject 성공은 전체 객체 보관을 뜻하지만 같은 키의 재쓰기는 덮어쓰기가 될 수 있다. 이는 **AWS S3 자체의 계약**이며 로컬 호환 서버에 그대로 전이하지 않는다. [S3 일관성](https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html#ConsistencyModel), [PutObject](https://docs.aws.amazon.com/AmazonS3/latest/API/API_PutObject.html)

`If-None-Match: *`는 기존 키 덮어쓰기를 막는 경로이고 경쟁 시 412·409 등이 가능하다. 이것만으로 업무상 중복 자료 생성까지 막는 것은 아니다. **설계 권고:** 안정적인 업로드 요청 식별·객체 키와 DB 고유 제약을 갖추고 응답 유실 시 해당 원본의 크기·무결성과 자료 기록을 재확인한다. 파일 동일성 검사를 사용자가 재발견해 다른 자료로 저장한 행동의 자동 병합과 혼동하지 않는다. [S3 조건부 쓰기](https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html)

**기기 사본 정리를 승인하는 경계는 API가 소유한다.** 객체 보관과 해당 계정의 유효한 자료 기록이 모두 확인된 뒤 서버 보관 결과를 반환하는 기준안이다. 파일 성공 뒤 DB 실패, DB 준비 기록 뒤 파일 실패, 성공 응답 유실, 계정 삭제 중 업로드·늦은 완료를 각각 구분해야 한다. 저장소 API와 PostgreSQL은 별도 자원이므로 pending/완료·재확인·보상 정리를 통한 복구가 필요하다는 설계 판단이며, 실제 순서·시간은 아직 미검증이다.

멀티파트를 사용한다면 HTTP 200 헤더만으로 완료 처리하지 않는다. AWS CompleteMultipartUpload는 처리 중 200을 보낸 뒤 본문에 오류를 담을 수 있어 SDK의 최종 성공 여부를 확인해야 한다. 미완료 업로드 조각 정리 규칙은 완성된 사용자 원본의 나이 기반 자동 삭제와 다른 작업이다. [멀티파트 완료](https://docs.aws.amazon.com/AmazonS3/latest/API/API_CompleteMultipartUpload.html), [미완료 업로드 정리](https://docs.aws.amazon.com/AmazonS3/latest/userguide/mpu-abort-incomplete-mpu-lifecycle-config.html)

원본 보존 정책을 지키려면 완성된 원본에 기간 기반 만료 규칙을 임의로 켜지 않는다. 사용자가 자료/계정을 삭제했을 때는 업무 접근 차단과 파일 삭제 완료를 구분한다. 버전 관리 버킷의 단순 DELETE는 삭제 마커를 만들고 이전 버전을 남길 수 있다. 실제 삭제 완료를 말하려면 썸네일·선택 공유 사본·객체 버전·백업의 보존/삭제 범위도 구체화해야 한다. 자동으로 복구할 데이터와 사용자가 삭제한 데이터를 구분한다. [S3 버전 삭제](https://docs.aws.amazon.com/AmazonS3/latest/userguide/DeletingObjectVersions.html)

고아 파일은 정상 자료나 진행 중인 업로드와 대조한 뒤 정리해야 한다. 저장소 LIST만 보고 DB에 아직 없는 파일을 즉시 지우는 방식은 DB 지연·재시도 중인 원본을 손상시킬 수 있다는 설계 판단이다. 판정 상태·유예·재시도·관리 도구는 후속 설계 대상이다.

## 공유 중단과 첨부 접근

S3 서명 URL은 소지자가 기간 안에 재사용하는 bearer 성격을 갖는다. 같은 키에 대한 업로드 URL은 기존 객체를 덮어쓸 수도 있다. URL의 만료나 발급 자격의 폐기는 접근에 영향을 주지만, repick의 공유 종료 DB 상태를 자동으로 읽지는 않는다. 다운로드가 만료 전에 시작되면 만료 후에도 이어질 수 있다. [AWS 서명 URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html)

**기준 권고:** 공유 페이지와 첨부의 새 HTTP 요청마다 API가 활성 공유·공개 버전과 현재 제외/보류·지도 숨김·영구 종료를 확인하고 허용한 바이트만 전달한다. 공개 버킷·정적 원본 URL이나 장기 서명 URL을 수신자에게 직접 주는 방식을 기본으로 두지 않는다. 302로 저장소 서명 URL에 넘긴 경우에도 그 URL이 유효한 동안 별도의 접근 경로가 남는다는 차이를 인정한다. 사용자가 고른 일부 정보·자료의 공개를 원본 전체 공개로 대체해서는 안 된다.

공유는 수동 갱신한 공개 스냅샷이며 일반적인 원본 수정이 자동 공개되는 구조가 아니다. 다만 선택 자료의 삭제·연결 정정은 해당 첨부/파생 설명을 제외하고, 확인 필요 상태는 공개 보류로 반영한다. 확인 이후에도 미리보기·수동 갱신 전에는 되살리지 않으며 영구 종료한 옛 링크는 재사용하지 않는다. 소유자의 계정 인증 API와 링크를 가진 수신자의 제한된 공개 접근은 별도 권한 경로다. 원시 객체 키를 아는 것만으로 보관함 소유권이나 공유 허용을 인정하지 않는 구성을 권고한다. 복수 대상 원본의 공유는 기존 사용자 미리보기·선택 범위를 따르며 자동 가림 기능을 가정하지 않는다. [공유 페이지의 최종 정책](https://github.com/Nebulaesthetic/repick/issues/13#issuecomment-6464391585)

이 API 중계 경로는 권한 확인을 한곳에 모으지만 API의 네트워크·동시 스트림·중단 처리 비용을 늘린다. 제한된 파일 크기·대역폭·동시 실행과 실제 부하를 확인하고 이후 필요하면 동일 권한 검사를 유지하는 전송 경로를 재설계한다. 특정 성능이나 즉시 중단 시간 목표를 이 문서로 채택하지 않는다.

HTTP `no-cache`는 저장 금지가 아니라 재사용 전 검증이고, `private`는 공유 캐시에 관한 제한이다. `no-store`는 캐시의 저장·재사용을 금지하지만 악의적인 수신자나 별도로 저장한 파일을 회수하는 장치가 아니다. **설계 권고:** 공유 응답·첨부에 `no-store`를 기준 후보로 두고 CDN·프록시·304/조건부 요청에서도 공개 제약 검사를 우회하지 않는지 확인한다. 이미 전달된 파일·현재 다운로드를 되감거나 모든 브라우저의 표시 화면을 즉시 지운다고 표현하지 않는다. 앱 내부의 승인된 최근 열람용 임시 보관은 공개 공유 응답 캐시와 구분한다. [RFC 9111 응답 캐시 지시자](https://www.rfc-editor.org/rfc/rfc9111.html#section-5.2.2)

## 채택 전 작은 확인과 미검증 사항

1. 고정한 저장소 이미지·Java/Python SDK로 PUT/GET/HEAD/DELETE·체크섬·조건부 쓰기·필요한 멀티파트를 확인한다. 컨테이너 재생성 뒤 원본과 메타데이터를 읽고 영속 볼륨·권한·디스크 부족을 시험한다.
2. 업로드 중단·응답 유실·같은 요청 동시 재전송·서로 다른 내용 충돌·DB 실패·자료/계정 삭제 경쟁에서 중복 자료·잘못된 사본 정리·원본 복원을 막는지 확인한다.
3. 공유 종료/보류/정정 뒤 페이지·첨부·과거 버전·URL 재사용·브라우저/프록시/조건부 요청을 확인한다. 새 요청 차단과 이미 수신된 데이터의 한계를 구분한다.
4. 썸네일 실패와 원본 보관 성공을 분리하고, 고아/미완료 정리·재시작·파일 삭제 실패·버전/백업을 검증한다. 원본의 정상 보존과 삭제된 자료의 비복원을 대조한다.
5. 운영 서비스·리전·저장 용량 상한과 백업/삭제 기간, 이미지 크기와 동시 업로드·API 중계 부하·비용을 후속 결정한다. 지금 임의의 처리량·고가용성·저장 단가를 실측 결과로 쓰지 않는다.

이번 조사로 구현 경로와 실패 경계를 좁혔다. 최종 저장 제품·공유 전달 기술의 사용자 채택, 실제 파일·DB의 일관성·복구·성능 확인은 후속 결정과 검증에 남아 있다.
