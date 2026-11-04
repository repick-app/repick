package com.nebulaesthetic.repick.analysis;

import java.math.BigDecimal;
import java.util.List;

/** Claude 모델 게이트웨이 포트. 테스트에서는 시나리오별 준비된 응답을 돌려주는 가짜로 바꾼다. */
public interface ClaudeGateway {

    /** 구조화 추출(분석 A): 이미지·텍스트를 직접 판독해 스키마에 맞는 JSON을 돌려준다. */
    Extraction extract(ExtractRequest request);

    record InputImage(String mediaType, byte[] bytes) {
    }

    record ExtractRequest(String model, long maxTokens, String system, String schemaJson,
                          List<InputImage> images, String text) {
    }

    /** 사용량은 분석 실행 기록에 남긴다. `canned`는 준비된 응답이면 true다. */
    record Extraction(String json, long inputTokens, long outputTokens, BigDecimal costUsd, boolean canned) {
    }

    /** `code`는 jobs.error_class, `outcome`은 analysis_runs.outcome 값이다. */
    enum ErrorClass {
        TRANSIENT("transient", "transient_error"),
        PERMANENT("permanent", "permanent_error"),
        BUDGET_EXHAUSTED("budget_exhausted", "budget_exhausted"),
        SCHEMA_VIOLATION("schema_violation", "schema_violation");

        public final String code;
        public final String outcome;

        ErrorClass(String code, String outcome) {
            this.code = code;
            this.outcome = outcome;
        }
    }

    /** 오류 분류와, 응답을 받은 뒤 실패했으면 그때까지의 사용량 */
    class GatewayException extends RuntimeException {
        public final ErrorClass errorClass;
        public final Extraction partial;

        public GatewayException(ErrorClass errorClass, String message, Extraction partial, Throwable cause) {
            super(message, cause);
            this.errorClass = errorClass;
            this.partial = partial;
        }

        public GatewayException(ErrorClass errorClass, String message) {
            this(errorClass, message, null, null);
        }
    }
}
