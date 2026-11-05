package com.nebulaesthetic.repick.share;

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
import org.springframework.web.servlet.support.ServletUriComponentsBuilder;

import java.util.UUID;

/** 공유자 앱의 공유 페이지 API(대상 아래) */
@RestController
class ShareController {

    private final ShareService shares;

    ShareController(ShareService shares) {
        this.shares = shares;
    }

    @GetMapping("/api/targets/{id}/share")
    ShareService.Status status(CurrentAccount account, @PathVariable UUID id) {
        return shares.status(account, id, baseUrl());
    }

    @GetMapping("/api/targets/{id}/share/options")
    ShareService.Options options(CurrentAccount account, @PathVariable UUID id) {
        return shares.options(account, id);
    }

    @PostMapping("/api/targets/{id}/share/preview")
    ShareService.Preview preview(CurrentAccount account, @PathVariable UUID id, @RequestBody ShareService.Selection body) {
        return shares.preview(account, id, body);
    }

    @PostMapping("/api/targets/{id}/share")
    @ResponseStatus(HttpStatus.CREATED)
    ShareService.Page create(CurrentAccount account, @PathVariable UUID id, @RequestBody ShareService.Selection body) {
        return shares.create(account, id, body, baseUrl());
    }

    /** 갱신: 같은 링크에 갱신 미리보기로 확인한 새 버전을 올린다. */
    @PutMapping("/api/targets/{id}/share")
    ShareService.Page refresh(CurrentAccount account, @PathVariable UUID id, @RequestBody ShareService.Selection body) {
        return shares.refresh(account, id, body, baseUrl());
    }

    @DeleteMapping("/api/targets/{id}/share")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void end(CurrentAccount account, @PathVariable UUID id) {
        shares.end(account, id);
    }

    /** 앱이 부른 서버 주소로 링크를 만든다. shortcut: 프록시 뒤 배포에서는 forwarded 헤더 처리나 공개 주소 설정이 필요하다. */
    private static String baseUrl() {
        return ServletUriComponentsBuilder.fromCurrentContextPath().toUriString();
    }
}
