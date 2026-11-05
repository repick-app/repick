package com.nebulaesthetic.repick.analysis;

import java.math.BigDecimal;
import java.util.List;

/** Claude 모델 게이트웨이 포트. 테스트에서는 시나리오별 준비된 응답을 돌려주는 가짜로 바꾼다. */
public interface ClaudeGateway {

    /** 구조화 추출(분석 A·B2): 이미지·텍스트를 직접 판독해 스키마에 맞는 JSON을 돌려준다. */
    Extraction extract(ExtractRequest request);

    /** 근거 수집(분석 B1): 웹 검색으로 지정한 항목의 확인 근거를 모은다. 검색은 maxSearches회까지만 한다. */
    Evidence gatherEvidence(SearchRequest request);

    /** 연결 판단(LINK): 새 항목과 후보 대상들을 받아 후보별 같음·다름·보류와 deciding_clues를 JSON으로 돌려준다. */
    Extraction judgeLinks(ExtractRequest request);

    record InputImage(String mediaType, byte[] bytes) {
    }

    record ExtractRequest(String model, long maxTokens, String system, String schemaJson,
                          List<InputImage> images, String text) {
    }

    /** 사용량은 분석 실행 기록과 작업 누적 사용량에 남긴다. `canned`는 준비된 응답이면 true다. */
    record Extraction(String json, long inputTokens, long outputTokens, int searchCount, BigDecimal costUsd,
                      boolean canned) {
    }

    record SearchRequest(String model, long maxTokens, String system, List<InputImage> images, String text,
                         List<Integer> mentionNos, int maxSearches) {
    }

    /** 번호 붙은 근거 하나 */
    record EvidenceItem(int refNo, String url, String title) {
    }

    record Evidence(List<EvidenceItem> items, String notes, Extraction usage) {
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
