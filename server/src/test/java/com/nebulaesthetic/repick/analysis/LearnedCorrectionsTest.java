package com.nebulaesthetic.repick.analysis;

import org.junit.jupiter.api.Test;

import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;

/** 기능 ‘고친 것 배우기’(repick.features.learn-corrections)의 예 한 줄 쓰기. DB 없이 돈다. */
class LearnedCorrectionsTest {

    @Test
    void writesOneLinePerCorrection() {
        assertThat(LearnedCorrections.line("kind", List.of("라멘 체인"), List.of("음식점"))).isEqualTo("- 종류: \"라멘 체인\" → \"음식점\"");
        assertThat(LearnedCorrections.line("topic", List.of("여행 쇼핑 비추템"), List.of())).isEqualTo("- 주제: \"여행 쇼핑 비추템\" 지움");
        assertThat(LearnedCorrections.line("region", List.of(), List.of("일본 후쿠오카 하카타", "일본")))
                .isEqualTo("- 지역: \"일본 후쿠오카 하카타\", \"일본\" 더함");
    }

    @Test
    void skipsValuesThatMustNotGoIntoThePrompt() {
        assertThat(LearnedCorrections.line("kind", List.of("a\"b"), List.of("음식점"))).isNull();
        assertThat(LearnedCorrections.line("kind", List.of(), List.of("가".repeat(LearnedCorrections.NAME_LENGTH + 1)))).isNull();
        assertThat(LearnedCorrections.line("kind", List.of(), List.of())).isNull();
        assertThat(LearnedCorrections.line("unknown", List.of("a"), List.of("b"))).isNull();
    }
}
