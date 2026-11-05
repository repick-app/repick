package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.UUID;

@RestController
class SuggestionController {

    private final BundleSuggestions suggestions;

    SuggestionController(BundleSuggestions suggestions) {
        this.suggestions = suggestions;
    }

    record Answer(String answer) {
    }

    record NewBundle(String name, List<UUID> materialIds) {
    }

    record Ids(List<UUID> ids) {
    }

    @GetMapping("/api/suggestions")
    BundleSuggestions.SuggestionList list(CurrentAccount account) {
        return suggestions.list(account);
    }

    @GetMapping("/api/suggestions/{id}")
    BundleSuggestions.QuestionDetail question(CurrentAccount account, @PathVariable UUID id) {
        return suggestions.question(account, id);
    }

    @PostMapping("/api/suggestions/{id}/answer")
    BundleSuggestions.QuestionDetail answer(CurrentAccount account, @PathVariable UUID id, @RequestBody Answer body) {
        return suggestions.answer(account, id, body.answer());
    }

    @PostMapping("/api/suggestions/{id}/bundle")
    @ResponseStatus(HttpStatus.CREATED)
    BundleService.Created create(CurrentAccount account, @PathVariable UUID id, @RequestBody NewBundle body) {
        return suggestions.createBundle(account, id, body.name(), body.materialIds());
    }

    @GetMapping("/api/bundles/{id}/candidates")
    BundleSuggestions.Candidates candidates(CurrentAccount account, @PathVariable UUID id) {
        return suggestions.candidates(account, id);
    }

    @PostMapping("/api/bundles/{id}/candidates")
    BundleService.Added add(CurrentAccount account, @PathVariable UUID id, @RequestBody Ids body) {
        return suggestions.addCandidates(account, id, body.ids());
    }

    @PostMapping("/api/bundles/{id}/candidates/dismiss")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void dismiss(CurrentAccount account, @PathVariable UUID id, @RequestBody Ids body) {
        suggestions.dismissCandidates(account, id, body.ids());
    }
}
