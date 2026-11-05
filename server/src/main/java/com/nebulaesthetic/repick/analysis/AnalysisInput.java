package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.storage.Images;
import com.nebulaesthetic.repick.storage.OriginalStore;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.HexFormat;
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

        /**
         * 입력 지문: AI에 들어간 입력(글과 이미지 바이트)만 해시한다. 모델·프롬프트 버전·회차·AI 문구는 넣지 않는다.
         * 같은 지문이면 같은 근거라서, 사용자가 결정한 칸에 같은 근거의 제안을 다시 만들지 않는다.
         * shortcut: 링크 본문은 모델에 보낸 글 전체를 해시한다(설계 Q1은 제목 + 앞부분). 본문 끝만 바뀌어도 새 근거가 된다.
         * 링크 다시 확보(#59 등)가 생기면 Q1대로 줄인다.
         */
        String fingerprint() {
            try {
                var sha = MessageDigest.getInstance("SHA-256");
                sha.update(text.getBytes(StandardCharsets.UTF_8));
                for (var image : images) {
                    sha.update((byte) 0);
                    sha.update(image.bytes());
                }
                return HexFormat.of().formatHex(sha.digest());
            } catch (NoSuchAlgorithmException e) {
                throw new IllegalStateException(e);
            }
        }
    }

    private record Row(String kind, String textBody, String url, String memo, String contentType, String originalKey,
                       Instant capturedAt, Double captureLat, Double captureLng, boolean locationEnabled,
                       String linkFetchStatus, String linkTitle, String linkBody, String linkImageKey,
                       String sharedUrl, String sharedText) {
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
                               capture_lat, capture_lng, location_enabled,
                               link_fetch_status, link_title, link_body, link_image_key, shared_url, shared_text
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
            case "link" -> {
                text.append("자료 종류: 링크\nURL: ").append(row.url())
                        .append(row.memo() == null ? "" : "\n사용자 메모: " + row.memo());
                if ("fetched".equals(row.linkFetchStatus())) {
                    text.append("\n\n[확보한 페이지 내용]\n제목: ").append(row.linkTitle())
                            .append("\n본문:\n").append(row.linkBody());
                    if (row.linkImageKey() != null) {
                        var bytes = originals.read(row.linkImageKey());
                        var type = Images.detectType(bytes).filter(MODEL_READS::contains);
                        if (type.isPresent()) {
                            images = List.of(new ClaudeGateway.InputImage(type.get(), bytes));
                            transform.put("link_image", type.get());
                        }
                    }
                } else {
                    // 페이지를 못 읽었으면 URL만으로 정리한다.
                    text.append("\n\n(페이지 내용을 읽지 못함 — URL만 보고 정리한다)");
                }
            }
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
                // 공유로 사진과 함께 실제로 받은 링크·글은 출처 단서다(링크 내용은 확보하지 않는다).
                if (row.sharedUrl() != null) text.append("\n함께 받은 링크: ").append(row.sharedUrl());
                if (row.sharedText() != null) text.append("\n함께 받은 글: ").append(row.sharedText());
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
