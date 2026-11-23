package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.S1Test;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;

import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 기능 ‘기존 분류값 다시 쓰기’(repick.features.class-vocabulary) */
class ClassVocabularyTest extends S1Test {

    String token;

    @BeforeEach
    void setUp() {
        runAllPendingJobs(); // 다른 테스트가 남긴 작업을 먼저 비운다
        token = signUp();
    }

    void uploadText(String text) {
        var form = new LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-03T01:00:00Z");
        form.add("text", text);
        var res = http.put().uri("/api/materials/{id}", UUID.randomUUID())
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(MediaType.MULTIPART_FORM_DATA).body(form).retrieve().toEntity(Map.class);
        assertThat(res.getStatusCode().value()).isEqualTo(200);
    }

    /** 그 글을 저장한 자료의 정리 A 요청(요청 글의 마지막 줄 = 저장한 글) */
    ClaudeGateway.ExtractRequest organizeRequest(String savedText) {
        return claude.requests.stream()
                .filter(r -> r.schemaJson().contains("descriptive_title") && AnalysisTest.lastLine(r).equals(savedText))
                .findFirst().orElseThrow();
    }

    @Test
    void theNextAnalysisIsToldTheClassificationValuesAlreadyUsedInThisLibrary() {
        claude.thenRespond(AnalysisTest.CAFE);
        uploadText("애월 카페 메모");
        runAllPendingJobs();
        // 처음에는 보여 줄 기존 값이 없어 단락을 붙이지 않는다.
        assertThat(organizeRequest("애월 카페 메모").system()).doesNotContain(ClassVocabulary.HEADER);

        uploadText("성수 커피 메모");
        runAllPendingJobs();

        var request = organizeRequest("성수 커피 메모");
        // 시·도/시·군·구로 읽히는 지역(제주 애월 → 제주특별자치도)은 이미 한 이름으로 정리되므로 목록에 넣지 않는다.
        assertThat(request.system()).contains(ClassVocabulary.HEADER).contains("종류: \"카페\"")
                .doesNotContain("제주특별자치도");
        // 기존 분류값은 자료 입력이 아니다. 요청 글(입력 지문의 바탕)에는 넣지 않는다.
        assertThat(request.text()).doesNotContain("기존 분류값");
    }

    @Test
    void classificationValuesOfAnotherLibraryAreNotShown() {
        claude.thenRespond(AnalysisTest.CAFE);
        uploadText("애월 카페 메모");
        runAllPendingJobs();

        token = signUp();
        uploadText("다른 보관함의 메모");
        runAllPendingJobs();

        assertThat(organizeRequest("다른 보관함의 메모").system()).doesNotContain(ClassVocabulary.HEADER);
    }
}
