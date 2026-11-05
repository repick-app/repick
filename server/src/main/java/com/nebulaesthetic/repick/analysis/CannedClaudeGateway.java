package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.util.List;
import java.util.Map;

/**
 * 준비된 응답 모드(부하 시험용). 모델을 부르지 않고 스키마에 맞는 고정 정리 결과를 바로 돌려준다.
 * 실행 기록에는 canned_response = true로 남는다. 이 모드의 속도는 실제 AI 속도가 아니다.
 */
@Component
@ConditionalOnProperty(prefix = "repick.analysis", name = "canned-responses", havingValue = "true")
class CannedClaudeGateway implements ClaudeGateway {

    private static final ObjectMapper JSON = new ObjectMapper();

    @Override
    public Extraction extract(ExtractRequest request) {
        // 자료마다 결과가 달라지도록 입력의 마지막 줄(저장한 텍스트)을 제목에 쓴다.
        var line = request.text().lines().reduce((a, b) -> b).orElse("");
        var output = Map.of(
                "material", Map.of("page_kind", "기타", "descriptive_title", "준비된 응답: " + line,
                        "summary", "준비된 응답", "keywords", List.of("준비된 응답"),
                        "source", Map.of("title", "", "author_or_channel", "", "url", ""),
                        "unreadable_regions", List.of()),
                "mentions", List.of());
        try {
            return new Extraction(JSON.writeValueAsString(output), 0, 0, 0, BigDecimal.ZERO, true);
        } catch (JsonProcessingException e) {
            throw new IllegalStateException(e);
        }
    }

    /** 준비된 응답에는 항목이 없어 연결 판단을 부르지 않는다. 불리면 모두 보류로 답한다(자동 연결하지 않음). */
    @Override
    public Extraction judgeLinks(ExtractRequest request) {
        return new Extraction("{\"judgments\": []}", 0, 0, 0, BigDecimal.ZERO, true);
    }

    @Override
    public Evidence gatherEvidence(SearchRequest request) {
        return new Evidence(List.of(), "준비된 응답", new Extraction("{}", 0, 0, 0, BigDecimal.ZERO, true));
    }
}
