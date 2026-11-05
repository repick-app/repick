package com.nebulaesthetic.repick.analysis;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.InternalServerException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.ErrorType;
import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.ThinkingConfigBetweenTools;
import com.anthropic.models.messages.WebSearchTool20260209;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Base64;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Collectors;

/** 공식 Anthropic Java SDK로 Claude를 부른다. API 키는 ANTHROPIC_API_KEY 등 SDK 기본 경로에서 읽는다. */
@Component
@ConditionalOnProperty(prefix = "repick.analysis", name = "canned-responses", havingValue = "false", matchIfMissing = true)
class AnthropicClaudeGateway implements ClaudeGateway {

    /** 1M 토큰당 달러 */
    private record Price(BigDecimal input, BigDecimal output) {
    }

    /** 모델을 바꾸면 여기에 더한다. */
    private static final Map<String, Price> PRICES = Map.of(
            "claude-sonnet-5-5", new Price(new BigDecimal("2.00"), new BigDecimal("10.00")));

    private final ObjectMapper json = new ObjectMapper();
    private AnthropicClient client;

    /** 첫 호출 때 만든다. 키가 없는 개발·테스트 환경에서도 서버가 뜨게 한다. */
    private synchronized AnthropicClient client() {
        // 재시도는 작업 큐가 맡아 시도마다 실행 기록을 남긴다.
        if (client == null) client = AnthropicOkHttpClient.builder().fromEnv().maxRetries(0).build();
        return client;
    }

