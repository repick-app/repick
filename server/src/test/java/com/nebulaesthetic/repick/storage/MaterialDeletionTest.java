package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.linking.LinkFixture;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpHeaders;
import org.springframework.http.ResponseEntity;

import java.util.List;
import java.util.Map;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/** 자료 삭제(#60): 미리보기, 한 트랜잭션 삭제, 삭제 뒤 도착한 결과, 빈 대상 유지를 HTTP로만 확인한다. */
@SuppressWarnings("unchecked")
class MaterialDeletionTest extends LinkFixture {

    @Autowired
    FailingDeletionHook hook;

    @AfterEach
    void disarm() {
        hook.fail = false;
    }

    ResponseEntity<Map> preview(String as, Object... ids) {
        return http.post().uri("/api/materials/delete-preview").header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .body(Map.of("ids", List.of(ids))).retrieve().toEntity(Map.class);
    }

    int delete(String as, Object... ids) {
        return http.post().uri("/api/materials/delete").header(HttpHeaders.AUTHORIZATION, "Bearer " + as)
                .body(Map.of("ids", List.of(ids))).retrieve().toBodilessEntity().getStatusCode().value();
    }

    List<Map<String, Object>> impacts(Object... ids) {
        var body = preview(token, ids).getBody();
        return (List<Map<String, Object>>) body.get("impacts");
    }

    String originalKey(UUID material) {
        return db.sql("select original_key from materials where id = :id").param("id", material)
                .query(String.class).single();
    }

    @Test
    void aMaterialWithNoTargetHasNoImpactAndDeletingRemovesItAndItsOriginal() {
        var id = save(FakeClaudeGateway.defaultJson("메모"));
        var original = ORIGINALS_DIR.resolve(originalKey(id));
        assertThat(original).exists();

        assertThat(preview(token, id).getBody()).containsEntry("count", 1).containsEntry("impacts", List.of());
        assertThat(delete(token, id)).isEqualTo(204);

        assertThat(get("/api/materials/" + id, token).getStatusCode().value()).isEqualTo(404);
        assertThat(original).doesNotExist();
        // 이미 지운 자료를 다시 지워도(응답 유실 뒤 재시도) 성공이다.
        assertThat(delete(token, id)).isEqualTo(204);
    }

    @Test
    void anotherAccountsMaterialIsNeitherPreviewedNorDeleted() {
        var id = save(FakeClaudeGateway.defaultJson("메모"));
        var other = signUp();

        assertThat(preview(other, id).getBody()).containsEntry("count", 0);
        assertThat(delete(other, id)).isEqualTo(204);
        assertThat(get("/api/materials/" + id, token).getStatusCode().value()).isEqualTo(200);
    }

    @Test
    void noIdsOrTooManyIdsAreRejected() {
        assertThat(preview(token).getStatusCode().value()).isEqualTo(400);
        assertThat(delete(token)).isEqualTo(400);
        var many = new Object[201];
        for (int i = 0; i < many.length; i++) many[i] = UUID.randomUUID();
        assertThat(delete(token, many)).isEqualTo(400);
    }

    @Test
    void previewNamesRepresentativeInfoThatOnlyThisMaterialGaveAndTheLastMaterialOfATarget() {
        var first = save(place("책방 무사", "", "서점", "조용함"));
        var target = (String) link(first).get("targetId");
        claude.thenJudge(Map.of(target, "같음"), "다름", List.of("상호명"));
        var second = save(mention("책방 무사", "", "식별").replace("\"value\": \"신발\"", "\"value\": \"서점\""));
        assertThat(link(second)).containsEntry("targetId", target);

        // 이름·종류는 다른 자료에도 있어 남고, 이 자료에서만 나온 분위기가 빠진다.
        assertThat(impacts(first)).singleElement().satisfies(i -> assertThat(i)
                .containsEntry("kind", "target_info").containsEntry("id", target)
                .containsEntry("name", "책방 무사").containsEntry("fields", List.of("분위기")));
        // 같은 정보가 다른 자료에 있으면 영향이 없다.
        assertThat(impacts(second)).isEmpty();
        // 두 자료를 함께 지우면 마지막 자료가 된다.
        assertThat(impacts(first, second)).singleElement().satisfies(i -> assertThat(i)
                .containsEntry("kind", "last_material").containsEntry("id", target)
                .containsEntry("name", "책방 무사"));
    }

