package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.storage.MaterialService;
import org.junit.jupiter.api.Test;

import java.time.Instant;
import java.util.List;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 기능 ‘여러 낱말 검색’(repick.features.multi-word-search)의 낱말 나누기와 결과 합치기. DB 없이 돈다. */
class WordSearchTest {

    static final UUID A = UUID.fromString("00000000-0000-0000-0000-00000000000a");
    static final UUID B = UUID.fromString("00000000-0000-0000-0000-00000000000b");
    static final UUID C = UUID.fromString("00000000-0000-0000-0000-00000000000c");

    /** day: 저장한 날(클수록 최근). word: 근거로 남는 값 */
    static SearchService.Hit hit(UUID id, int day, String word) {
        var material = new MaterialService.Summary(id, "text", Instant.parse("2026-11-01T00:00:00Z").plusSeconds(86400L * day),
                "", null, false, "done", null, null, null, null, null, null);
        return new SearchService.Hit(material, new SearchService.Match("keyword", "", null, word));
    }

    static List<String> ids(List<SearchService.Hit> hits) {
        return hits.stream().map(h -> h.material().id().toString().substring(35) + ":" + h.match().value()).toList();
    }

    @Test
    void splitsTheQueryIntoWordsAndDropsOneLetterAndRepeatedWords() {
        assertThat(WordSearch.words("  후쿠오카   라멘 집 라멘 ")).containsExactly("후쿠오카", "라멘");
        assertThat(WordSearch.words("후쿠오카")).containsExactly("후쿠오카");
        assertThat(WordSearch.words(null)).isEmpty();
        assertThat(WordSearch.words("a1 b2 c3 d4 e5 f6 g7 h8")).hasSize(WordSearch.MAX_WORDS);
    }

    @Test
    void materialsMatchingEveryWordFollowTheWholePhraseMatches() {
        var ranked = WordSearch.rank(List.of(hit(A, 1, "후쿠오카 라멘")),
                List.of(List.of(hit(A, 1, "후쿠오카"), hit(B, 2, "후쿠오카"), hit(C, 3, "후쿠오카")),
                        List.of(hit(A, 1, "라멘"), hit(C, 3, "라멘"))));
        // A는 전체 일치(기존 근거 그대로), C는 두 낱말 모두 일치. 한 낱말만 맞은 B는 넣지 않는다.
        assertThat(ids(ranked)).containsExactly("a:후쿠오카 라멘", "c:후쿠오카");
    }

    @Test
    void whenNothingMatchesEveryWordTheMaterialsMatchingTheMostWordsAreShownNewestFirst() {
        var ranked = WordSearch.rank(List.of(),
                List.of(List.of(hit(A, 1, "후쿠오카"), hit(B, 2, "후쿠오카")), List.of(hit(C, 3, "줄")), List.of()));
        assertThat(ids(ranked)).containsExactly("c:줄", "b:후쿠오카", "a:후쿠오카");
    }

    @Test
    void partialMatchesAreNotAddedWhenTheWholePhraseMatched() {
        var ranked = WordSearch.rank(List.of(hit(A, 1, "후쿠오카 라멘")),
                List.of(List.of(hit(A, 1, "후쿠오카"), hit(B, 2, "후쿠오카")), List.of(hit(A, 1, "라멘"))));
        assertThat(ids(ranked)).containsExactly("a:후쿠오카 라멘");
    }
}
