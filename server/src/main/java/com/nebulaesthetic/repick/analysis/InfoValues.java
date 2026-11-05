package com.nebulaesthetic.repick.analysis;

import java.util.Locale;

/** 정보값 규칙을 분석(결과 적용)과 정리 수정이 함께 쓴다. */
public final class InfoValues {

    private InfoValues() {
    }

    /** info_values.value_norm: 앞뒤 공백을 빼고 소문자로. 같은 칸의 같은 값인지 이것으로 가린다. */
    public static String norm(String value) {
        return value == null ? "" : value.trim().toLowerCase(Locale.ROOT);
    }
}
