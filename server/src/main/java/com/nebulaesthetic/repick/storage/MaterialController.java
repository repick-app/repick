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
    private final MaterialDeletion deletion;

    MaterialController(MaterialService materials, MaterialDeletion deletion) {
        this.materials = materials;
        this.deletion = deletion;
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
                        @RequestParam(required = false) String sharedText,
                        @RequestParam(required = false) String supplementForItemId) throws IOException {
        materials.upload(account, new MaterialService.NewMaterial(id, kind, inputPath, parse(savedAt), text, url,
                blankToNull(memo), bytes(file), bytes(preview), parse(capturedAt), number(captureLat),
                number(captureLng), flag(locationEnabled), blankToNull(sharedUrl), blankToNull(sharedText),
                uuid(supplementForItemId)));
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

    record Clue(String text) {
    }

    /** ‘아는 내용 적기’: 항목에 사용자 단서를 붙이고 그 항목만 다시 알아본다. */
    @PostMapping("/api/materials/{id}/items/{itemId}/clues")
    @ResponseStatus(HttpStatus.ACCEPTED)
    void addClue(CurrentAccount account, @PathVariable UUID id, @PathVariable UUID itemId, @RequestBody Clue body) {
        materials.addClue(account, id, itemId, body == null ? null : body.text());
    }

    record Location(Boolean enabled, Boolean reanalyze) {
    }

    /** 사진별 위치 사용 켜기·끄기(끌 때 reanalyze면 위치 없이 다시 분석). 바뀐 자료 상세를 돌려준다. */
    @PutMapping("/api/materials/{id}/location")
    MaterialService.Detail location(CurrentAccount account, @PathVariable UUID id, @RequestBody Location body) {
        if (body == null || body.enabled() == null) throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        return materials.setLocation(account, id, body.enabled(), Boolean.TRUE.equals(body.reanalyze()));
    }

    record Memo(String memo) {
    }

    /** 자료 메모. 저장한 뒤의 자료 상세를 돌려준다. */
    @PutMapping("/api/materials/{id}/memo")
    MaterialService.Detail memo(CurrentAccount account, @PathVariable UUID id,
                                @RequestBody Memo body) {
        return materials.saveMemo(account, id, body == null ? null : body.memo());
    }

    record Ids(List<UUID> ids) {
    }

    /** 삭제 미리보기: 찾은 자료 수와 영향(대표 정보가 빠지는 대상, 마지막 자료가 되는 대상) */
    @PostMapping("/api/materials/delete-preview")
    MaterialDeletion.Preview deletePreview(CurrentAccount account, @RequestBody Ids body) {
        return deletion.preview(account, body == null ? null : body.ids());
    }

    /** 자료 삭제(한 건·여러 건). 전부 지우거나 아무것도 지우지 않는다. */
    @PostMapping("/api/materials/delete")
    @ResponseStatus(HttpStatus.NO_CONTENT)
    void delete(CurrentAccount account, @RequestBody Ids body) {
        deletion.delete(account, body == null ? null : body.ids());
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

    private static UUID uuid(String value) {
        try {
            return value == null || value.isBlank() ? null : UUID.fromString(value);
        } catch (IllegalArgumentException e) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "material_invalid");
        }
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

    // [로컬 시연 전용 — 커밋 금지] 보관함 목적 그룹
    @GetMapping(value = "/api/material-groups", produces = MediaType.APPLICATION_JSON_VALUE)
    String groups(CurrentAccount account) {
        return materials.purposeGroups(account);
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
