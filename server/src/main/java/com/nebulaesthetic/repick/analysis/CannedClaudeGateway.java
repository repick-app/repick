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
public class CannedClaudeGateway implements ClaudeGateway {

    private static final ObjectMapper JSON = new ObjectMapper();

    // [로컬 시연 전용 — 커밋 금지] REPICK_RELAY_DIR가 있으면 요청을 폴더에 쓰고 사람(Claude Code)이 쓴 response.json을 기다린다.
    private static final String RELAY = System.getenv("REPICK_RELAY_DIR");
    private static final java.util.concurrent.atomic.AtomicInteger SEQ = new java.util.concurrent.atomic.AtomicInteger();

    public static String relay(String kind, String system, String schema, List<InputImage> images, String text) {
        try {
            var dir = java.nio.file.Path.of(RELAY, System.currentTimeMillis() + "-" + SEQ.incrementAndGet() + "-" + kind);
            java.nio.file.Files.createDirectories(dir);
            java.nio.file.Files.writeString(dir.resolve("system.txt"), system == null ? "" : system);
            java.nio.file.Files.writeString(dir.resolve("schema.json"), schema == null ? "" : schema);
            java.nio.file.Files.writeString(dir.resolve("text.txt"), text == null ? "" : text);
            for (int i = 0; i < images.size(); i++) {
                var ext = images.get(i).mediaType().replace("image/", "");
                java.nio.file.Files.write(dir.resolve("image-" + i + "." + ext), images.get(i).bytes());
            }
            java.nio.file.Files.writeString(dir.resolve("READY"), kind);
            var answer = dir.resolve("response.json");
            for (int i = 0; i < 1200 && !java.nio.file.Files.exists(answer); i++) Thread.sleep(200);
            if (!java.nio.file.Files.exists(answer)) {
                throw new GatewayException(ErrorClass.TRANSIENT, "relay timeout", null, null);
            }
            Thread.sleep(300);
            return java.nio.file.Files.readString(answer);
        } catch (java.io.IOException | InterruptedException e) {
            throw new GatewayException(ErrorClass.TRANSIENT, "relay failed: " + e.getMessage(), null, e);
        }
    }

    private static Extraction relayed(String json) {
        return new Extraction(json, 0, 0, 0, BigDecimal.ZERO, true);
    }

    @Override
    public Extraction extract(ExtractRequest request) {
        if (RELAY != null) return relayed(relay("extract", request.system(), request.schemaJson(), request.images(), request.text()));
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
        if (RELAY != null) return relayed(relay("judge", request.system(), request.schemaJson(), request.images(), request.text()));
        return new Extraction("{\"judgments\": []}", 0, 0, 0, BigDecimal.ZERO, true);
    }

    @Override
    public Evidence gatherEvidence(SearchRequest request) {
        if (RELAY != null) {
            try {
                var node = JSON.readTree(relay("evidence", request.system(), "", request.images(), request.text()));
                var items = new java.util.ArrayList<EvidenceItem>();
                for (var it : node.path("items")) items.add(new EvidenceItem(items.size() + 1, it.path("url").asText(), it.path("title").asText()));
                return new Evidence(items, node.path("notes").asText(""), relayed("{}"));
            } catch (JsonProcessingException e) {
                throw new GatewayException(ErrorClass.PERMANENT, "relay evidence json", null, e);
            }
        }
        return new Evidence(List.of(), "준비된 응답", new Extraction("{}", 0, 0, 0, BigDecimal.ZERO, true));
    }
}
