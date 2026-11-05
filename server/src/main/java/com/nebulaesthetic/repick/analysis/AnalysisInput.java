package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.storage.Images;
import com.nebulaesthetic.repick.storage.OriginalStore;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Instant;
import java.util.ArrayList;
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
    private static final ObjectMapper JSON = new ObjectMapper();
    /** 입력 지문에 넣는 링크 본문 앞부분 길이(설계 Q1) */
    static final int LINK_BODY_BASIS = 2000;

    private final JdbcClient db;
    private final OriginalStore originals;
    private final HeicConverter heic;

    AnalysisInput(JdbcClient db, OriginalStore originals, HeicConverter heic) {
        this.db = db;
        this.originals = originals;
        this.heic = heic;
    }

    /**
     * 분석 입력. 입력 지문은 AI에 들어간 입력만 해시한다(모델·프롬프트 버전·회차·AI 문구는 넣지 않는다).
     * 같은 지문이면 같은 근거라서, 사용자가 결정한 칸에 같은 근거의 제안을 다시 만들지 않는다.
     * `fingerprint`는 자료 입력(글과 이미지 바이트), `itemFingerprints`는 거기에 그 항목의 사용자 단서·보완 사진 ID를 더한
     * 항목 값의 지문이다(설계 Q1). 한 항목에 단서를 더해도 다른 항목의 지문은 바뀌지 않는다.
     * 링크 본문은 앞부분({@link #LINK_BODY_BASIS}자)만 지문에 넣는다(설계 Q1: 제목 + 앞부분). 본문 끝만 바뀌면 같은 근거다.
     * `usedLocation`: 이 입력에 사진의 촬영 위치가 들어갔는지(결과가 올 때 위치가 꺼져 있으면 적용하지 않는다).
     */
    record Prepared(List<ClaudeGateway.InputImage> images, String text, Map<String, Object> transform,
                    String fingerprint, Map<UUID, String> itemFingerprints, boolean usedLocation) {

        String fingerprintOf(UUID itemId) {
            return itemId == null ? fingerprint : itemFingerprints.getOrDefault(itemId, fingerprint);
        }
    }

    private static String sha256(String text, List<byte[]> parts) {
        try {
            var sha = MessageDigest.getInstance("SHA-256");
            sha.update(text.getBytes(StandardCharsets.UTF_8));
            for (var part : parts) {
                sha.update((byte) 0);
                sha.update(part);
            }
            return HexFormat.of().formatHex(sha.digest());
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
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
        // 링크 본문이 글에서 차지하는 자리(지문에 앞부분만 넣으려고)
        int bodyStart = 0;
        int bodyEnd = 0;
        List<ClaudeGateway.InputImage> images = List.of();
        switch (row.kind()) {
            case "text" -> text.append("자료 종류: 텍스트 메모\n\n").append(row.textBody());
            case "link" -> {
                text.append("자료 종류: 링크\nURL: ").append(row.url())
                        .append(row.memo() == null ? "" : "\n사용자 메모: " + row.memo());
                if ("fetched".equals(row.linkFetchStatus())) {
                    text.append("\n\n[확보한 페이지 내용]\n제목: ").append(row.linkTitle())
                            .append("\n본문:\n");
                    bodyStart = text.length();
                    text.append(row.linkBody());
                    bodyEnd = text.length();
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
        // 지문에는 링크 본문 앞부분만 넣는다(설계 Q1).
        var basis = bodyEnd - bodyStart > LINK_BODY_BASIS
                ? text.substring(0, bodyStart + LINK_BODY_BASIS) + text.substring(bodyEnd) : text.toString();
        var fingerprint = sha256(basis, images.stream().map(ClaudeGateway.InputImage::bytes).toList());
        var all = new ArrayList<>(images);
        var itemFingerprints = enrichments(materialId, fingerprint, text, all, transform);
        return Optional.of(new Prepared(List.copyOf(all), text.toString(), transform, fingerprint, itemFingerprints,
                row.locationEnabled() && "image".equals(row.kind())));
    }

    private record ItemClues(UUID id, String clues) {
    }

    private record Supplement(UUID id, UUID itemId, String originalKey, String contentType) {
    }

    /**
     * 단서를 보완한 항목마다 ‘보완한 항목’ 단락(원래 읽은 단서, 사용자가 더한 단서, 보완 사진 번호)을 글에 더하고
     * 보완 사진을 이미지에 붙인다. 항목별 지문을 돌려준다(보완이 없는 항목은 자료 지문을 쓴다).
     * 재분석·다시 시도도 같은 입력을 쓴다(보완한 항목이 보완 전 결과로 돌아가지 않게).
     */
    private Map<UUID, String> enrichments(UUID materialId, String base, StringBuilder text,
                                          List<ClaudeGateway.InputImage> images, Map<String, Object> transform) {
        var items = db.sql("select id, clues::text as clues from items where material_id = :id order by mention_no")
                .param("id", materialId).query(ItemClues.class).list();
        var supplements = db.sql("""
                        select s.id, s.supplement_for_item_id as item_id, s.original_key, s.content_type
                        from materials s join items i on i.id = s.supplement_for_item_id
                        where i.material_id = :id order by s.server_saved_at, s.id
                        """)
                .param("id", materialId).query(Supplement.class).list();
        var fingerprints = new LinkedHashMap<UUID, String>();
        for (var item : items) {
            var clues = clues(item.clues());
            var userClues = clues.stream().filter(c -> "user".equals(c.get("basis"))).map(c -> c.get("text")).toList();
            var photos = supplements.stream().filter(s -> s.itemId().equals(item.id())).toList();
            if (userClues.isEmpty() && photos.isEmpty()) continue;
            text.append("\n\n[보완한 항목]\n원래 읽은 단서: ").append(String.join(", ", clues.stream()
                    .filter(c -> !"user".equals(c.get("basis"))).map(c -> c.get("text")).toList()));
            if (!userClues.isEmpty()) text.append("\n사용자가 더한 단서: ").append(String.join(", ", userClues));
            // 지문에는 실제로 모델에 보낸 보완 사진만 넣는다(읽지 못해 뺀 사진은 새 근거가 아니다).
            var sent = new ArrayList<String>();
            for (var photo : photos) {
                var image = image(photo.originalKey(), photo.contentType());
                if (image.isEmpty()) {
                    transform.put("supplement_skipped", photo.id().toString());
                    continue;
                }
                images.add(image.get());
                sent.add(photo.id().toString());
                text.append("\n보완 사진: 함께 보낸 이미지 ").append(images.size()).append("번");
            }
            fingerprints.put(item.id(), sha256(base + "|" + String.join("\n", userClues) + "|"
                    + String.join(",", sent), List.of()));
        }
        if (!fingerprints.isEmpty()) transform.put("enriched_items", fingerprints.size());
        return fingerprints;
    }

    /** 보완 사진을 모델이 읽는 형식으로. 바꿀 수 없으면(HEIC 변환 불가) 비어 있다. */
    private Optional<ClaudeGateway.InputImage> image(String key, String type) {
        var bytes = originals.read(key);
        if (MODEL_READS.contains(type)) return Optional.of(new ClaudeGateway.InputImage(type, bytes));
        try {
            return Optional.of(new ClaudeGateway.InputImage("image/jpeg", heic.toJpeg(bytes)));
        } catch (HeicConverter.Unavailable e) {
            return Optional.empty();
        }
    }

    private static List<Map<String, String>> clues(String json) {
        try {
            return JSON.readValue(json, new TypeReference<>() {
            });
        } catch (Exception e) {
            return List.of();
        }
    }
}
