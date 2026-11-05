package com.nebulaesthetic.repick.linking;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;

import java.util.List;
import java.util.Map;
import java.util.UUID;


/** 연결 시험의 공통 준비: 가입, 정리 결과를 준비한 저장, 항목·대상·확인할 내용 읽기 */
@SuppressWarnings("unchecked")
public abstract class LinkFixture extends S1Test {

    @Autowired
    protected JdbcClient db;

    protected String token;

    @BeforeEach
    void signIn() {
        runAllPendingJobs();
        token = signUp();
    }

    protected String signUp() {
        var email = "link-" + UUID.randomUUID() + "@example.com";
        post("/api/auth/email/code", Map.of("email", email));
        return (String) post("/api/auth/email/session",
                Map.of("email", email, "code", mail.lastCodeFor(email), "deviceInstallId", "device-1"))
                .getBody().get("token");
    }

    /** 대상 항목 하나짜리 정리 결과 */
    protected static String mention(String name, String unit, String status) {
        return """
                {"material": {"page_kind": "상세/본문", "descriptive_title": "%1$s 소개", "summary": "요약",
                  "keywords": [], "source": {"title": "", "author_or_channel": "", "url": ""}, "unreadable_regions": []},
                 "mentions": [{"mention_no": 1, "legible_clues": [{"text": "%1$s %2$s", "location": "상단"}],
                   "target_name": "%1$s", "identity_unit": "%2$s", "target_type": "상품", "status": "%3$s",
                   "supplement_needed": "불필요", "attributes": [],
                   "classifications": [{"axis": "종류", "value": "신발", "basis": "추정"}], "reason": "이유"}]}
                """.formatted(name, unit, status);
    }

    protected UUID save(String json) {
        return save(json, token);
    }

    protected UUID save(String json, String as) {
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

    protected Map<String, Object> item(UUID material) {
        var org = (Map<String, Object>) get("/api/materials/" + material, token).getBody().get("organization");
        return ((List<Map<String, Object>>) org.get("items")).get(0);
    }

    protected List<Map<String, Object>> targets() {
        return targets(token);
    }

    protected List<Map<String, Object>> targets(String as) {
        return (List<Map<String, Object>>) get("/api/targets", as).getBody().get("targets");
    }

    protected Map<String, Object> link(UUID material) {
        return (Map<String, Object>) item(material).get("link");
    }

    protected List<Map<String, Object>> reviewTasks(UUID material) {
        var materials = (List<Map<String, Object>>) get("/api/review", token).getBody().get("materials");
        return materials.stream().filter(m -> ((Map<String, Object>) m.get("material")).get("id").equals(material.toString()))
                .findFirst().map(m -> (List<Map<String, Object>>) m.get("tasks")).orElse(List.of());
    }

    /** 이름·구분 단위가 같은 대상 둘을 만든다(두 번째는 기본 판단 ‘다름’으로 새 대상이 된다). */
    protected List<String> twoTargets() {
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        save(mention("나이키 에어 조던 1", "하이 OG", "식별"));
        return targets().stream().map(t -> (String) t.get("id")).toList();
    }

    /** 종류·속성을 정한 항목 하나 */
    protected static String place(String name, String unit, String kind, String attribute) {
        return mention(name, unit, "식별").replace("\"value\": \"신발\"", "\"value\": \"" + kind + "\"")
                .replace("\"attributes\": []", "\"attributes\": [{\"name\": \"분위기\", \"value\": \"" + attribute
                        + "\", \"basis\": \"추정\"}]");
    }

    protected Map<String, Object> list(String query) {
        return get("/api/targets" + query, token).getBody();
    }

    protected static List<Object> names(Object cards) {
        return ((List<Map<String, Object>>) cards).stream().map(c -> c.get("name")).toList();
    }

}
