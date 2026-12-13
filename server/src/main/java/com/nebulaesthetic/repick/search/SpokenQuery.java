package com.nebulaesthetic.repick.search;

import java.util.List;

/**
 * 기능 ‘말하듯 적어도 찾기’(스위치 repick.features.spoken-query)의 낱말 다듬기.
 * ‘후쿠오카에서 저녁 먹을 곳’처럼 말하듯 적으면 낱말에 조사가 붙어 값과 맞지 않는다. 낱말 그대로는 아무것도 못 찾았을 때만
 * 조사를 뗀 말로 한 번 더 찾는다({@link WordSearch}). 모델을 쓰지 않는다(자연어 검색이 아니라 검색어 다듬기다).
 * shortcut: 조사 목록으로 끝 글자만 뗀다. 조사가 아닌 끝 글자(‘고양이’의 ‘이’)도 떼지만, 뗀 말은 원래 낱말의 앞부분이라
 * 원래 낱말이 든 값은 그대로 맞고, 원래 낱말로 찾은 것이 있으면 떼지 않으므로 결과가 줄지는 않는다.
 */
final class SpokenQuery {

    /** 긴 것부터 맞춘다. */
    private static final List<String> PARTICLES = List.of(
            "에서의", "에서는", "에서도", "으로는", "이라는", "에서", "으로", "에게", "한테", "까지", "부터", "이랑", "하고", "처럼",
            "은", "는", "이", "가", "을", "를", "에", "의", "로", "와", "과", "도", "만", "랑");

    /** 조사를 떼고 남는 말의 최소 길이 */
    private static final int MIN_STEM = 2;

    private SpokenQuery() {
    }

    /** 끝의 조사를 뗀 말. 뗄 조사가 없거나 남는 말이 너무 짧으면 null이다. */
    static String stem(String word) {
        for (var particle : PARTICLES) {
            if (word.endsWith(particle) && word.length() - particle.length() >= MIN_STEM) {
                return word.substring(0, word.length() - particle.length());
            }
        }
        return null;
    }
}
