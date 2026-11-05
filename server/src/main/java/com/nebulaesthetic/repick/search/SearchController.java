package com.nebulaesthetic.repick.search;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;

@RestController
class SearchController {

    private final SearchService search;

    SearchController(SearchService search) {
        this.search = search;
    }

    /** scope: 찾은 범위(필드). 결과가 없을 때 무엇을 찾아봤는지 보여 준다. */
    record SearchResult(String query, List<SearchService.Hit> materials, List<String> scope) {
    }

    @GetMapping("/api/search")
    SearchResult search(CurrentAccount account, @RequestParam(defaultValue = "") String q) {
        return new SearchResult(q.strip(), search.search(account, q), SearchService.SCOPE);
    }

    record QuickTerms(List<String> terms) {
    }

    /** 빠른 검색어 칩. 누르면 일반 검색어만 바뀐다(조건으로 조합하지 않는다). */
    @GetMapping("/api/search/quick-terms")
    QuickTerms quickTerms(CurrentAccount account) {
        return new QuickTerms(search.quickTerms(account));
    }
}
