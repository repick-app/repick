package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
class SearchController {

    private final SearchService search;
    private final NarrowService narrow;
    private final WordSearch words;

    SearchController(SearchService search, NarrowService narrow, WordSearch words) {
        this.search = search;
        this.words = words;
        this.narrow = narrow;
    }

    /** scope: 찾은 범위(필드). 결과가 없을 때 무엇을 찾아봤는지 보여 준다. */
    record SearchResult(String query, List<SearchService.Hit> materials, List<String> scope) {
    }

    @GetMapping("/api/search")
    SearchResult search(CurrentAccount account, @RequestParam(defaultValue = "") String q) {
        // 여러 낱말 검색(WordSearch). 스위치가 꺼져 있거나 낱말이 하나면 기존 검색 결과 그대로다.
        return new SearchResult(q.strip(), words.search(account, q), search.scope());
    }

    record QuickTerms(List<String> terms) {
    }

    /** 빠른 검색어 칩. 누르면 일반 검색어만 바뀐다(조건으로 조합하지 않는다). */
    @GetMapping("/api/search/quick-terms")
    QuickTerms quickTerms(CurrentAccount account) {
        return new QuickTerms(search.quickTerms(account));
    }

    /** 좁혀 찾기 조건 후보 */
    @GetMapping("/api/search/conditions")
    NarrowService.Candidates conditions(CurrentAccount account) {
        return narrow.candidates(account);
    }

    /** 좁혀 찾기(일반 검색어와 함께 쓸 수 있다) */
    @PostMapping("/api/search/narrow")
    NarrowService.Result narrow(CurrentAccount account, @RequestBody NarrowService.Query query) {
        return narrow.narrow(account, query);
    }
}
