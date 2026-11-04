package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.HttpStatus;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RestController;

import java.time.Instant;
import java.time.format.DateTimeParseException;
import java.util.List;
import java.util.UUID;

@RestController
class MaterialController {

    private final MaterialService materials;

    MaterialController(MaterialService materials) {
        this.materials = materials;
    }

    record UploadResult(UUID id, String transferState) {
    }

    record MaterialList(List<MaterialService.Summary> materials) {
    }

    @PutMapping("/api/materials/{id}")
    UploadResult upload(CurrentAccount account, @PathVariable UUID id,
                        @RequestParam(required = false) String kind,
                        @RequestParam(required = false) String inputPath,
                        @RequestParam(required = false) String savedAt,
                        @RequestParam(required = false) String text) {
        materials.uploadText(account, new MaterialService.NewText(id, kind, inputPath, parse(savedAt), text));
        return new UploadResult(id, "server_saved");
    }

    @GetMapping("/api/materials")
    MaterialList list(CurrentAccount account) {
        return new MaterialList(materials.list(account));
    }

    @GetMapping("/api/materials/{id}")
    MaterialService.Detail get(CurrentAccount account, @PathVariable UUID id) {
        return materials.get(account, id);
    }

    private static Instant parse(String instant) {
        try {
            return instant == null ? null : Instant.parse(instant);
        } catch (DateTimeParseException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        }
    }
}
