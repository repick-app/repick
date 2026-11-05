package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.List;
import java.util.Set;
import java.util.UUID;

@RestController
class BundleController {

    private final BundleService bundles;

    BundleController(BundleService bundles) {
        this.bundles = bundles;
    }

    record NewBundle(String name, List<UUID> materialIds) {
    }

    record Ids(List<UUID> ids) {
    }

    record Name(String name) {
    }

    @GetMapping("/api/bundles")
    BundleService.BundleList list(CurrentAccount account) {
        return bundles.list(account);
    }

    @PostMapping("/api/bundles")
    @ResponseStatus(HttpStatus.CREATED)
    BundleService.Created create(CurrentAccount account, @RequestBody NewBundle body) {
        return bundles.create(account, body.name(), body.materialIds());
    }

    @GetMapping("/api/bundles/{id}")
    BundleService.Detail detail(CurrentAccount account, @PathVariable UUID id) {
        return bundles.detail(account, id);
    }

    @PostMapping("/api/bundles/choices")
    BundleService.Choices choices(CurrentAccount account, @RequestBody Ids body) {
        return bundles.choices(account, body.ids());
    }

    @PostMapping("/api/bundles/{id}/materials")
    BundleService.Added add(CurrentAccount account, @PathVariable UUID id, @RequestBody Ids body) {
        return bundles.add(account, id, body.ids());
    }

    @PostMapping("/api/bundles/{id}/materials/remove")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void remove(CurrentAccount account, @PathVariable UUID id, @RequestBody Ids body) {
        bundles.remove(account, id, body.ids());
    }

    @PutMapping("/api/bundles/{id}/name")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void rename(CurrentAccount account, @PathVariable UUID id, @RequestBody Name body) {
        bundles.rename(account, id, body.name());
    }

    @DeleteMapping("/api/bundles/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(CurrentAccount account, @PathVariable UUID id) {
        bundles.delete(account, id);
    }

    @PostMapping("/api/bundles/{id}/opened")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void opened(CurrentAccount account, @PathVariable UUID id) {
        bundles.opened(account, id);
    }

    @GetMapping("/api/materials/{id}/bundles")
    BundleService.Refs ofMaterial(CurrentAccount account, @PathVariable UUID id) {
        return bundles.of(account, Set.of(id));
    }
}
