package com.nebulaesthetic.repick.target;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
class TargetController {

    private final TargetService targets;

    TargetController(TargetService targets) {
        this.targets = targets;
    }

    @GetMapping("/api/targets")
    TargetService.TargetList list(CurrentAccount account, @RequestParam(required = false) String sort,
                                  @RequestParam(required = false) UUID kind, @RequestParam(required = false) String q) {
        return targets.list(account, sort, kind, q);
    }

    @GetMapping("/api/targets/{id}")
    TargetService.Detail detail(CurrentAccount account, @PathVariable UUID id) {
        return targets.detail(account, id);
    }

    record Memo(String memo) {
    }

    /** 대상 직접 메모. 비우면 지운다. */
    @PutMapping("/api/targets/{id}/memo")
    TargetService.Detail memo(CurrentAccount account, @PathVariable UUID id, @RequestBody Memo body) {
        return targets.saveMemo(account, id, body == null ? null : body.memo());
    }

    /** 대상 삭제: 연결을 풀고 대상 삭제로 기록한다. 자료는 남는다. */
    @DeleteMapping("/api/targets/{id}")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(CurrentAccount account, @PathVariable UUID id) {
        targets.delete(account, id);
    }
}
