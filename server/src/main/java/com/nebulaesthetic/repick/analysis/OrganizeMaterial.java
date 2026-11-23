package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.bundle.BundleSuggestions;
import com.nebulaesthetic.repick.map.MapInfos;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.core.io.ClassPathResource;
import org.springframework.stereotype.Component;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;

/**
 * `organize_material` 작업: 입력 준비 → 분석 A → 실행 기록 → 결과 적용 → 연결 → 지도 정보 → 묶음 제안.
 * 실패해도 원본과 이전 결과는 남는다.
 */
@Component
class OrganizeMaterial {

    static final String PROMPT_VERSION = "a-2026-11-05b";
    static final String STAGE = "A";
    private static final Logger log = LoggerFactory.getLogger(OrganizeMaterial.class);

    private final AnalysisInput input;
    private final ClaudeGateway gateway;
    private final ResultApplier applier;
    private final JobQueue queue;
    private final AnalysisRuns runs;
    private final LinkFetchStep linkFetch;
    private final SearchSupplement search;
    private final LinkMaterial linker;
    private final MapInfos maps;
    private final BundleSuggestions suggestions;
    private final Clock clock;
    private final AnalysisProperties props;
    private final PromptAddons addons;
    private final String system = resource("analysis/prompt-v1.txt");
    private final String schema = resource("analysis/schema-v1.json");

    OrganizeMaterial(AnalysisInput input, ClaudeGateway gateway, ResultApplier applier, JobQueue queue,
                     AnalysisRuns runs, LinkFetchStep linkFetch, SearchSupplement search, LinkMaterial linker,
                     MapInfos maps, BundleSuggestions suggestions, Clock clock, AnalysisProperties props,
                     PromptAddons addons) {
        this.input = input;
        this.gateway = gateway;
        this.applier = applier;
        this.queue = queue;
        this.runs = runs;
        this.linkFetch = linkFetch;
        this.search = search;
        this.linker = linker;
        this.maps = maps;
        this.suggestions = suggestions;
        this.clock = clock;
        this.props = props;
        this.addons = addons;
    }

    void run(JobQueue.Job job, String owner) {
        try {
            organize(job, owner);
        } catch (RuntimeException e) {
            // 예상하지 못한 오류로 작업이 running에 남아 임대가 끝날 때마다 다시 호출되지 않게 끝낸다.
            log.error("analysis A failed unexpectedly", e);
            queue.fail(job, owner, STAGE, ClaudeGateway.ErrorClass.PERMANENT.code, "unexpected: " + e.getMessage());
        }
    }

