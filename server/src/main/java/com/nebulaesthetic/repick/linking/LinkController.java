package com.nebulaesthetic.repick.linking;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
class LinkController {

    private final LinkDecisions decisions;
    private final LinkReview review;
    private final Evaluation evaluation;

    LinkController(LinkDecisions decisions, LinkReview review, Evaluation evaluation) {
        this.decisions = decisions;
        this.review = review;
        this.evaluation = evaluation;
    }

    /** 항목 연결 비교: 원본 단서·현재 연결·후보별 맞는 점/다른 점. target이 있으면 그 대상도 같은 방식으로 비교한다. */
    @GetMapping("/api/items/{id}/link")
    LinkReview.Comparison get(CurrentAccount account, @PathVariable UUID id,
                              @RequestParam(required = false) UUID target) {
        if (!evaluation.showsLinks()) throw new ApiException(HttpStatus.NOT_FOUND, "item_not_found");
        return review.compare(account, id, target);
    }

    /** 연결 결정. 처리한 뒤의 비교 화면 내용을 돌려준다. */
    @PostMapping("/api/items/{id}/link")
    LinkReview.Comparison decide(CurrentAccount account, @PathVariable UUID id,
                                 @RequestBody LinkDecisions.Decision decision) {
        decisions.decide(account, id, decision);
        return review.compare(account, id, null);
    }
}
