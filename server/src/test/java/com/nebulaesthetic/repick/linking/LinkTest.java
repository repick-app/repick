package com.nebulaesthetic.repick.linking;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 동일 대상 연결(#57): 정책 매핑과 대상 탭을 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class LinkTest extends S1Test {

    @Autowired
    JdbcClient db;

    String token;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        token = signUp();
    }

    String signUp() {
        var email = "link-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    /** 대상 항목 하나짜리 정리 결과 */
    static String mention(String name, String unit, String status) {
        return """
                {"material": {"page_kind": "상세/본문", "descriptive_title": "%1$s 소개", "summary": "요약",
                  "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [{"mention_no": 1, "legible_clues": [{"text": "%1$s %2$s", "location": "상단"}],
                   "target_name": "%1$s", "identity_unit": "%2$s", "target_type": "상품", "status": "%3$s",
                   "supplement_needed": "불필요", "attributes": [],
                   "classifications": [{"axis": "종류", "value": "신발", "basis": "추정"}], "reason": "이유"}]}
                """.formatted(name, unit, status);
    }

    UUID save(String json) {
        return save(json, token);
    }

    UUID save(String json, String as) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "메모 " + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    Map<String, Object> item(UUID material) {
        var org = (Map<String, Object>) get("/api/materials/" + material, token).getBody().get("organization");
        return ((List<Map<String, Object>>) org.get("items")).get(0);
    }

    List<Map<String, Object>> targets() {
        return targets(token);
    }

    List<Map<String, Object>> targets(String as) {
        return (List<Map<String, Object>>) get("/api/targets", as).getBody().get("targets");
    }

    @Test
    void anIdentifiedItemWithNoCandidatesBecomesANewTarget() {
        var id = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));

        assertThat(claude.linkRequests).isEmpty();
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("name", "나이키 에어 조던 1").containsEntry("materialCount", 1));
        assertThat((Map<String, Object>) item(id).get("link")).containsEntry("state", "linked")
                .containsEntry("targetName", "나이키 에어 조던 1").containsEntry("materialCount", 1);
    }

    @Test
    void exactlyOneSameAndTheRestDifferentLinksAutomaticallyWithTheDecidingClues() {
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        var target = (String) targets().get(0).get("id");

        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("모델명", "버전"));
        var again = save(mention("나이키 에어조던1", "하이 OG", "식별"));

        assertThat(claude.linkRequests).hasSize(1);
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 2));
        var link = (Map<String, Object>) item(again).get("link");
        assertThat(link).containsEntry("state", "linked").containsEntry("targetId", target)
                .containsEntry("materialCount", 2).containsEntry("origin", "auto");
        assertThat((String) link.get("reason")).isEqualTo("모델명·버전 일치로 자동 연결");
        // 판단 결과는 실행 기록에 LINK로 남는다.
        assertThat(db.sql("""
                        select count(*) from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :m and r.stage = 'LINK' and r.outcome = 'ok'
                        """).param("m", again).query(Long.class).single()).isEqualTo(1);
    }

    Map<String, Object> link(UUID material) {
        return (Map<String, Object>) item(material).get("link");
    }

    List<Map<String, Object>> reviewTasks(UUID material) {
        var materials = (List<Map<String, Object>>) get("/api/review", token).getBody().get("materials");
        return materials.stream().filter(m -> ((Map<String, Object>) m.get("material")).get("id").equals(material.toString()))
                .findFirst().map(m -> (List<Map<String, Object>>) m.get("tasks")).orElse(List.of());
    }

    /** 이름·구분 단위가 같은 대상 둘을 만든다(두 번째는 기본 판단 ‘다름’으로 새 대상이 된다). */
    List<String> twoTargets() {
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        return targets().stream().map(t -> (String) t.get("id")).toList();
    }

    @Test
    void twoSamesOrAHoldLeaveACandidateTaskAndDoNotLink() {
        var ids = twoTargets();
        assertThat(ids).hasSize(2);

        claude.thenJudge(Map.of(ids.get(0), "같음", ids.get(1), "같음"), "다름", List.of("모델명"));
        var twoSame = save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        claude.thenJudge(Map.of(ids.get(0), "보류"), "다름", List.of());
        var held = save(mention("나이키 에어 조던 1", "", "후보"));

        assertThat(link(twoSame)).containsEntry("state", "candidates").containsEntry("candidateCount", 2);
        assertThat(link(held)).containsEntry("state", "candidates").containsEntry("candidateCount", 1);
        assertThat(reviewTasks(twoSame)).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("category", "confirm").containsEntry("kind", "link_candidates"));
        assertThat(targets()).hasSize(2);
        assertThat(targets()).extracting(t -> t.get("materialCount")).containsOnly(1);
    }

    @Test
    void aSameWithoutDecidingCluesIsHeldNotLinked() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");

        claude.thenJudge(Map.of(target, "같음"), "다름", List.of());
        var id = save(mention("카페 봄날", "애월점", "식별"));

        // 구분 단서가 빠진 같음은 보류(판단 불가)로, 후보 확인과 따로 보인다.
        assertThat(link(id)).containsEntry("state", "held").containsEntry("candidateCount", 1);
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
        assertThat(reviewTasks(id)).extracting(t -> t.get("kind")).containsExactly("link_held");
    }

    @Test
    void autoLinkNeedsTheIdentityUnitToMatchNotJustTheName() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");

        // 새 항목에 지점이 없으면 모델이 같다고 해도 구분 단서가 빠진 것이다(보류).
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
        var noUnit = save(mention("카페 봄날", "", "식별"));

        assertThat(link(noUnit)).containsEntry("state", "held").containsEntry("candidateCount", 1);
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
    }

    @Test
    void allDifferentMakesANewTargetWhenIdentifiedAndLeavesItUnconfirmedOtherwise() {
        save(mention("카페 봄날", "애월점", "식별"));

        var identified = save(mention("카페 봄날", "성수점", "식별"));     // 기본 판단: 모두 다름
        var candidate = save(mention("카페 봄날", "", "후보"));

        assertThat(targets()).hasSize(2);
        assertThat(link(identified)).containsEntry("state", "linked").containsEntry("materialCount", 1);
        assertThat(link(candidate)).containsEntry("state", "no_match");
        assertThat(reviewTasks(candidate)).isEmpty();
    }

    @Test
    void notNeededItemsAreNotJudged() {
        save(mention("카페 봄날", "애월점", "식별"));
        claude.linkRequests.clear();

        var id = save(mention("카페 봄날", "애월점", "해당 없음"));

        assertThat(claude.linkRequests).isEmpty();
        assertThat(item(id).get("link")).isNull();
        assertThat(targets()).hasSize(1);
    }

    @Test
    void aFailedJudgmentIsAProcessingProblemNotNoCandidates() {
        save(mention("카페 봄날", "애월점", "식별"));

        claude.thenJudgeFails(com.nebulaesthetic.repick.analysis.ClaudeGateway.ErrorClass.PERMANENT);
        var id = save(mention("카페 봄날", "애월점", "식별"));

        var detail = get("/api/materials/" + id, token).getBody();
        assertThat(detail).containsEntry("processing", "problem");
        assertThat((Map<String, Object>) detail.get("problem")).containsEntry("stage", "LINK");
        assertThat(item(id).get("link")).isNull();
        assertThat(reviewTasks(id)).extracting(t -> t.get("kind")).containsExactly("processing_failed");
        assertThat(db.sql("""
                        select count(*) from analysis_runs r join jobs j on j.id = r.job_id
                        where j.material_id = :m and r.stage = 'LINK' and r.outcome = 'permanent_error'
                        """).param("m", id).query(Long.class).single()).isEqualTo(1);
    }

    @Test
    void aSameNameAtAnotherBranchIsNotLinkedAutomaticallyEvenIfJudgedSame() {
        save(mention("카페 봄날", "애월점", "식별"));
        var target = (String) targets().get(0).get("id");

        // 모델이 이름만 보고 같다고 해도 구분 단위(지점)가 다르면 자동 연결하지 않는다.
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
        var id = save(mention("카페 봄날", "성수점", "식별"));

        assertThat(link(id)).containsEntry("state", "candidates");
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
    }

    @Test
    void candidatesComeOnlyFromTheSameLibraryAndNotFromTheSameMaterial() {
        var other = signUp();
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"), other);
        claude.linkRequests.clear();

        // 한 자료에 같은 이름 항목이 둘이어도 서로의 후보가 되지 않는다.
        var twice = mention("나이키 에어 조던 1", "하이 OG", "식별").replace(
                "\"reason\": \"이유\"}]}", "\"reason\": \"이유\"}, " + mention("나이키 에어 조던 1", "하이 OG", "식별")
                        .substring(mention("나이키 에어 조던 1", "하이 OG", "식별").indexOf("{\"mention_no\""))
                        .replace("\"mention_no\": 1", "\"mention_no\": 2").replace("\"reason\": \"이유\"}]}", "\"reason\": \"이유\"}]}"));
        save(twice);

        assertThat(claude.linkRequests).isEmpty();
        assertThat(targets()).hasSize(2);
        assertThat(targets(other)).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
    }

    /** 종류·속성을 정한 항목 하나 */
    static String place(String name, String unit, String kind, String attribute) {
        return mention(name, unit, "식별").replace("\"value\": \"신발\"", "\"value\": \"" + kind + "\"")
                .replace("\"attributes\": []", "\"attributes\": [{\"name\": \"분위기\", \"value\": \"" + attribute
                        + "\", \"basis\": \"추정\"}]");
    }

    Map<String, Object> list(String query) {
        return get("/api/targets" + query, token).getBody();
    }

    static List<Object> names(Object cards) {
        return ((List<Map<String, Object>>) cards).stream().map(c -> c.get("name")).toList();
    }

    @Test
    void targetsCanBeSortedFilteredByOneKindAndSearched() {
        save(place("오름결 카페", "본점", "카페", "오션뷰"));
        clock.advance(java.time.Duration.ofMinutes(1));
        var bookstore = save(place("책방 무사", "", "서점", "조용함"));
        clock.advance(java.time.Duration.ofMinutes(1));
        save(place("가방 가게", "", "가방", "가죽"));
        var cafe = (String) targets().stream().filter(t -> t.get("name").equals("오름결 카페")).findFirst()
                .orElseThrow().get("id");
        claude.thenJudge(Map.of(cafe, "같음"), "다름", List.of("지점명"));
        clock.advance(java.time.Duration.ofMinutes(1));
        save(place("오름결 카페", "본점", "카페", "오션뷰"));

        assertThat(names(list("").get("targets"))).containsExactly("오름결 카페", "가방 가게", "책방 무사");
        assertThat(names(list("?sort=name").get("targets"))).containsExactly("가방 가게", "오름결 카페", "책방 무사");
        assertThat(names(list("?sort=count").get("targets")).get(0)).isEqualTo("오름결 카페");
        var kinds = (List<Map<String, Object>>) list("").get("kinds");
        assertThat(kinds).extracting(k -> k.get("name")).containsExactlyInAnyOrder("카페", "서점", "가방");
        var bookstoreKind = kinds.stream().filter(k -> k.get("name").equals("서점")).findFirst().orElseThrow().get("id");
        assertThat(names(list("?kind=" + bookstoreKind).get("targets"))).containsExactly("책방 무사");
        assertThat((List<Map<String, Object>>) list("").get("targets"))
                .filteredOn(c -> c.get("name").equals("책방 무사"))
                .singleElement().satisfies(c -> assertThat(c).containsEntry("kind", "서점").containsEntry("materialCount", 1));

        // 대상 검색: 이름·종류·대표 정보·직접 메모
        var bookstoreId = (String) link(bookstore).get("targetId");
        http.put().uri("/api/targets/{id}/memo", bookstoreId).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", "엄마 생일 선물 후보")).retrieve().toBodilessEntity();
        var byName = (List<Map<String, Object>>) list("?q=오름결").get("targets");
        assertThat(byName).singleElement().satisfies(c -> assertThat((String) c.get("match")).startsWith("이름 일치"));
        var byAttribute = (List<Map<String, Object>>) list("?q=가죽").get("targets");
        assertThat(byAttribute).singleElement().satisfies(c -> assertThat(c.get("match"))
                .isEqualTo("대표 정보 일치 · 분위기 ‘가죽’"));
        var byMemo = (List<Map<String, Object>>) list("?q=선물").get("targets");
        assertThat(byMemo).singleElement().satisfies(c -> assertThat((String) c.get("match")).startsWith("남긴 정보 일치"));
        assertThat((List<?>) list("?q=없는말").get("targets")).isEmpty();
    }

    @Test
    void targetDetailShowsRepresentativeValuesWithSourcesConflictsLinkedMaterialsAndMemo() {
        var first = save(place("오름결 카페", "본점", "카페", "오션뷰"));
        var target = (String) ((Map<String, Object>) item(first).get("link")).get("targetId");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        clock.advance(java.time.Duration.ofMinutes(1));
        var second = save(place("오름결 카페 본점", "본점", "카페", "숲뷰"));
        // 띄어쓰기만 다른 이름은 같은 값으로 모은다.
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("지점명"));
        clock.advance(java.time.Duration.ofMinutes(1));
        var third = save(place("오름결카페", "본점", "카페", "오션뷰"));

        var detail = get("/api/targets/" + target, token).getBody();

        assertThat(detail).containsEntry("name", "오름결 카페");
        var names = (Map<String, Object>) detail.get("names");
        // 이름이 둘이면 확정하지 않고 충돌로 보인다. 값마다 출처가 있다.
        assertThat(names).containsEntry("conflict", true);
        assertThat((List<Map<String, Object>>) names.get("values")).extracting(v -> v.get("value"))
                .containsExactly("오름결 카페", "오름결 카페 본점");
        var firstSources = (List<Map<String, Object>>) ((List<Map<String, Object>>) names.get("values")).get(0).get("sources");
        assertThat(firstSources).extracting(src -> src.get("materialId"))
                .containsExactly(first.toString(), third.toString());
        assertThat(firstSources.get(0)).containsEntry("basis", "original");
        var attributes = (List<Map<String, Object>>) detail.get("attributes");
        assertThat(attributes).singleElement().satisfies(a -> assertThat(a).containsEntry("key", "분위기")
                .containsEntry("conflict", true));
        assertThat((List<Map<String, Object>>) detail.get("materials")).extracting(m -> m.get("id"))
                .containsExactlyInAnyOrder(first.toString(), second.toString(), third.toString());

        var saved = http.put().uri("/api/targets/{id}/memo", target).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", "다음 달 다시 보기")).retrieve().toEntity(Map.class);
        assertThat(saved.getBody()).containsEntry("memo", "다음 달 다시 보기");

        // 다른 계정은 볼 수도 고칠 수도 없다.
        var other = signUp();
        assertThat(get("/api/targets/" + target, other).getStatusCode().value()).isEqualTo(404);
        assertThat(http.put().uri("/api/targets/{id}/memo", target).header(HttpHeaders.AUTHORIZATION, "Bearer " + other)
                .body(Map.of("memo", "x")).retrieve().toBodilessEntity().getStatusCode().value()).isEqualTo(404);
        assertThat(targets(other)).isEmpty();
    }
}
