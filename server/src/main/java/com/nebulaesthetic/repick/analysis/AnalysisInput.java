package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.storage.OriginalStore;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.time.Instant;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.UUID;

/** 자료를 분석 입력(이미지·텍스트)으로 준비한다. */
@Component
class AnalysisInput {

    /** Claude가 직접 받는 이미지 형식 */
    private static final Set<String> MODEL_READS = Set.of("image/jpeg", "image/png", "image/gif", "image/webp");

    private final JdbcClient db;
    private final OriginalStore originals;
    private final HeicConverter heic;

    AnalysisInput(JdbcClient db, OriginalStore originals, HeicConverter heic) {
        this.db = db;
        this.originals = originals;
        this.heic = heic;
    }

    record Prepared(List<ClaudeGateway.InputImage> images, String text, Map<String, Object> transform) {
    }

    private record Row(String kind, String textBody, String url, String memo, String contentType, String originalKey,
                       Instant capturedAt, Double captureLat, Double captureLng, boolean locationEnabled) {
    }

    static class Unusable extends Exception {
        Unusable(String message) {
            super(message);
        }
    }

    /** 자료가 지워졌으면 비어 있다. */
    Optional<Prepared> prepare(UUID materialId) throws Unusable {
        var found = db.sql("""
                        select kind, text_body, url, memo, content_type, original_key, captured_at,
                               capture_lat, capture_lng, location_enabled
                        from materials where id = :id
                        """)
                .param("id", materialId).query(Row.class).optional();
        if (found.isEmpty()) return Optional.empty();
        var row = found.get();
        var transform = new LinkedHashMap<String, Object>();
        var text = new StringBuilder();
        List<ClaudeGateway.InputImage> images = List.of();
        switch (row.kind()) {
            case "text" -> text.append("자료 종류: 텍스트 메모\n\n").append(row.textBody());
            // shortcut: 링크는 URL과 메모만 보낸다. 페이지 내용 확보는 #50에서 붙인다.
            case "link" -> text.append("자료 종류: 링크\nURL: ").append(row.url())
                    .append(row.memo() == null ? "" : "\n사용자 메모: " + row.memo());
            default -> {
                var bytes = originals.read(row.originalKey());
                var type = row.contentType();
                if (!MODEL_READS.contains(type)) {
                    try {
                        bytes = heic.toJpeg(bytes);
                    } catch (HeicConverter.Unavailable e) {
                        throw new Unusable(e.getMessage());
                    }
                    transform.put("converted", type + " -> image/jpeg");
                    type = "image/jpeg";
                }
                images = List.of(new ClaudeGateway.InputImage(type, bytes));
                text.append("자료 종류: 사진");
                if (row.capturedAt() != null) text.append("\n촬영 시각: ").append(row.capturedAt());
                // 위치는 그 사진의 위치 사용이 켜져 있을 때만 넣는다.
                if (row.locationEnabled()) {
                    text.append("\n촬영 위치: ").append(row.captureLat()).append(", ").append(row.captureLng());
                    transform.put("location", true);
                }
            }
        }
        return Optional.of(new Prepared(images, text.toString(), transform));
    }
}
