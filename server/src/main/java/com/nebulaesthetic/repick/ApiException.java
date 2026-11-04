package com.nebulaesthetic.repick;

import com.fasterxml.jackson.annotation.JsonInclude;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.multipart.MaxUploadSizeExceededException;

/** OpenAPI의 Error 응답(`{"error": "<code>"}`)으로 바뀌는 예외. */
public class ApiException extends RuntimeException {

    public final HttpStatus status;
    public final String code;
    public final Long retryAfterSeconds;

    public ApiException(HttpStatus status, String code) {
        this(status, code, null);
    }

    public ApiException(HttpStatus status, String code, Long retryAfterSeconds) {
        super(code);
        this.status = status;
        this.code = code;
        this.retryAfterSeconds = retryAfterSeconds;
    }

    @JsonInclude(JsonInclude.Include.NON_NULL)
    public record Body(String error, Long retryAfterSeconds) {
    }

    @RestControllerAdvice
    static class Handler {
        @ExceptionHandler(ApiException.class)
        ResponseEntity<Body> handle(ApiException e) {
            return ResponseEntity.status(e.status).body(new Body(e.code, e.retryAfterSeconds));
        }

        // 멀티파트 상한은 컨트롤러에 닿기 전에 걸린다.
        @ExceptionHandler(MaxUploadSizeExceededException.class)
        ResponseEntity<Body> tooLarge() {
            return ResponseEntity.status(HttpStatus.PAYLOAD_TOO_LARGE).body(new Body("material_too_large", null));
        }
    }
}
