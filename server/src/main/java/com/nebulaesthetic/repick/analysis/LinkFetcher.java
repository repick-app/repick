package com.nebulaesthetic.repick.analysis;

/** 링크 내용 확보 포트: URL을 받아 본문·대표 이미지·제목이나 실패 사유를 돌려준다. */
public interface LinkFetcher {

    Result fetch(String url);

    sealed interface Result {
    }

    /** 대표 이미지는 없을 수 있다(image == null). */
    record Fetched(String title, String body, byte[] image, String imageType) implements Result {
    }

    record Failed(Reason reason) implements Result {
    }

    enum Reason {
        TIMEOUT("timeout"), ACCESS_DENIED("access_denied"), TOO_LARGE("too_large"),
        UNSUPPORTED_FORMAT("unsupported_format");

        public final String code;

        Reason(String code) {
            this.code = code;
        }
    }
}