    private void organize(JobQueue.Job job, String owner) {
        try {
            linkFetch.ensureFetched(job);
        } catch (RuntimeException e) {
            // 링크 확보 단계의 저장·DB 오류는 그 단계로 알린다.
            log.error("link fetch failed unexpectedly", e);
            queue.fail(job, owner, "LINK_FETCH", ClaudeGateway.ErrorClass.PERMANENT.code, "unexpected: " + e.getMessage());
            return;
        }
        AnalysisInput.Prepared prepared;
        PromptAddons.Applied addon;
        try {
            var found = input.prepare(job.materialId());
            if (found.isEmpty()) {
                queue.finish(job, owner, "cancelled");
                return;
            }
            // 켜져 있는 프롬프트 덧붙임(PromptAddon). 무엇을 붙였는지는 실행 기록의 입력 변환에 남는다.
            addon = addons.forMaterial(job.accountId(), job.materialId());
            prepared = addon.noted(found.get());
        } catch (AnalysisInput.Unusable e) {
            fail(job, owner, ClaudeGateway.ErrorClass.PERMANENT, e.getMessage());
            return;
        }
        var startedAt = clock.instant();
        var request = new ClaudeGateway.ExtractRequest(props.model(), props.maxTokens(), system + addon.text(), schema,
                prepared.images(), prepared.text());
        ClaudeGateway.Extraction extraction;
        try {
            extraction = gateway.extract(request);
        } catch (ClaudeGateway.GatewayException e) {
            runs.record(job, STAGE, call(prepared, e.partial), startedAt, e.errorClass.outcome, null);
            fail(job, owner, e.errorClass, e.getMessage());
            return;
        }
        OrganizeOutput output;
        try {
            output = OrganizeOutput.parse(extraction.json());
        } catch (OrganizeOutput.Invalid e) {
            runs.record(job, STAGE, call(prepared, extraction), startedAt,
                    ClaudeGateway.ErrorClass.SCHEMA_VIOLATION.outcome, null);
            fail(job, owner, ClaudeGateway.ErrorClass.SCHEMA_VIOLATION, e.getMessage());
            return;
        }
        runs.record(job, STAGE, call(prepared, extraction), startedAt, "ok", null);
        // 분석 B: 보완이 필요한 항목만 검색으로 보완한다. 한도·실패 시 A 결과를 그대로 쓴다.
        var supplemented = search.run(job, prepared, output);
        var applied = applier.apply(job, owner, supplemented.output(), supplemented.searched(), prepared);
        if (applied != ResultApplier.Outcome.APPLIED) {
            log.info("organize finished: {}", applied);
            return;
        }
        // 정리는 적용됐다. 연결 판단이 실패하면 처리 문제(단계 LINK)로 남기고 ‘후보 없음’으로 바꾸지 않는다.
        ResultApplier.Outcome linked;
        try {
            linked = linker.run(job, owner);
            log.info("organize finished: {}", linked);
        } catch (ClaudeGateway.GatewayException e) {
            fail(job, owner, LinkMaterial.STAGE, e.errorClass, e.getMessage());
            return;
        } catch (LinkMaterial.Invalid e) {
            fail(job, owner, LinkMaterial.STAGE, ClaudeGateway.ErrorClass.SCHEMA_VIOLATION, e.getMessage());
            return;
        } catch (RuntimeException e) {
            // 연결 단계의 저장·DB 오류도 그 단계로 알린다(정리 A 실패로 보이지 않게).
            log.error("link step failed unexpectedly", e);
            queue.fail(job, owner, LinkMaterial.STAGE, ClaudeGateway.ErrorClass.PERMANENT.code,
                    "unexpected: " + e.getMessage());
            return;
        }
        if (linked != ResultApplier.Outcome.APPLIED) return;
        // 저장·정리·연결은 끝났다. 지도 정보를 정하지 못해도 그 결과를 바꾸지 않는다(다음 정리 때 다시 정한다).
        try {
            maps.fromMaterial(job.accountId(), job.materialId());
        } catch (RuntimeException e) {
            log.warn("map info step failed", e);
        }
        // 묶음 제안(규칙 기반, 모델 호출 없음)도 정리 결과를 바꾸지 않는다. 실패하면 주기 점검이 다시 계산한다.
        try {
            suggestions.refresh(job.accountId());
        } catch (RuntimeException e) {
            log.warn("bundle suggestion step failed", e);
        }
    }

    /**
     * 일시적 오류는 지수 백오프로 다시 시도하고(설정 횟수까지), 스키마 위반은 한 번 더 시도한다.
     * 그 밖의 오류나 횟수를 넘으면 problem(failed)이 된다. 이전 적용 결과는 남는다.
     */
    private void fail(JobQueue.Job job, String owner, ClaudeGateway.ErrorClass errorClass, String message) {
        fail(job, owner, STAGE, errorClass, message);
    }

    private void fail(JobQueue.Job job, String owner, String stage, ClaudeGateway.ErrorClass errorClass,
                      String message) {
        if (errorClass == ClaudeGateway.ErrorClass.BUDGET_EXHAUSTED) {
            // 실패가 아니다. 저장은 그대로 두고 예산이 돌아오면 이어서 정리한다.
            queue.waitBudget(job, owner, stage, message);
            log.warn("analysis {} waiting for AI budget: {}", stage, message);
            return;
        }
        var retries = switch (errorClass) {
            case TRANSIENT -> props.maxRetries();
            case SCHEMA_VIOLATION -> 1; // ‘반복’ 스키마 위반만 실패로 본다.
            default -> 0;
        };
        if (job.attempts() <= retries) {
            var delay = props.retryBaseDelay().multipliedBy(1L << (job.attempts() - 1));
            queue.retryLater(job, owner, clock.instant().plus(delay), stage, errorClass.code, message);
            log.warn("analysis {} attempt failed, retrying in {}: {}", stage, delay, message);
        } else {
            queue.fail(job, owner, stage, errorClass.code, message);
            log.warn("analysis {} failed ({}): {}", stage, errorClass.code, message);
        }
    }

    private AnalysisRuns.ModelCall call(AnalysisInput.Prepared prepared, ClaudeGateway.Extraction usage) {
        return new AnalysisRuns.ModelCall(props.model(), PROMPT_VERSION, OrganizeOutput.SCHEMA_VERSION,
                prepared.transform(), usage);
    }

    private static String resource(String path) {
        try {
            return new ClassPathResource(path).getContentAsString(StandardCharsets.UTF_8);
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }
}