    @Override
    public Extraction extract(ExtractRequest request) {
        var params = MessageCreateParams.builder()
                .model(request.model())
                .maxTokens(request.maxTokens())
                .system(request.system())
                // 추론 끔: Sonnet 5.5는 thinking.disabled를 400으로 거절하고 between_tools가 가장 낮은 설정이다.
                // between_tools는 effort high 이하에서만 받으므로 기본값(high)을 명시한다.
                .thinking(ThinkingConfigBetweenTools.builder().build())
                .outputConfig(OutputConfig.builder()
                        .effort(OutputConfig.Effort.HIGH)
                        .format(JsonOutputFormat.builder().schema(schema(request.schemaJson())).build())
                        .build())
                .addUserMessageOfContentBlockParams(blocks(request.images(), request.text()))
                .build();
        var message = send(params);
        var usage = message.usage();
        var extraction = new Extraction(
                message.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text())
                        .collect(Collectors.joining()),
                usage.inputTokens(), usage.outputTokens(), 0,
                cost(request.model(), usage.inputTokens(), usage.outputTokens(), 0), false);
        var stop = message.stopReason().orElse(null);
        if (StopReason.REFUSAL.equals(stop)) {
            throw new GatewayException(ErrorClass.PERMANENT, "refusal", extraction, null);
        }
        if (StopReason.MAX_TOKENS.equals(stop)) {
            throw new GatewayException(ErrorClass.SCHEMA_VIOLATION, "max_tokens", extraction, null);
        }
        return extraction;
    }

    /** 연결 판단도 구조화 출력 호출이다(프롬프트·스키마만 다르다). */
    @Override
    public Extraction judgeLinks(ExtractRequest request) {
        return extract(request);
    }

    @Override
    public Evidence gatherEvidence(SearchRequest request) {
        var params = MessageCreateParams.builder()
                .model(request.model())
                .maxTokens(request.maxTokens())
                .system(request.system())
                .thinking(ThinkingConfigBetweenTools.builder().build())
                .outputConfig(OutputConfig.builder().effort(OutputConfig.Effort.HIGH).build())
                .addTool(WebSearchTool20260209.builder().maxUses(request.maxSearches()).build())
                .addUserMessageOfContentBlockParams(blocks(request.images(), request.text()))
                .build();
        var message = send(params);
        var usage = message.usage();
        var searches = (int) usage.serverToolUse().map(s -> s.webSearchRequests()).orElse(0L).longValue();
        var spent = new Extraction("", usage.inputTokens(), usage.outputTokens(), searches,
                cost(request.model(), usage.inputTokens(), usage.outputTokens(), searches), false);
        var stop = message.stopReason().orElse(null);
        if (StopReason.REFUSAL.equals(stop)) {
            throw new GatewayException(ErrorClass.PERMANENT, "refusal", spent, null);
        }
        // 도중에 끊긴 검색(pause_turn·max_tokens)의 근거로는 확정하지 않는다.
        if (StopReason.PAUSE_TURN.equals(stop) || StopReason.MAX_TOKENS.equals(stop)) {
            throw new GatewayException(ErrorClass.TRANSIENT, "incomplete search: " + stop, spent, null);
        }
        // 검색 결과를 나온 차례로 번호 붙인다(같은 주소는 한 번만). 검색 도구 오류는 예외가 아니라 결과 블록으로 온다.
        var items = new ArrayList<EvidenceItem>();
        var seen = new HashSet<String>();
        var errors = 0;
        for (var block : message.content()) {
            var result = block.webSearchToolResult().map(r -> r.content()).orElse(null);
            if (result == null) continue;
            if (result.resultBlocks().isEmpty()) {
                errors++;
                continue;
            }
            for (var r : result.resultBlocks().get()) {
                if (seen.add(r.url())) items.add(new EvidenceItem(items.size() + 1, r.url(), r.title()));
            }
        }
        if (items.isEmpty() && errors > 0) {
            throw new GatewayException(ErrorClass.TRANSIENT, "web search returned only errors", spent, null);
        }
        var notes = message.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text())
                .collect(Collectors.joining());
        return new Evidence(items, notes, spent);
    }

    private static List<ContentBlockParam> blocks(List<InputImage> images, String text) {
        var blocks = new ArrayList<ContentBlockParam>();
        for (var image : images) {
            blocks.add(ContentBlockParam.ofImage(Base64ImageSource.builder()
                    .mediaType(Base64ImageSource.MediaType.of(image.mediaType()))
                    .data(Base64.getEncoder().encodeToString(image.bytes()))
                    .build()));
        }
        blocks.add(ContentBlockParam.ofText(text));
        return blocks;
    }

    /** 요청을 보내고 오류를 일시적·영구·예산 소진으로 나눈다. */
    private Message send(MessageCreateParams params) {
        AnthropicClient anthropic;
        try {
            anthropic = client();
        } catch (RuntimeException e) {
            // 자격 증명이 없는 등 설정 문제는 다시 시도해도 같다.
            throw new GatewayException(ErrorClass.PERMANENT, "Claude client unavailable: " + e.getMessage(), null, e);
        }
        try {
            return anthropic.messages().create(params);
        } catch (RateLimitException | InternalServerException | AnthropicIoException e) {
            throw new GatewayException(ErrorClass.TRANSIENT, e.getMessage(), null, e);
        } catch (AnthropicServiceException e) {
            if (e.errorType().filter(ErrorType.BILLING_ERROR::equals).isPresent()) {
                throw new GatewayException(ErrorClass.BUDGET_EXHAUSTED, e.getMessage(), null, e);
            }
            var transientStatus = e.statusCode() == 408 || e.statusCode() == 409 || e.statusCode() >= 500;
            throw new GatewayException(transientStatus ? ErrorClass.TRANSIENT : ErrorClass.PERMANENT,
                    e.getMessage(), null, e);
        }
    }

    private JsonOutputFormat.Schema schema(String schemaJson) {
        try {
            Map<String, Object> raw = json.readValue(schemaJson, new TypeReference<LinkedHashMap<String, Object>>() {
            });
            var builder = JsonOutputFormat.Schema.builder();
            raw.forEach((key, value) -> builder.putAdditionalProperty(key, JsonValue.from(value)));
            return builder.build();
        } catch (Exception e) {
            throw new IllegalStateException("analysis schema is not valid JSON", e);
        }
    }

    /** 웹 검색 1회당 달러($10 / 1,000회) */
    private static final BigDecimal SEARCH_PRICE = new BigDecimal("0.01");

    static BigDecimal cost(String model, long inputTokens, long outputTokens, int searches) {
        var price = PRICES.get(model);
        if (price == null) return null;
        var million = BigDecimal.valueOf(1_000_000);
        return price.input().multiply(BigDecimal.valueOf(inputTokens))
                .add(price.output().multiply(BigDecimal.valueOf(outputTokens)))
                .divide(million, 6, RoundingMode.HALF_UP)
                .add(SEARCH_PRICE.multiply(BigDecimal.valueOf(searches)));
    }
}
