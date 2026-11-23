package com.nebulaesthetic.repick.search;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 기능 ‘말하듯 적어도 찾기’(repick.features.spoken-query)의 조사 떼기. DB 없이 돈다. */
class SpokenQueryTest {

    @Test
    void dropsATrailingParticleLongestFirst() {
        assertThat(SpokenQuery.stem("후쿠오카에서")).isEqualTo("후쿠오카");
        assertThat(SpokenQuery.stem("르템플은")).isEqualTo("르템플");
        assertThat(SpokenQuery.stem("을지로에서의")).isEqualTo("을지로");
        assertThat(SpokenQuery.stem("라멘집이랑")).isEqualTo("라멘집");
    }

    @Test
    void keepsWordsWithoutAParticleOrTooShortToStrip() {
        assertThat(SpokenQuery.stem("후쿠오카")).isNull();
        // 떼고 나면 한 글자만 남는 말은 떼지 않는다.
        assertThat(SpokenQuery.stem("먹을")).isNull();
        assertThat(SpokenQuery.stem("저녁")).isNull();
    }
}
