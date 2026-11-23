package com.nebulaesthetic.repick.analysis;

import com.fasterxml.jackson.annotation.JsonInclude;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.PropertyNamingStrategies;
import org.springframework.core.io.ClassPathResource;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.math.BigDecimal;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Duration;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/**
 * 분석 B: A 결과에서 후보·판단 불가이면서 보완이 필요한 항목만 웹 검색으로 근거를 모으고(B1),
 * 번호 붙은 근거로 같은 스키마를 다시 쓴다(B2). 작업 전체 한도에 닿거나 어느 단계든 실패하면 A 결과를 그대로 쓴다.
 */
@Component
class SearchSupplement {

    static final String B1_PROMPT_VERSION = "b1-2026-11-04";
    static final String B2_PROMPT_VERSION = "b2-2026-11-05";
    static final String B2_SCHEMA_VERSION = "b2-v1-2026-11-05";
    // 모델에 보내는 정리 결과는 스키마와 같은 snake_case로 쓰고, 비어 있는 evidence_refs는 빼고 보낸다.
    private static final ObjectMapper JSON = new ObjectMapper()
            .setPropertyNamingStrategy(PropertyNamingStrategies.SNAKE_CASE)
            .setSerializationInclusion(JsonInclude.Include.NON_NULL);

    private final ClaudeGateway gateway;
    private final AnalysisRuns runs;
    private final JdbcClient db;
    private final Clock clock;
    private final AnalysisProperties props;
    private final PromptAddons addons;
    private final String b1System = resource("analysis/prompt-b1-v1.txt");
    private final String b2System = resource("analysis/prompt-b2-v1.txt");
    private final String b2Schema = resource("analysis/schema-b2-v1.json");

    SearchSupplement(ClaudeGateway gateway, AnalysisRuns runs, JdbcClient db, Clock clock, AnalysisProperties props,
                     PromptAddons addons) {
        this.gateway = gateway;
        this.runs = runs;
        this.db = db;
        this.clock = clock;
        this.props = props;
        this.addons = addons;
    }

    /** 항목별 검색 결과 구분, 그 항목이 인용한 근거, 검색 전(A) 항목 */
    record Searched(String outcome, List<ClaudeGateway.EvidenceItem> cited, OrganizeOutput.Mention before) {
    }

    record Result(OrganizeOutput output, Map<Integer, Searched> searched) {
    }

    private record Usage(int searches, BigDecimal cost, long elapsedMs) {
    }

    Result run(JobQueue.Job job, AnalysisInput.Prepared prepared, OrganizeOutput a) {
        var targets = a.mentions().stream().filter(OrganizeOutput.Mention::needsSearch).toList();
        if (targets.isEmpty()) return new Result(a, Map.of());
        // A만으로 한도에 닿았으면 검색하지 않았다는 것을 항목에 남긴다.
        if (reached(job, true, true)) return all(a, targets, "search_failed");
        var targetNos = targets.stream().map(OrganizeOutput.Mention::mentionNo).toList();

        // B1: 근거 수집
        var startedAt = clock.instant();
        ClaudeGateway.Evidence evidence;
        try {
            evidence = gateway.gatherEvidence(new ClaudeGateway.SearchRequest(props.model(), props.maxTokens(),
                    b1System, prepared.images(), prepared.text() + "\n\n[확인이 필요한 대상]\n" + json(targets),
                    targetNos, searchesLeft(job)));
        } catch (ClaudeGateway.GatewayException e) {
            // 예산 소진도 검색 실패로 보고 A 결과로 적용한다(이미 받은 정리를 버리지 않는다). 다음 작업은 A에서 기다린다.
            runs.record(job, "B1", call(B1_PROMPT_VERSION, null, prepared, e.partial), startedAt, e.errorClass.outcome, null);
            return all(a, targets, "search_failed");
        }
        runs.record(job, "B1", call(B1_PROMPT_VERSION, null, prepared, evidence.usage()), startedAt, "ok",
                Map.of("evidence", evidence.items(), "notes", evidence.notes()));
        if (evidence.items().isEmpty()) return all(a, targets, "search_no_candidates");
        // B2는 검색하지 않으므로 검색 횟수가 아닌 비용·시간만 본다.
        if (reached(job, false, true)) return all(a, targets, "search_failed");

        // B2: 근거 번호로 다시 쓰기
        var list = evidence.items().stream()
                .map(e -> "[" + e.refNo() + "] " + e.title() + " " + e.url()).collect(Collectors.joining("\n"));
        var text = prepared.text() + "\n\n[앞 단계 정리 결과]\n" + json(a) + "\n\n[확인이 필요한 대상 번호]\n" + targetNos
                + "\n\n[검색 근거]\n" + list + "\n\n[검색 메모]\n" + evidence.notes();
        startedAt = clock.instant();
        ClaudeGateway.Extraction b2;
        try {
            b2 = gateway.extract(new ClaudeGateway.ExtractRequest(props.model(), props.maxTokens(),
                    // B2도 정리를 다시 쓰므로 정리 A와 같은 덧붙임을 붙인다.
                    b2System + addons.forMaterial(job.accountId(), job.materialId()).text(), b2Schema,
                    prepared.images(), text));
        } catch (ClaudeGateway.GatewayException e) {
            runs.record(job, "B2", call(B2_PROMPT_VERSION, B2_SCHEMA_VERSION, prepared, e.partial), startedAt,
                    e.errorClass.outcome, null);
            return all(a, targets, "search_failed");
        }
        var refs = evidence.items().stream().collect(Collectors.toMap(ClaudeGateway.EvidenceItem::refNo, e -> e));
        OrganizeOutput rewritten;
        try {
            rewritten = OrganizeOutput.parse(b2.json());
            checkRefs(rewritten, targetNos, refs);
        } catch (OrganizeOutput.Invalid e) {
            runs.record(job, "B2", call(B2_PROMPT_VERSION, B2_SCHEMA_VERSION, prepared, b2), startedAt,
                    ClaudeGateway.ErrorClass.SCHEMA_VIOLATION.outcome, Map.of("rejected", e.getMessage()));
            return all(a, targets, "search_failed");
        }
        runs.record(job, "B2", call(B2_PROMPT_VERSION, B2_SCHEMA_VERSION, prepared, b2), startedAt, "ok", null);
        // B2까지 써서 한도를 넘었으면 명세대로 A 결과로 적용한다.
        if (reached(job, false, false)) return all(a, targets, "search_failed");
        return merge(a, rewritten, targetNos, refs);
    }

