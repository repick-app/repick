package com.nebulaesthetic.repick.map;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

import java.util.UUID;

@RestController
class MapController {

    private final MapInfos maps;

    MapController(MapInfos maps) {
        this.maps = maps;
    }

    @GetMapping("/api/targets/{id}/map")
    MapInfos.TargetMap read(CurrentAccount account, @PathVariable UUID id) {
        return maps.read(account, id);
    }

    record Input(String link, String address) {
    }

    @PutMapping("/api/targets/{id}/map")
    MapInfos.TargetMap save(CurrentAccount account, @PathVariable UUID id, @RequestBody Input body) {
        return maps.save(account, id, body == null ? null : body.link(), body == null ? null : body.address());
    }

    record Decision(String decision) {
    }

    @PostMapping("/api/targets/{id}/map/conflicts/{mapId}")
    MapInfos.TargetMap decide(CurrentAccount account, @PathVariable UUID id, @PathVariable UUID mapId,
                              @RequestBody Decision body) {
        return maps.decide(account, id, mapId, body == null ? null : body.decision());
    }

    record Event(UUID targetId, String action, String kind) {
    }

    @PostMapping("/api/map/events")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void record(CurrentAccount account, @RequestBody Event body) {
        if (body == null || body.targetId() == null) {
            throw new com.nebulaesthetic.repick.ApiException(HttpStatus.BAD_REQUEST, "map_invalid");
        }
        maps.record(account, body.targetId(), body.action(), body.kind());
    }
}
