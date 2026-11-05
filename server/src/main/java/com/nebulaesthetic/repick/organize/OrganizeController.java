package com.nebulaesthetic.repick.organize;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
class OrganizeController {

    private final OrganizationEdits edits;
    private final Proposals proposals;
    private final Review review;
    private final MaterialService materials;

    OrganizeController(OrganizationEdits edits, Proposals proposals, Review review, MaterialService materials) {
        this.edits = edits;
        this.proposals = proposals;
        this.review = review;
        this.materials = materials;
    }

    /** 정리 정보 수정. 저장한 뒤의 자료 상세를 돌려준다. */
    @PutMapping("/api/materials/{id}/organization")
    MaterialService.Detail edit(CurrentAccount account, @PathVariable UUID id,
                                @RequestBody OrganizationEdits.Edit edit) {
        edits.save(account, id, edit);
        return materials.get(account, id);
    }

    /** 범위(자료 전체 / 항목 하나)의 남은 변경 제안을 ‘지금 값 유지’(keep) 또는 ‘제안 적용’(apply)한다. */
    @PostMapping("/api/materials/{id}/proposals")
    MaterialService.Detail decide(CurrentAccount account, @PathVariable UUID id,
                                  @RequestBody Proposals.Decision decision) {
        proposals.decide(account, id, decision);
        return materials.get(account, id);
    }

    /** 홈 ‘확인할 내용’ */
    @GetMapping("/api/review")
    Review.Result review(CurrentAccount account) {
        return review.list(account);
    }

    record Values(List<String> values) {
    }

    /** ‘+ 추가’ 후보: 보관함에 이미 있는 값(그 칸에서 많이 쓴 순). q가 있으면 그 글을 포함하는 값만 */
    @GetMapping("/api/values")
    Values values(CurrentAccount account, @RequestParam String field, @RequestParam(defaultValue = "") String key,
                  @RequestParam(defaultValue = "") String q) {
        return new Values(edits.existingValues(account, field, key, q));
    }
}
