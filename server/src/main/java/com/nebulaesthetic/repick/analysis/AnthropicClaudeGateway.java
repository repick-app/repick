package com.nebulaesthetic.repick.analysis;

import com.anthropic.client.AnthropicClient;
import com.anthropic.client.okhttp.AnthropicOkHttpClient;
import com.anthropic.core.JsonValue;
import com.anthropic.errors.AnthropicIoException;
import com.anthropic.errors.AnthropicServiceException;
import com.anthropic.errors.InternalServerException;
import com.anthropic.errors.RateLimitException;
import com.anthropic.models.messages.Base64ImageSource;
import com.anthropic.models.messages.ContentBlockParam;
import com.anthropic.models.messages.JsonOutputFormat;
import com.anthropic.models.messages.Message;
import com.anthropic.models.messages.MessageCreateParams;
import com.anthropic.models.messages.OutputConfig;
import com.anthropic.models.messages.StopReason;
import com.anthropic.models.messages.ThinkingConfigBetweenTools;
import com.fasterxml.jackson.core.type.TypeReference;
import com.fasterxml.jackson.databind.ObjectMapper;
import org.springframework.stereotype.Component;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.util.ArrayList;
import java.util.Base64;
import java.util.LinkedHashMap;
import java.util.Map;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/** 공식 Anthropic Java SDK로 Claude를 부른다. API 키는 ANTHROPIC_API_KEY 등 SDK 기본 경로에서 읽는다. */
@Component
class AnthropicClaudeGateway implements ClaudeGateway {

    /** 1M 토큰당 (입력, 출력) 달러. 모델을 바꾸면 여기에 더한다. */
    private static final Map<String, BigDecimal[]> PRICES = Map.of(
            "claude-sonnet-5-5", new BigDecimal[]{new BigDecimal("2.00"), new BigDecimal("10.00")});

    private final ObjectMapper json = new ObjectMapper();
    // 첫 호출 때 만든다. 키가 없는 개발·테스트 환경에서도 서버가 뜨게 한다.
    private final Supplier<AnthropicClient> client = memoize(() ->
            // 재시도는 작업 큐가 맡아 시도마다 실행 기록을 남긴다.
            AnthropicOkHttpClient.builder().fromEnv().maxRetries(0).build());

    @Override
    public Extraction extract(ExtractRequest request) {
        var blocks = new ArrayList<ContentBlockParam>();
        for (var image : request.images()) {
            blocks.add(ContentBlockParam.ofImage(Base64ImageSource.builder()
                    .mediaType(Base64ImageSource.MediaType.of(image.mediaType()))
                    .data(Base64.getEncoder().encodeToString(image.bytes()))
                    .build()));
        }
        blocks.add(ContentBlockParam.ofText(request.text()));
        var params = MessageCreateParams.builder()
                .model(request.model())
                .maxTokens(request.maxTokens())
                .system(request.system())
                // 추론 끔: Sonnet 5.5는 disabled를 받지 않고 between_tools가 가장 낮은 설정이다(effort high 이하).
                .thinking(ThinkingConfigBetweenTools.builder().build())
                .outputConfig(OutputConfig.builder()
                        .effort(OutputConfig.Effort.HIGH)
                        .format(JsonOutputFormat.builder().schema(schema(request.schemaJson())).build())
                        .build())
                .addUserMessageOfContentBlockParams(blocks)
                .build();
        AnthropicClient anthropic;
        try {
            anthropic = client.get();
        } catch (RuntimeException e) {
            // 자격 증명이 없는 등 설정 문제는 다시 시도해도 같다.
            throw new GatewayException(ErrorClass.PERMANENT, "Claude client unavailable: " + e.getMessage(), null, e);
        }
        Message message;
        try {
            message = anthropic.messages().create(params);
        } catch (RateLimitException | InternalServerException | AnthropicIoException e) {
            throw new GatewayException(ErrorClass.TRANSIENT, e.getMessage(), null, e);
        } catch (AnthropicServiceException e) {
            var type = e.errorType().map(Object::toString).orElse("");
            if (type.equalsIgnoreCase("billing_error")) {
                throw new GatewayException(ErrorClass.BUDGET_EXHAUSTED, e.getMessage(), null, e);
            }
            var transientStatus = e.statusCode() == 408 || e.statusCode() == 409 || e.statusCode() >= 500;
            throw new GatewayException(transientStatus ? ErrorClass.TRANSIENT : ErrorClass.PERMANENT,
                    e.getMessage(), null, e);
        }
        var usage = message.usage();
        var extraction = new Extraction(
                message.content().stream().flatMap(b -> b.text().stream()).map(t -> t.text())
                        .collect(Collectors.joining()),
                usage.inputTokens(), usage.outputTokens(),
                cost(request.model(), usage.inputTokens(), usage.outputTokens()), false);
        var stop = message.stopReason().orElse(null);
        if (StopReason.REFUSAL.equals(stop)) {
            throw new GatewayException(ErrorClass.PERMANENT, "refusal", extraction, null);
        }
        if (StopReason.MAX_TOKENS.equals(stop)) {
            throw new GatewayException(ErrorClass.SCHEMA_VIOLATION, "max_tokens", extraction, null);
        }
        return extraction;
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

    static BigDecimal cost(String model, long inputTokens, long outputTokens) {
        var price = PRICES.get(model);
        if (price == null) return null;
        var million = BigDecimal.valueOf(1_000_000);
        return price[0].multiply(BigDecimal.valueOf(inputTokens))
                .add(price[1].multiply(BigDecimal.valueOf(outputTokens)))
                .divide(million, 6, RoundingMode.HALF_UP);
    }

    private static <T> Supplier<T> memoize(Supplier<T> supplier) {
        return new Supplier<>() {
            private T value;

            @Override
            public synchronized T get() {
                if (value == null) value = supplier.get();
                return value;
            }
        };
    }
}
