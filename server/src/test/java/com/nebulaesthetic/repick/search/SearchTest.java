package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

class SearchTest extends S1Test {

    String token;

    @BeforeEach
    void signIn() {
        runAllPendingJobs(); // 다른 테스트가 남긴 작업을 먼저 비운다
        var email = "search-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        token = (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    static final String CAFE = """
            {"material": {"page_kind": "상세/본문", "descriptive_title": "제주 애월 바다가 보이는 카페 소개",
              "summary": "애월 해안 카페의 메뉴와 분위기를 소개한다.", "keywords": ["제주", "카페"],
              "source": {"title": "애월 카페 여행기", "author_or_channel": "여행채널",
                         "url": "https://blog.example.com/aewol"}, "unreadable_regions": []},
             "mentions": [{"mention_no": 1, "legible_clues": [{"text": "카페 봄날 애월점", "location": "상단 간판"}],
               "target_name": "카페 봄날", "identity_unit": "애월점", "target_type": "장소", "status": "식별",
               "supplement_needed": "불필요",
               "attributes": [{"name": "대표 메뉴", "value": "한라봉 에이드", "basis": "원본에서 읽음"}],
               "classifications": [{"axis": "종류", "value": "카페", "basis": "추정"}],
               "reason": "간판에 상호와 지점명이 보인다."}]}
            """;

    UUID organizedText(String text, String json) {
        claude.thenRespond(json);
        var id = upload(Map.of("kind", "text", "text", text), "2026-11-03T01:00:00Z");
        runAllPendingJobs();
        return id;
    }

    UUID upload(Map<String, String> fields, String savedAt) {
        var id = UUID.randomUUID();
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("inputPath", fields.get("kind") + "_input");
        form.add("savedAt", savedAt);
        fields.forEach(form::add);
        var res = http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return id;
    }

    @SuppressWarnings("unchecked")
    List<Map<String, Object>> search(String q) {
        var res = http.get().uri(b -> b.path("/api/search").queryParam("q", q).build())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
        return (List<Map<String, Object>>) res.getBody().get("materials");
    }

    @Test
    void aNameIsFoundEvenWhenSpacingDiffersAndTheMatchSaysWhere() {
        var cafe = organizedText("카페 캡처 메모", CAFE);
        organizedText("다른 메모", S1Test.FakeClaudeGateway.defaultJson("다른 메모"));

        var found = search("카페봄날");

        assertThat(found).extracting(m -> m.get("id")).containsExactly(cafe.toString());
        assertThat(found.getFirst().get("match")).isEqualTo(
                Map.of("field", "target_name", "item", "카페 봄날", "value", "카페 봄날"));
    }

    @Test
    void aTypoStillFindsTheName() {
        var cafe = organizedText("카페 캡처 메모", CAFE);
        organizedText("다른 메모", S1Test.FakeClaudeGateway.defaultJson("다른 메모"));

        var found = search("카패 봄날 애월");

        assertThat(found).extracting(m -> m.get("id")).containsExactly(cafe.toString());
        assertThat(found.getFirst().get("match")).asInstanceOf(org.assertj.core.api.InstanceOfAssertFactories.MAP)
                .containsEntry("item", "카페 봄날");
    }

    @Test
    void theSourceAuthorAndUrlDomainAreSearched() {
        var cafe = organizedText("카페 캡처 메모", CAFE);

        assertThat(search("여행채널")).singleElement().satisfies(m -> {
            assertThat(m.get("id")).isEqualTo(cafe.toString());
            assertThat(m.get("match")).isEqualTo(Map.of("field", "source_author", "value", "여행채널"));
        });
        assertThat(search("blog.example.com")).singleElement().extracting(m -> m.get("match"))
                .isEqualTo(Map.of("field", "source_domain", "value", "blog.example.com"));
    }

    @Test
    void aLinkMemoIsSearchedBeforeAnyOrganizing() {
        var link = upload(Map.of("kind", "link", "url", "http://127.0.0.1:9/menu", "memo", "엄마랑 같이 가기"),
                "2026-11-03T02:00:00Z");

        assertThat(search("엄마랑같이")).singleElement().satisfies(m -> {
            assertThat(m.get("id")).isEqualTo(link.toString());
            assertThat(m.get("match")).isEqualTo(Map.of("field", "memo", "value", "엄마랑 같이 가기"));
        });
    }

    @Test
    void anAttributeValueIsFoundWithItsNameAndItem() {
        var cafe = organizedText("카페 캡처 메모", CAFE);

        assertThat(search("한라봉에이드")).singleElement().satisfies(m -> {
            assertThat(m.get("id")).isEqualTo(cafe.toString());
            assertThat(m.get("match")).isEqualTo(
                    Map.of("field", "attribute", "key", "대표 메뉴", "item", "카페 봄날", "value", "한라봉 에이드"));
        });
    }

    @Test
    void resultsAreNewestSavedFirstAndAnEmptyResultSaysWhatWasSearched() {
        var newer = upload(Map.of("kind", "text", "text", "오름 산책 메모"), "2026-11-03T05:00:00Z");
        var older = upload(Map.of("kind", "text", "text", "오름 사진 메모"), "2026-11-01T05:00:00Z");

        assertThat(search("오름")).extracting(m -> m.get("id")).containsExactly(newer.toString(), older.toString());

        var res = http.get().uri(b -> b.path("/api/search").queryParam("q", "전혀 없는 단어").build())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token).retrieve().toEntity(Map.class).getBody();
        assertThat(res.get("materials")).isEqualTo(List.of());
        assertThat(res.get("scope")).isEqualTo(List.of("target_name", "identity_unit", "descriptive_title", "summary",
                "keyword", "memo", "text", "source_title", "source_author", "source_domain", "attribute",
                "classification", "link_body"));
    }

    @Test
    void quickTermsAreTheMostFrequentKeywordsInTheLibrary() {
        organizedText("첫 카페", CAFE);
        organizedText("둘째 카페", CAFE);
        organizedText("오름", CAFE.replace("[\"제주\", \"카페\"]", "[\"제주\", \"오름\"]"));

        var res = get("/api/search/quick-terms", token);

        assertThat(res.getStatusCode().value()).isEqualTo(200);
        assertThat(res.getBody().get("terms")).isEqualTo(List.of("제주", "카페", "오름"));
    }

    @Test
    void aShortValueThatIsOnlyPartOfALongerQueryIsNotATypoMatch() {
        var phone = organizedText("휴대폰 사진", """
                {"material": {"page_kind": "기타", "descriptive_title": "가방 사진", "summary": "요약",
                  "keywords": ["케이스"], "source": {"title": "", "author_or_channel": "", "url": ""},
                  "unreadable_regions": []},
                 "mentions": []}
                """);

        assertThat(search("아이폰 케이스")).extracting(m -> m.get("id")).doesNotContain(phone.toString());
        assertThat(search("케이스")).extracting(m -> m.get("id")).containsExactly(phone.toString());
    }
}
