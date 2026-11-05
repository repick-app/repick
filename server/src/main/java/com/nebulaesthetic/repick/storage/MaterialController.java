package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.http.CacheControl;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.bind.annotation.RequestPart;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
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
                        @RequestParam(required = false) String text,
                        @RequestParam(required = false) String url,
                        @RequestParam(required = false) String memo,
                        @RequestPart(required = false) MultipartFile file,
                        @RequestPart(required = false) MultipartFile preview,
                        @RequestParam(required = false) String capturedAt,
                        @RequestParam(required = false) String captureLat,
                        @RequestParam(required = false) String captureLng,
                        @RequestParam(required = false) String locationEnabled,
                        @RequestParam(required = false) String sharedUrl,
                        @RequestParam(required = false) String sharedText) throws IOException {
        materials.upload(account, new MaterialService.NewMaterial(id, kind, inputPath, parse(savedAt), text, url,
                blankToNull(memo), bytes(file), bytes(preview), parse(capturedAt), number(captureLat),
                number(captureLng), flag(locationEnabled), blankToNull(sharedUrl), blankToNull(sharedText)));
        return new UploadResult(id, "server_saved");
    }

    @PostMapping("/api/materials/{id}/organize")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void reorganize(CurrentAccount account, @PathVariable UUID id) {
        materials.reorganize(account, id);
    }

    @PostMapping("/api/materials/{id}/reanalyze")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void reanalyze(CurrentAccount account, @PathVariable UUID id) {
        materials.reanalyze(account, id);
    }

    record Memo(String memo) {
    }

    /** 자료 메모. 저장한 뒤의 자료 상세를 돌려준다. */
    @PutMapping("/api/materials/{id}/memo")
    MaterialService.Detail memo(CurrentAccount account, @PathVariable UUID id,
                                @RequestBody Memo body) {
        return materials.saveMemo(account, id, body == null ? null : body.memo());
    }

    @GetMapping("/api/materials/{id}/original")
    ResponseEntity<byte[]> original(CurrentAccount account, @PathVariable UUID id) {
        return body(materials.original(account, id));
    }

    @GetMapping("/api/materials/{id}/thumbnail")
    ResponseEntity<byte[]> thumbnail(CurrentAccount account, @PathVariable UUID id) {
        return body(materials.thumbnail(account, id));
    }

    private static ResponseEntity<byte[]> body(MaterialService.Download d) {
        // 사진이면서 HTML로도 읽히는 파일을 브라우저가 문서로 해석하지 않게 한다.
        return ResponseEntity.ok().contentType(MediaType.parseMediaType(d.contentType()))
                .cacheControl(CacheControl.noStore()).header("X-Content-Type-Options", "nosniff").body(d.bytes());
    }

    record Limits(long maxOriginalBytes) {
    }

    @GetMapping("/api/storage/limits")
    Limits limits() {
        return new Limits(materials.maxOriginalBytes());
    }

    private static byte[] bytes(MultipartFile part) throws IOException {
        return part == null ? null : part.getBytes();
    }

    private static String blankToNull(String value) {
        return value == null || value.isBlank() ? null : value;
    }

    /** 없으면 null, `true`/`false`만 받는다. 다른 값은 계약 오류로 알린다. */
    private static Boolean flag(String value) {
        if (value == null) return null;
        if (value.equals("true") || value.equals("false")) return Boolean.valueOf(value);
        throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
    }

    private static Double number(String value) {
        try {
            return value == null || value.isBlank() ? null : Double.valueOf(value);
        } catch (NumberFormatException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        }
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
