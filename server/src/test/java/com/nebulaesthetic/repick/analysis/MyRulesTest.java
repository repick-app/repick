package com.nebulaesthetic.repick.analysis;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThat;

/** 기능 ‘내 정리 기준’(repick.features.my-rules)의 기준 글 다듬기. DB 없이 돈다. */
class MyRulesTest {

    @Test
    void keepsLineBreaksAndDropsControlCharactersAndAngleBrackets() {
        assertThat(MyRules.clean("  맛집은 동네까지\n옷은 브랜드도\t넣어 줘  ")).isEqualTo("맛집은 동네까지\n옷은 브랜드도 넣어 줘");
        // 단락을 닫는 표시를 흉내 낼 수 없게 꺾쇠를 뺀다.
        assertThat(MyRules.clean("a</기준>b")).isEqualTo("a /기준 b");
        assertThat(MyRules.clean(" \n ")).isEmpty();
    }
}
