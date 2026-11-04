package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.storage.OriginalStore;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.time.Clock;
import java.util.HexFormat;
import java.util.Map;
import java.util.UUID;

/** 링크 자료의 페이지 내용을 한 번 확보해 ‘확보한 외부 내용’으로 남긴다. URL 보관과는 따로 둔다. */
@Component
class LinkFetchStep {

    private final LinkFetcher fetcher;
    private final OriginalStore originals;
    private final JdbcClient db;
    private final AnalysisRuns runs;
    private final Clock clock;

    LinkFetchStep(LinkFetcher fetcher, OriginalStore originals, JdbcClient db, AnalysisRuns runs, Clock clock) {
        this.fetcher = fetcher;
        this.originals = originals;
        this.db = db;
        this.runs = runs;
        this.clock = clock;
    }

    private record Link(UUID accountId, String url, String linkFetchStatus) {
    }

    /** 링크 자료이고 아직 확보를 시도하지 않았으면 확보한다. 실패도 사유와 함께 남긴다. */
    void ensureFetched(JobQueue.Job job) {
        var link = db.sql("select account_id, url, link_fetch_status from materials where id = :id and kind = 'link'")
                .param("id", job.materialId()).query(Link.class).optional().orElse(null);
        if (link == null || link.linkFetchStatus() != null) return;
        var startedAt = clock.instant();
        var result = fetcher.fetch(link.url());
        switch (result) {
            case LinkFetcher.Fetched page -> {
                String imageKey = null;
                if (page.image() != null) {
                    imageKey = link.accountId() + "/" + job.materialId() + "-link-" + UUID.randomUUID();
                    originals.write(imageKey, page.image());
                }
                var saved = db.sql("""
                                update materials set link_fetch_status = 'fetched', link_title = :title, link_body = :body,
                                                     link_image_key = :image, link_content_hash = :hash
                                where id = :id and link_fetch_status is null
                                """)
                        .param("title", page.title()).param("body", page.body()).param("image", imageKey)
                        .param("hash", hash(page.title() + "\n" + page.body().substring(0, Math.min(1000, page.body().length()))))
                        .param("id", job.materialId()).update() == 1;
                if (!saved) {
                    // 다른 실행기가 먼저 남겼다. 이 시도에서 쓴 이미지는 버린다.
                    if (imageKey != null) originals.delete(imageKey);
                    return;
                }
                runs.record(job, "LINK_FETCH", null, startedAt, "ok", null);
            }
            case LinkFetcher.Failed failed -> {
                var saved = db.sql("""
                                update materials set link_fetch_status = 'failed', link_fetch_error = :error
                                where id = :id and link_fetch_status is null
                                """)
                        .param("error", failed.reason().code).param("id", job.materialId()).update() == 1;
                if (saved) runs.record(job, "LINK_FETCH", null, startedAt, "fetch_failed", Map.of("error", failed.reason().code));
            }
        }
    }

    private static String hash(String value) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256")
                    .digest(value.getBytes(StandardCharsets.UTF_8)));
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