    @Test
    void deletingTheLastMaterialKeepsTheTargetWithItsMemoButNoMaterialInfo() {
        var id = save(place("책방 무사", "", "서점", "조용함"));
        var target = (String) link(id).get("targetId");
        http.put().uri("/api/targets/{id}/memo", target).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .body(Map.of("memo", "주말에 가 보기")).retrieve().toBodilessEntity();

        assertThat(delete(token, id)).isEqualTo(204);

        assertThat(targets()).isEmpty();
        assertThat((List<Map<String, Object>>) list("").get("empty")).singleElement().satisfies(t -> assertThat(t)
                .containsEntry("id", target).containsEntry("materialCount", 0).containsEntry("badge", "no_materials"));
        var detail = get("/api/targets/" + target, token).getBody();
        assertThat(detail).containsEntry("memo", "주말에 가 보기").containsEntry("name", null)
                .containsEntry("materials", List.of()).containsEntry("attributes", List.of());
        assertThat((List<?>) ((Map<String, Object>) detail.get("names")).get("values")).isEmpty();
        assertThat(db.sql("select count(*) from items where material_id = :m").param("m", id).query(Long.class)
                .single()).isZero();
        assertThat(db.sql("select count(*) from activity_events where event_type = 'material_delete'")
                .query(Long.class).single()).isPositive();
    }

    @Test
    void ifAnyPartFailsNothingIsDeletedAndTheOriginalStays() {
        var a = save(mention("책방 무사", "", "식별"));
        var b = save(FakeClaudeGateway.defaultJson("메모"));
        var original = ORIGINALS_DIR.resolve(originalKey(b));

        hook.fail = true;
        assertThat(delete(token, a, b)).isEqualTo(500);

        assertThat(get("/api/materials/" + a, token).getStatusCode().value()).isEqualTo(200);
        assertThat(get("/api/materials/" + b, token).getStatusCode().value()).isEqualTo(200);
        assertThat(original).exists();
        assertThat(link(a)).containsEntry("state", "linked");
        assertThat(targets()).singleElement().satisfies(t -> assertThat(t).containsEntry("materialCount", 1));
    }

    @Test
    void aWaitingJobIsCancelledSoNothingRunsForTheDeletedMaterial() {
        var id = UUID.randomUUID();
        var form = new org.springframework.util.LinkedMultiValueMap<String, Object>();
        form.add("kind", "text");
        form.add("inputPath", "text_input");
        form.add("savedAt", "2026-11-05T01:00:00Z");
        form.add("text", "아직 정리 전");
        http.put().uri("/api/materials/{id}", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(org.springframework.http.MediaType.MULTIPART_FORM_DATA).body(form).retrieve()
                .toBodilessEntity();

        assertThat(delete(token, id)).isEqualTo(204);
        runAllPendingJobs();

        assertThat(claude.requests).isEmpty();
        assertThat(db.sql("select status from jobs where material_id = :m").param("m", id).query(String.class)
                .list()).containsOnly("cancelled");
    }

    @Test
    void aResultArrivingAfterTheMaterialWasDeletedIsNotApplied() {
        var id = save(FakeClaudeGateway.defaultJson("메모"));
        http.post().uri("/api/materials/{id}/reanalyze", id).header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .retrieve().toBodilessEntity();

        // 모델이 답하는 사이에 자료가 지워진다.
        claude.thenRespondAfter(() -> assertThat(delete(token, id)).isEqualTo(204), mention("책방 무사", "", "식별"));
        runAllPendingJobs();

        assertThat(claude.requests).isNotEmpty();
        assertThat(db.sql("select count(*) from items where material_id = :m").param("m", id).query(Long.class)
                .single()).isZero();
        assertThat(db.sql("select count(*) from info_values where material_id = :m").param("m", id)
                .query(Long.class).single()).isZero();
        assertThat(targets()).isEmpty();
        assertThat(db.sql("select status from jobs where material_id = :m order by id desc limit 1").param("m", id)
                .query(String.class).single()).isEqualTo("cancelled");
    }
}
