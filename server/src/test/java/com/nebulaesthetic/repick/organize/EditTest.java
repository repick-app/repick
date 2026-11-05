package com.nebulaesthetic.repick.organize;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.util.LinkedMultiValueMap;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 정리 정보 수정·재분석 보호·변경 제안(#56)을 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class EditTest extends S1Test {

    @Autowired
    JdbcClient db;

    String token;

    static final String CAFE = """
            {"material": {"page_kind": "상세/본문", "descriptive_title": "제주 카페 소개",
              "summary": "카페 소개", "keywords": ["제주", "카페"],
              "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
             "mentions": [{"mention_no": 1, "legible_clues": [{"text": "오름결 카페", "location": "상단 간판"}],
               "target_name": "오름결 카페", "identity_unit": "", "target_type": "장소", "status": "식별",
               "supplement_needed": "불필요",
               "attributes": [{"name": "분위기", "value": "오션뷰", "basis": "추정"}],
               "classifications": [{"axis": "종류", "value": "카페", "basis": "추정"},
                                   {"axis": "지역", "value": "제주시", "basis": "원본에서 읽음"}],
               "reason": "간판"},
              {"mention_no": 2, "legible_clues": [{"text": "책방 무사", "location": "하단 사진"}],
               "target_name": "책방 무사", "identity_unit": "", "target_type": "장소", "status": "식별",
               "supplement_needed": "불필요", "attributes": [],
               "classifications": [{"axis": "종류", "value": "서점", "basis": "추정"}],
               "reason": "사진"}]}
            """;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        var email = "edit-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    UUID organized(String json) {
        claude.thenRespond(json);
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "메모 " + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();
        return id;
    }

    ResponseEntity<Map> edit(UUID id, Map<String, Object> body) {
        return http.put().uri("/api/materials/{id}/organization", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(body).retrieve().toEntity(Map.class);
    }

    Map<String, Object> organization(UUID id) {
        return (Map<String, Object>) get("/api/materials/" + id, token).getBody().get("organization");
    }

    static List<Map<String, Object>> items(Map<String, Object> org) {
        return (List<Map<String, Object>>) org.get("items");
    }

    static List<String> values(Object list) {
        return ((List<Map<String, Object>>) list).stream()
                .map(v -> (v.get("key").equals("") ? "" : v.get("key") + "=") + v.get("value") + "/" + v.get("basis"))
                .toList();
    }

    static Map<String, Object> materialEdit(String title, List<String> keywords, List<Map<String, String>> classes) {
        var body = new HashMap<String, Object>();
        body.put("itemId", null);
        body.put("descriptiveTitle", title);
        body.put("keywords", keywords);
        body.put("classifications", classes);
        return body;
    }

    static Map<String, Object> itemEdit(Object itemId, String name, List<Map<String, String>> classes,
                                        List<Map<String, String>> attributes) {
        var body = new HashMap<String, Object>();
        body.put("itemId", itemId);
        body.put("name", name);
        body.put("classifications", classes);
        body.put("attributes", attributes);
        return body;
    }

    @Test
    void materialScopeEditReplacesValuesAndMarksThemAsUser() {
        var id = organized(CAFE);

        var res = edit(id, materialEdit("제주 카페와 서점 추천", List.of("제주", "독립서점"),
                List.of(Map.of("axis", "topic", "value", "여행"))));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle"))
                .containsEntry("value", "제주 카페와 서점 추천").containsEntry("basis", "user");
        // 바꾸지 않은 값은 원래 근거 종류를 그대로 둔다.
        assertThat(values(org.get("keywords"))).containsExactlyInAnyOrder("제주/inferred", "독립서점/user");
        assertThat(values(org.get("classifications"))).containsExactly("topic=여행/user");
        // 항목 값은 바뀌지 않는다.
        assertThat(values(items(org).get(0).get("classifications")))
                .containsExactlyInAnyOrder("kind=카페/inferred", "region=제주시/original");
    }

    @Test
    void itemScopeEditChangesOnlyThatItem() {
        var id = organized(CAFE);
        var cafe = items(organization(id)).get(0);

        var res = edit(id, itemEdit(cafe.get("id"), "오름결 카페 본점",
                List.of(Map.of("axis", "kind", "value", "카페")),
                List.of(Map.of("name", "분위기", "value", "오션뷰"), Map.of("name", "주차", "value", "가능"))));

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var org = organization(id);
        var edited = items(org).get(0);
        assertThat((Map<String, Object>) edited.get("name"))
                .containsEntry("value", "오름결 카페 본점").containsEntry("basis", "user");
        // 지운 지역은 사라지고, 그대로 둔 값은 원래 근거 종류다.
        assertThat(values(edited.get("classifications"))).containsExactly("kind=카페/inferred");
        assertThat(values(edited.get("attributes"))).containsExactlyInAnyOrder("분위기=오션뷰/inferred", "주차=가능/user");
        // 다른 항목과 자료 전체 값은 그대로다.
        var other = items(org).get(1);
        assertThat((Map<String, Object>) other.get("name")).containsEntry("value", "책방 무사");
        assertThat(values(other.get("classifications"))).containsExactly("kind=서점/inferred");
        assertThat((Map<String, Object>) org.get("descriptiveTitle")).containsEntry("basis", "inferred");
    }

    @Test
    void rejectedEditChangesNothing() {
        var id = organized(CAFE);
        var cafe = items(organization(id)).get(0);
        var before = organization(id);

        // 앞 칸은 올바르지만 속성 하나가 비어 있으면 전부 저장하지 않는다.
        var res = edit(id, itemEdit(cafe.get("id"), "새 이름", List.of(),
                List.of(Map.of("name", "분위기", "value", " "))));
        assertThat(res.getStatusCode().value()).isEqualTo(400);
        assertThat(res.getBody()).containsEntry("error", "organization_invalid");
        // 다른 자료의 항목으로는 고칠 수 없다.
        var otherMaterial = organized(CAFE);
        var foreign = items(organization(otherMaterial)).get(0).get("id");
        assertThat(edit(id, itemEdit(foreign, "새 이름", List.of(), List.of())).getBody())
                .containsEntry("error", "item_not_found");

        assertThat(organization(id)).isEqualTo(before);
    }

    ResponseEntity<Map> reanalyze(UUID id) {
        return http.post().uri("/api/materials/{id}/reanalyze", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().toEntity(Map.class);
    }

    /** 같은 입력으로 다시 분석한다. 모델은 다른 문구를 낼 수 있다. */
    void reanalyzeWith(UUID id, String json) {
        claude.thenRespond(json);
        assertThat(reanalyze(id).getStatusCode().value()).isEqualTo(202);
        runAllPendingJobs();
    }

    static List<Map<String, Object>> proposals(Map<String, Object> scope) {
        return (List<Map<String, Object>>) scope.get("proposals");
    }

    @Test
    void reanalysisKeepsUserValuesAndDoesNotRestoreRemovedOnes() {
        var id = organized(CAFE);
        var cafe = items(organization(id)).get(0);
        edit(id, materialEdit("내 제목", List.of("제주"), List.of()));
        edit(id, itemEdit(cafe.get("id"), "오름결", List.of(Map.of("axis", "kind", "value", "카페")),
                List.of(Map.of("name", "분위기", "value", "오션뷰"))));

        // 같은 입력이라 같은 근거다. 문구가 달라도 제안을 만들지 않는다.
        reanalyzeWith(id, CAFE.replace("제주 카페 소개", "제주의 카페를 소개하는 글"));

        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle")).containsEntry("value", "내 제목");
        assertThat(values(org.get("keywords"))).containsExactly("제주/inferred");
        assertThat(proposals(org)).isEmpty();
        // 항목은 같은 항목으로 이어지고, 지운 지역은 되살아나지 않는다.
        var again = items(org).get(0);
        assertThat(again.get("id")).isEqualTo(cafe.get("id"));
        assertThat((Map<String, Object>) again.get("name")).containsEntry("value", "오름결");
        assertThat(values(again.get("classifications"))).containsExactly("kind=카페/inferred");
        assertThat(proposals(again)).isEmpty();
        // 사용자가 고치지 않은 칸은 새 결과로 바뀐다.
        assertThat((Map<String, Object>) org.get("summary")).containsEntry("value", "카페 소개");
    }

    /** 정리 전에 제목을 고쳐 두면, 처음 온 AI 제목은 이 칸에 대한 새 근거라 변경 제안이 된다. */
    UUID withTitleProposal() {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "메모 " + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        assertThat(edit(id, materialEdit("가방과 신발 사진", List.of(), List.of())).getStatusCode().value())
                .isEqualTo(200);
        claude.thenRespond(CAFE);
        runAllPendingJobs();
        return id;
    }

    ResponseEntity<Map> decide(UUID id, Object itemId, String decision) {
        var body = new HashMap<String, Object>();
        body.put("itemId", itemId);
        body.put("decision", decision);
        return http.post().uri("/api/materials/{id}/proposals", id)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).body(body).retrieve().toEntity(Map.class);
    }

    Map<String, Object> review() {
        return get("/api/review", token).getBody();
    }

    @Test
    void differentResultOnUserDecidedValueBecomesProposalOnce() {
        var id = withTitleProposal();

        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle"))
                .containsEntry("value", "가방과 신발 사진").containsEntry("basis", "user");
        assertThat(proposals(org)).singleElement().satisfies(p -> assertThat(p)
                .containsEntry("field", "descriptive_title").containsEntry("value", "제주 카페 소개")
                .containsEntry("basis", "inferred").containsEntry("state", "proposed"));

        // 같은 근거로 다시 분석해도 제안이 늘지 않는다.
        reanalyzeWith(id, CAFE.replace("제주 카페 소개", "제주 카페 안내"));
        assertThat(proposals(organization(id))).extracting(p -> p.get("value")).containsExactly("제주 카페 소개");
    }

    @Test
    void keepingCurrentValueIsNotAskedAgainWithTheSameBasis() {
        var id = withTitleProposal();
        assertThat(review()).containsEntry("badge", 1);

        var res = decide(id, null, "keep");

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle")).containsEntry("value", "가방과 신발 사진");
        assertThat(proposals(org)).isEmpty();
        assertThat(review()).containsEntry("badge", 0);
        reanalyzeWith(id, CAFE.replace("제주 카페 소개", "제주 카페 다른 문구"));
        assertThat(proposals(organization(id))).isEmpty();
        // 이미 처리한 제안을 다시 처리하려 하면 알린다.
        assertThat(decide(id, null, "apply").getStatusCode().value()).isEqualTo(404);
    }

    @Test
    void applyingProposalReplacesValueAndRecordsResponseAndResultSeparately() {
        var id = withTitleProposal();

        var res = decide(id, null, "apply");

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        var org = organization(id);
        assertThat((Map<String, Object>) org.get("descriptiveTitle"))
                .containsEntry("value", "제주 카페 소개").containsEntry("basis", "inferred");
        assertThat(proposals(org)).isEmpty();
        // 수락과 적용 완료를 따로 남긴다.
        assertThat(db.sql("""
                        select event_type || ':' || (payload ->> 'decision') from activity_events
                        where subject_id = :material order by id
                        """)
                .param("material", id.toString()).query(String.class).list())
                .containsExactly("proposal_response:apply", "proposal_result:apply");
        assertThat(db.sql("select payload ->> 'result' from activity_events where subject_id = :m and event_type = 'proposal_result'")
                .param("m", id.toString()).query(String.class).single()).isEqualTo("applied");
        reanalyzeWith(id, CAFE.replace("제주 카페 소개", "또 다른 제목"));
        assertThat(proposals(organization(id))).isEmpty();
    }

    @Test
    void reviewGroupsTasksByMaterialAndSeparatesProblems() {
        var proposed = withTitleProposal();
        claude.thenFail(com.nebulaesthetic.repick.analysis.ClaudeGateway.ErrorClass.PERMANENT);
        var failed = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T02:00:00Z");
        form.add("text", "실패할 메모");
        http.put().uri("/api/materials/{id}", failed).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        runAllPendingJobs();

        var review = review();

        // 배지는 확인 필요 자료 수만 센다.
        assertThat(review).containsEntry("badge", 1);
        var materials = (List<Map<String, Object>>) review.get("materials");
        assertThat(materials).extracting(m -> ((Map<String, Object>) m.get("material")).get("id"))
                .containsExactlyInAnyOrder(proposed.toString(), failed.toString());
        var byId = new HashMap<String, List<Map<String, Object>>>();
        materials.forEach(m -> byId.put((String) ((Map<String, Object>) m.get("material")).get("id"),
                (List<Map<String, Object>>) m.get("tasks")));
        assertThat(byId.get(proposed.toString())).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("category", "confirm").containsEntry("kind", "value_proposal")
                .containsEntry("count", 1));
        assertThat(byId.get(failed.toString())).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("category", "problem").containsEntry("kind", "processing_failed"));
    }

    static String withKind(String kind) {
        return CAFE.replace("{\"axis\": \"종류\", \"value\": \"카페\"", "{\"axis\": \"종류\", \"value\": \"" + kind + "\"");
    }

    Map<String, Long> kindCounts() {
        var classes = (List<Map<String, Object>>) get("/api/search/conditions", token).getBody().get("classes");
        var counts = new HashMap<String, Long>();
        classes.stream().filter(c -> c.get("axis").equals("kind"))
                .forEach(c -> counts.put((String) c.get("name"), ((Number) c.get("materials")).longValue()));
        return counts;
    }

    @Test
    void aiValuesMergeOnlyIntoSimilarAiValuesNeverIntoUserValues() {
        organized(withKind("Book Cafe"));
        // 전각·대소문자·띄어쓰기만 다른 AI 값은 같은 분류값으로 합친다.
        organized(withKind("ＢＯＯＫ　ＣＡＦＥ"));
        organized(withKind("BookCafe"));
        // 사용자가 만든 값에는 비슷하다는 이유로 합치지 않는다.
        var mine = organized(CAFE);
        var item = items(organization(mine)).get(0);
        edit(mine, itemEdit(item.get("id"), "오름결 카페", List.of(Map.of("axis", "kind", "value", "책 카페")),
                List.of()));
        organized(withKind("책카페"));

        assertThat(kindCounts()).containsEntry("Book Cafe", 3L).containsEntry("책 카페", 1L)
                .containsEntry("책카페", 1L);
    }

    @Test
    void addSuggestsValuesAlreadyInTheLibrary() {
        organized(CAFE);
        organized(withKind("북카페"));

        var res = get("/api/values?field=classification&key=kind&q=카페", token);

        assertThat((List<String>) res.getBody().get("values")).containsExactlyInAnyOrder("카페", "북카페");
        assertThat((List<String>) get("/api/values?field=keyword", token).getBody().get("values"))
                .containsExactlyInAnyOrder("제주", "카페");
    }

    @Test
    void applyingAProposalReplacesTheWholeSlotWithTheNewResult() {
        // 정리 전에 키워드를 정해 두면, 다른 키워드 묶음이 칸 전체의 변경 제안이 된다.
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "메모 " + id);
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toBodilessEntity();
        edit(id, materialEdit(null, List.of("내 키워드", "제주"), List.of()));
        claude.thenRespond(CAFE);
        runAllPendingJobs();

        var org = organization(id);
        assertThat(values(org.get("keywords"))).containsExactlyInAnyOrder("내 키워드/user", "제주/user");
        // 지금 값과 같은 ‘제주’도 새 결과의 일부라 함께 보인다.
        assertThat(proposals(org)).extracting(p -> p.get("field") + ":" + p.get("value"))
                .containsExactlyInAnyOrder("keyword:제주", "keyword:카페");

        decide(id, null, "apply");

        org = organization(id);
        assertThat(values(org.get("keywords"))).containsExactlyInAnyOrder("제주/inferred", "카페/inferred");
        assertThat(proposals(org)).isEmpty();
    }

    @Test
    void anItemTheUserEditedStaysAsItWasWhenReanalysisNoLongerFindsIt() {
        var id = organized(CAFE);
        var cafe = items(organization(id)).get(0);
        edit(id, itemEdit(cafe.get("id"), "오름결 카페", List.of(Map.of("axis", "kind", "value", "카페")),
                List.of(Map.of("name", "분위기", "value", "오션뷰"))));

        // 새 결과에는 책방 무사만 있다.
        var onlyBookstore = CAFE.substring(0, CAFE.indexOf("\"mentions\": [") + "\"mentions\": [".length())
                + CAFE.substring(CAFE.indexOf("{\"mention_no\": 2"));
        reanalyzeWith(id, onlyBookstore);

        var items = items(organization(id));
        assertThat(items).extracting(i -> ((Map<String, Object>) i.get("name")).get("value"))
                .containsExactlyInAnyOrder("오름결 카페", "책방 무사");
        var kept = items.stream().filter(i -> i.get("id").equals(cafe.get("id"))).findFirst().orElseThrow();
        assertThat(values(kept.get("classifications"))).containsExactly("kind=카페/inferred");
        assertThat(values(kept.get("attributes"))).containsExactly("분위기=오션뷰/inferred");
    }

    @Test
    void aFailureHalfwayThroughSavingLeavesEveryValueAsItWas() {
        var id = organized(CAFE);
        var cafe = items(organization(id)).get(0);
        var before = organization(id);
        // 이름을 먼저 바꾼 뒤 속성 값을 넣을 때 DB 오류가 나게 한다.
        db.sql("""
                create or replace function pg_temp_fail() returns trigger language plpgsql as $$
                begin raise exception 'injected'; end $$""").update();
        db.sql("""
                create trigger edit_test_fail before insert on info_values
                for each row when (new.value_text = '__fail__') execute function pg_temp_fail()""").update();
        try {
            var res = edit(id, itemEdit(cafe.get("id"), "새 이름", List.of(Map.of("axis", "kind", "value", "카페")),
                    List.of(Map.of("name", "분위기", "value", "__fail__"))));
            assertThat(res.getStatusCode().is5xxServerError()).isTrue();
        } finally {
            db.sql("drop trigger edit_test_fail on info_values").update();
            db.sql("drop function pg_temp_fail()").update();
        }

        assertThat(organization(id)).isEqualTo(before);
    }

    @Test
    void keepingIsRecordedAsAResponseAndAResultNotAsAnApplication() {
        var id = withTitleProposal();

        decide(id, null, "keep");
        // 남은 제안이 없으면 응답도 남기지 않는다.
        assertThat(decide(id, null, "keep").getStatusCode().value()).isEqualTo(404);

        assertThat(db.sql("""
                        select event_type || ':' || (payload ->> 'decision') || ':' || coalesce(payload ->> 'result', '')
                        from activity_events where subject_id = :material order by id
                        """)
                .param("material", id.toString()).query(String.class).list())
                .containsExactly("proposal_response:keep:", "proposal_result:keep:kept");
    }

    @Test
    void anItemThatIsNotPartOfTheMaterialIsReportedAsSuch() {
        var id = organized(CAFE);
        var res = edit(id, itemEdit(UUID.randomUUID(), "이름", List.of(), List.of()));
        assertThat(res.getStatusCode().value()).isEqualTo(404);
        assertThat(res.getBody()).containsEntry("error", "item_not_found");
    }
}
