package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;

import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 기능 ‘여러 낱말 검색’(스위치 repick.features.multi-word-search).
 * 기존 검색({@link SearchService})은 검색어 전체를 한 덩어리로 맞춘다. ‘후쿠오카 라멘’처럼 낱말이 서로 다른 칸(지역·종류)에
 * 있으면 찾지 못한다. 여기서는 기존 검색을 낱말마다 한 번씩 더 불러 결과를 합친다(기존 검색은 고치지 않는다).
 * 순서: ① 검색어 전체가 맞은 자료(기존 결과 그대로) ② 모든 낱말이 맞은 자료 ③ ①②가 없으면 가장 많은 낱말이 맞은 자료.
 * 낱말이 하나이거나 스위치가 꺼져 있으면 기존 결과 그대로다.
 * shortcut: 낱말마다 검색 쿼리를 한 번씩 돈다({@link #MAX_WORDS}개까지). 보관함이 커져 느려지면 한 쿼리로 합친다.
 */
@Service
class WordSearch {

    /** 낱말로 볼 최대 개수(넘는 낱말은 버린다) */
    static final int MAX_WORDS = 6;

    private final SearchService search;
    private final boolean enabled;
    private final boolean spoken;

    WordSearch(SearchService search, @Value("${repick.features.multi-word-search:false}") boolean enabled,
               @Value("${repick.features.spoken-query:false}") boolean spoken) {
        this.search = search;
        this.enabled = enabled;
        this.spoken = spoken;
    }

    List<SearchService.Hit> search(CurrentAccount account, String rawQuery) {
        var phrase = search.search(account, rawQuery);
        var words = words(rawQuery);
        // 낱말 하나: 그대로는 못 찾았으면 조사를 뗀 말로 한 번 더 찾는다(‘르템플은’ → ‘르템플’).
        if (spoken && words.size() == 1 && phrase.isEmpty()) return word(account, words.getFirst());
        if (!enabled || words.size() < 2) return phrase;
        var perWord = new ArrayList<List<SearchService.Hit>>();
        for (var word : words) perWord.add(word(account, word));
        return rank(phrase, perWord);
    }

    /** 낱말 하나로 찾는다. 기능 ‘말하듯 적어도 찾기’가 켜져 있고 아무것도 없으면 조사를 뗀 말로 다시 찾는다. */
    private List<SearchService.Hit> word(CurrentAccount account, String word) {
        var hits = search.search(account, word);
        var stem = spoken && hits.isEmpty() ? SpokenQuery.stem(word) : null;
        return stem == null ? hits : search.search(account, stem);
    }

    /** 검색어의 낱말(공백으로 나눔, 한 글자 낱말과 같은 낱말은 뺀다). */
    static List<String> words(String rawQuery) {
        var words = new LinkedHashSet<String>();
        for (var word : (rawQuery == null ? "" : rawQuery).strip().split("\\s+")) {
            if (word.length() >= 2 && words.size() < MAX_WORDS) words.add(word);
        }
        return List.copyOf(words);
    }

    /** 전체 일치(phrase) 뒤에 낱말 일치를 붙인다. 낱말 일치의 근거는 그 자료가 처음 맞은 낱말의 근거다. */
    static List<SearchService.Hit> rank(List<SearchService.Hit> phrase, List<List<SearchService.Hit>> perWord) {
        var counts = new LinkedHashMap<UUID, Integer>();
        var first = new LinkedHashMap<UUID, SearchService.Hit>();
        for (var hits : perWord) {
            for (var hit : hits) {
                counts.merge(hit.material().id(), 1, Integer::sum);
                first.putIfAbsent(hit.material().id(), hit);
            }
        }
        var result = new ArrayList<>(phrase);
        phrase.forEach(hit -> counts.remove(hit.material().id()));
        // 모든 낱말이 맞은 자료. 전체 일치도 없고 그런 자료도 없을 때만 가장 많은 낱말이 맞은 자료로 내려간다.
        var all = perWord.size();
        var best = counts.values().stream().mapToInt(Integer::intValue).max().orElse(0);
        var wanted = best == all || result.isEmpty() ? best : all;
        counts.entrySet().stream().filter(e -> e.getValue() == wanted).map(Map.Entry::getKey).map(first::get)
                .sorted(Comparator.comparing((SearchService.Hit hit) -> hit.material().savedAt()).reversed())
                .forEach(result::add);
        return result;
    }
}