    /** 확정(식별) 항목은 근거 번호가 반드시 있어야 하고, 어느 항목이든 목록에 없는 번호는 거부한다. */
    private static void checkRefs(OrganizeOutput out, List<Integer> targetNos,
                                  Map<Integer, ClaudeGateway.EvidenceItem> refs) throws OrganizeOutput.Invalid {
        for (var m : out.mentions()) {
            var cited = OrganizeOutput.nonNull(m.evidenceRefs());
            if (!refs.keySet().containsAll(cited)) {
                throw new OrganizeOutput.Invalid("unknown evidence ref in mention " + m.mentionNo(), null);
            }
            if (targetNos.contains(m.mentionNo()) && m.status().equals("식별") && cited.isEmpty()) {
                throw new OrganizeOutput.Invalid("confirmed mention " + m.mentionNo() + " without evidence", null);
            }
        }
    }

    /** 확인 대상만 B2 결과로 바꾸고, 단서는 A가 실제로 읽은 것만 둔다. 단서 충돌이면 후보로 둔다. */
    private static Result merge(OrganizeOutput a, OrganizeOutput b2, List<Integer> targetNos,
                                Map<Integer, ClaudeGateway.EvidenceItem> refs) {
        var byNo = new HashMap<Integer, OrganizeOutput.Mention>();
        for (var m : b2.mentions()) byNo.put(m.mentionNo(), m);
        var searched = new HashMap<Integer, Searched>();
        var mentions = a.mentions().stream().map(original -> {
            if (!targetNos.contains(original.mentionNo())) return original;
            var next = byNo.get(original.mentionNo());
            if (next == null) {
                searched.put(original.mentionNo(), new Searched("search_failed", List.of(), original));
                return original;
            }
            // 자료 단서와 검색 근거가 어긋나면 상태와 관계없이 후보로 둔다.
            var status = next.supplementNeeded().equals("단서 충돌") ? "후보" : next.status();
            var cited = new HashSet<>(OrganizeOutput.nonNull(next.evidenceRefs())).stream().sorted().map(refs::get).toList();
            var outcome = switch (status) {
                case "식별" -> "search_resolved";
                case "후보" -> cited.isEmpty() ? "search_no_candidates" : "search_ambiguous";
                default -> "search_no_candidates";
            };
            searched.put(original.mentionNo(), new Searched(outcome, cited, original));
            return next.with(original.legibleClues(), status);
        }).toList();
        return new Result(new OrganizeOutput(a.material(), mentions), searched);
    }

    private static Result all(OrganizeOutput a, List<OrganizeOutput.Mention> targets, String outcome) {
        var searched = new HashMap<Integer, Searched>();
        for (var m : targets) searched.put(m.mentionNo(), new Searched(outcome, List.of(), m));
        return new Result(a, searched);
    }

    private Usage usage(JobQueue.Job job) {
        return db.sql("""
                        select usage_search_count as searches, usage_cost_usd as cost, usage_elapsed_ms as elapsed_ms
                        from jobs where id = :id
                        """).param("id", job.id()).query(Usage.class).single();
    }

    /**
     * 작업 누적 사용량이 한도에 닿았는지(`atLimit`이면 같아도 true, 아니면 넘었을 때만) 본다.
     * `searches`가 false면 검색 횟수는 보지 않는다(검색하지 않는 B2, 검색 횟수는 B1의 maxUses로 이미 막힌다).
     */
    private boolean reached(JobQueue.Job job, boolean searches, boolean atLimit) {
        var budget = props.searchBudget();
        var used = usage(job);
        var cost = used.cost().compareTo(budget.maxCostUsd());
        var time = Duration.ofMillis(used.elapsedMs()).compareTo(budget.maxElapsed());
        var limit = atLimit ? 0 : 1;
        return searches && used.searches() >= budget.maxSearches() || cost >= limit || time >= limit;
    }

    private int searchesLeft(JobQueue.Job job) {
        return Math.max(0, props.searchBudget().maxSearches() - usage(job).searches());
    }

    private AnalysisRuns.ModelCall call(String prompt, String schema, AnalysisInput.Prepared prepared,
                                        ClaudeGateway.Extraction usage) {
        return new AnalysisRuns.ModelCall(props.model(), prompt, schema, prepared.transform(), usage);
    }

    private static String json(Object value) {
        try {
            return JSON.writeValueAsString(value);
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    private static String resource(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
