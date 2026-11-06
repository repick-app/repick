package com.nebulaesthetic.repick.bundle;

import com.nebulaesthetic.repick.ApiException;
import com.nebulaesthetic.repick.auth.CurrentAccount;
import com.nebulaesthetic.repick.evaluation.ActivityLog;
import com.nebulaesthetic.repick.evaluation.Evaluation;
import com.nebulaesthetic.repick.storage.MaterialService;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.RowMapper;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Instant;
import java.util.ArrayList;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.Set;
import java.util.UUID;
import java.util.function.Supplier;
import java.util.stream.Collectors;

/**
 * 묶음 제안: 목적 질문(제안 모음·홈 한 줄)과 기존 묶음의 추가 후보(묶음 상세 띠).
 * 사용자가 승인해야만 묶음이 생기거나 자료가 들어간다. 응답하지 않은 제안·고르지 않은 후보는 상태가 바뀌지 않는다.
 * 노출(suggestion_shown: 사용자가 제안 모음·추가 후보 띠에서 볼 때, 근거 자료·공통 단서·지문 포함)·응답(suggestion_response)·
 * 적용 결과(suggestion_result: applied·failed)는 activity_events에 남긴다. 무응답은 노출 뒤 응답 기록이 없는 제안이다.
 */
@Service
public class BundleSuggestions {

    private static final Logger log = LoggerFactory.getLogger(BundleSuggestions.class);

    private final JdbcClient db;
    private final TransactionTemplate tx;
    private final SuggestionRules rules;
    private final BundleService bundles;
    private final MaterialService materials;
    private final Evaluation evaluation;
    private final ActivityLog activity;

    BundleSuggestions(JdbcClient db, TransactionTemplate tx, SuggestionRules rules, BundleService bundles,
                      MaterialService materials, Evaluation evaluation, ActivityLog activity) {
        this.db = db;
        this.tx = tx;
        this.rules = rules;
        this.bundles = bundles;
        this.materials = materials;
        this.evaluation = evaluation;
        this.activity = activity;
    }

    /** 화면에 보이는 공통 단서: axis는 region(지역)·topic(주제) */
    public record Clue(UUID id, String axis, String name) {
    }

    /** status: shown(새 제안) · deferred(보류) · accepted(검토 중, 아직 묶음 없음). applyFailed: 마지막 만들기가 실패했다. */
    public record Question(UUID id, String status, List<Clue> clues, String purpose, long materialCount,
                           boolean applyFailed, Instant createdAt) {
    }

    /** 기존 묶음에 넣을 후보가 있는 묶음 */
    public record AdditionGroup(UUID bundleId, String bundleName, long count, boolean applyFailed) {
    }

    /** dismissed: ‘아니에요’로 넘긴 목적 질문 수(같은 근거로는 다시 보이지 않는다) */
    public record SuggestionList(List<Question> questions, List<AdditionGroup> additions, long dismissed) {
    }

    /** 목적 질문 상세: 근거 자료(최근 저장순, 지운 자료는 빠진다)와 검토에 쓸 묶음 이름 */
    public record QuestionDetail(UUID id, String status, List<Clue> clues, String purpose, String suggestedName,
                                 boolean applyFailed, UUID bundleId, List<MaterialService.Summary> materials) {
    }

    public record Candidate(MaterialService.Summary material, List<Clue> clues, boolean applyFailed) {
    }

    public record Candidates(List<Candidate> candidates) {
    }

    private record Row(UUID id, String kind, UUID bundleId, String purposeText, String commonClues,
                       UUID[] materialIds, String fingerprint, String status, String applyError, Instant createdAt) {
        List<Clue> clues() {
            return SuggestionRules.parse(commonClues);
        }

        Set<UUID> clueIds() {
            return clues().stream().map(Clue::id).collect(Collectors.toSet());
        }
    }

    // ---------------------------------------------------------------- 만들기(정리 결과 적용 뒤·주기 점검)

    /** 이 계정의 제안을 다시 계산한다. 같은 계정을 동시에 계산하지 않는다. */
    public void refresh(UUID account) {
        tx.executeWithoutResult(status -> {
            db.sql("select pg_advisory_xact_lock(hashtextextended(:key, 0))")
                    .param("key", "suggestions:" + account).query().singleRow();
            var snapshot = rules.load(account);
            var rows = db.sql("select " + COLUMNS + " from suggestions where account_id = :account")
                    .param("account", account).query(ROW).list();
            refreshQuestions(account, snapshot, rows);
            refreshAdditions(account, snapshot, rows);
        });
    }

    /** 주기 점검: 모든 계정을 다시 계산한다. 한 계정이 실패해도 다음 계정을 계속한다. */
    // shortcut: 모든 계정을 차례로 돈다. 계정이 많아지면 최근에 자료·묶음이 바뀐 계정만 고른다.
    public void refreshAll() {
        for (var account : db.sql("select id from accounts").query(UUID.class).list()) {
            try {
                refresh(account);
            } catch (RuntimeException e) {
                log.warn("suggestion refresh failed for an account", e);
            }
        }
    }

    private void refreshQuestions(UUID account, SuggestionRules.Snapshot snapshot, List<Row> rows) {
        var questions = rows.stream().filter(r -> r.kind().equals(SuggestionRules.QUESTION)).toList();
        var blocked = questions.stream().filter(r -> Set.of("rejected", "suppressed").contains(r.status())).toList();
        // 그 단서로 확인된 목적이나 묶음이 있으면 묻지 않는다.
        var settled = new HashSet<>(rules.bundleClues(snapshot));
        questions.stream().filter(r -> Set.of("accepted", "confirmed_only").contains(r.status()))
                .forEach(r -> settled.addAll(r.clueIds()));
        var open = new ArrayList<>(questions.stream().filter(r -> Set.of("shown", "deferred").contains(r.status())).toList());
        for (var q : rules.questions(snapshot)) {
            if (blocked.stream().anyMatch(r -> covers(r, q)) || !Collections.disjoint(q.clueIds(), settled)) continue;
            var same = open.stream().filter(r -> !Collections.disjoint(r.clueIds(), q.clueIds())).findFirst();
            if (same.isPresent()) {
                open.remove(same.get());
                if (!same.get().fingerprint().equals(q.fingerprint())) {
                    db.sql("""
                                    update suggestions set material_ids = :materials, common_clues = cast(:clues as jsonb),
                                           fingerprint = :fingerprint
                                    where account_id = :account and id = :id and status in ('shown', 'deferred')
                                    """)
                            .param("materials", q.materialIds().toArray(UUID[]::new)).param("clues", SuggestionRules.json(q.clues()))
                            .param("fingerprint", q.fingerprint()).param("account", account).param("id", same.get().id())
                            .update();
                }
            } else {
                rules.insert(account, SuggestionRules.QUESTION, null, q.materialIds(), q.clues(), q.fingerprint(), "shown");
            }
        }
        // 근거가 사라진 미응답 질문은 지운다(응답한 기록은 남는다).
        open.forEach(r -> db.sql("""
                        delete from suggestions where account_id = :account and id = :id and status in ('shown', 'deferred')
                        """)
                .param("account", account).param("id", r.id()).update());
    }

    private void refreshAdditions(UUID account, SuggestionRules.Snapshot snapshot, List<Row> rows) {
        var additions = rows.stream().filter(r -> r.kind().equals(SuggestionRules.ADDITION)).toList();
        var blocked = additions.stream().filter(r -> Set.of("rejected", "suppressed").contains(r.status()))
                .map(Row::fingerprint).collect(Collectors.toSet());
        var open = new HashMap<String, Row>();
        additions.stream().filter(r -> r.status().equals("shown")).forEach(r -> open.put(key(r.bundleId(), r.materialIds()[0]), r));
        for (var a : rules.additions(snapshot)) {
            if (blocked.contains(a.fingerprint())) continue;
            var same = open.remove(key(a.bundleId(), a.materialId()));
            if (same == null) {
                rules.insert(account, SuggestionRules.ADDITION, a.bundleId(), List.of(a.materialId()), a.clues(), a.fingerprint(), "shown");
            } else if (!same.fingerprint().equals(a.fingerprint())) {
                db.sql("""
                                update suggestions set common_clues = cast(:clues as jsonb), fingerprint = :fingerprint
                                where account_id = :account and id = :id and status = 'shown'
                                """)
                        .param("clues", SuggestionRules.json(a.clues())).param("fingerprint", a.fingerprint())
                        .param("account", account).param("id", same.id()).update();
            }
        }
        open.values().forEach(r -> db.sql("""
                        delete from suggestions where account_id = :account and id = :id and status = 'shown'
                        """)
                .param("account", account).param("id", r.id()).update());
    }

    /**
     * 억제한 질문이 이 후보를 덮는가: 같은 지문이거나, 근거 자료와 단서가 모두 그 안에 있다.
     * 근거 자료가 지워지거나 기간을 벗어나 줄어든 것은 새 근거가 아니다(새 자료·새 단서만 새 근거).
     */
    private static boolean covers(Row suppressed, SuggestionRules.Question q) {
        return suppressed.fingerprint().equals(q.fingerprint())
                || (Set.of(suppressed.materialIds()).containsAll(q.materialIds())
                    && suppressed.clueIds().containsAll(q.clueIds()));
    }

    private static String key(UUID bundle, UUID material) {
        return bundle + "|" + material;
    }

    // ---------------------------------------------------------------- 제안 모음·목적 질문

    public SuggestionList list(CurrentAccount account) {
        // 평가의 원본 목록 조건: 제안은 정리 결과(분류)에서 나오므로 보이지 않는다.
        if (!evaluation.showsOrganization()) return new SuggestionList(List.of(), List.of(), 0);
        var questions = db.sql("""
                        select s.id, s.status, s.common_clues, s.purpose_text, s.apply_error is not null as apply_failed,
                               s.created_at, (select count(*) from materials m where m.account_id = s.account_id and m.id = any (s.material_ids)) as n
                        from suggestions s
                        where s.account_id = :account and s.kind = 'purpose_question'
                          and (s.status in ('shown', 'deferred') or (s.status = 'accepted' and s.bundle_id is null))
                        order by s.created_at desc, s.id
                        """)
                .param("account", account.id())
                .query((rs, n) -> {
                    var clues = SuggestionRules.parse(rs.getString("common_clues"));
                    return new Question(rs.getObject("id", UUID.class), rs.getString("status"), clues,
                            purpose(rs.getString("purpose_text"), clues), rs.getLong("n"), rs.getBoolean("apply_failed"),
                            rs.getTimestamp("created_at").toInstant());
                }).list();
        var additions = db.sql("""
                        select b.id as bundle_id, b.name as bundle_name, count(*) as count,
                               bool_or(s.apply_error is not null) as apply_failed
                        from suggestions s join bundles b on b.id = s.bundle_id
                        join materials m on m.account_id = s.account_id and m.id = s.material_ids[1]
                        where s.account_id = :account and s.kind = 'bundle_addition' and s.status = 'shown'
                        group by b.id, b.name order by b.name, b.id
                        """)
                .param("account", account.id()).query(AdditionGroup.class).list();
        var dismissed = db.sql("""
                        select count(*) from suggestions
                        where account_id = :account and kind = 'purpose_question' and status = 'rejected'
                        """)
                .param("account", account.id()).query(Long.class).single();
        // 검토 중(accepted)인 질문은 이미 답한 것이라 새 노출이 아니다(묶음 만들기는 적용 결과로 남는다).
        exposed(account.id(), questions.stream().filter(q -> !q.status().equals("accepted")).map(Question::id).toList());
        return new SuggestionList(questions, additions, dismissed);
    }

    public QuestionDetail question(CurrentAccount account, UUID id) {
        var row = question(account.id(), id, false);
        var clues = row.clues();
        return new QuestionDetail(row.id(), row.status(), clues, purpose(row.purposeText(), clues),
                clues.stream().map(Clue::name).collect(Collectors.joining(" ")), row.applyError() != null,
                row.bundleId(), materials.summaries(account, List.of(row.materialIds())));
    }

    /**
     * 목적 질문 응답. review(맞아요 · 묶음 만들기 검토) → accepted + 목적 기록, confirm(확인만) → confirmed_only + 목적 기록,
     * reject(아니에요) → rejected(같은 지문 억제), later(나중에) → deferred. 이미 끝난 질문이면 409다.
     */
    public QuestionDetail answer(CurrentAccount account, UUID id, String answer) {
        var allowed = switch (answer == null ? "" : answer) {
            case "review", "reject" -> Set.of("shown", "deferred", "accepted");
            case "confirm", "later" -> Set.of("shown", "deferred");
            default -> throw new ApiException(HttpStatus.BAD_REQUEST, "suggestion_invalid");
        };
        var next = switch (answer) {
            case "review" -> "accepted";
            case "confirm" -> "confirmed_only";
            case "reject" -> "rejected";
            default -> "deferred";
        };
        tx.executeWithoutResult(status -> {
            var row = question(account.id(), id, true);
            if (!allowed.contains(row.status()) || row.bundleId() != null) {
                throw new ApiException(HttpStatus.CONFLICT, "suggestion_answered");
            }
            var purpose = next.equals("accepted") || next.equals("confirmed_only") ? purpose(null, row.clues()) : row.purposeText();
            db.sql("""
                            update suggestions set status = :status, purpose_text = :purpose, responded_at = :now,
                                   apply_error = case when :status = 'rejected' then null else apply_error end
                            where account_id = :account and id = :id
                            """)
                    .param("status", next).param("purpose", purpose).param("now", rules.now())
                    .param("account", account.id()).param("id", id).update();
            record(account.id(), "suggestion_response", id, Map.of("answer", answer));
        });
        return question(account, id);
    }

    /**
     * 검토한 이름과 고른 근거 자료로 묶음을 한 트랜잭션에서 만든다(검토 응답 뒤에만). 근거 자료가 아닌 ID는 건너뛴다.
     * 실패하면 아무 묶음도 생기지 않고, 제안에 실패를 남겨 확인할 내용의 처리 문제에 보인다(다시 만들면 지워진다).
     */
    public BundleService.Created createBundle(CurrentAccount account, UUID id, String name, List<UUID> materialIds) {
        if (materialIds == null || materialIds.isEmpty() || materialIds.stream().anyMatch(Objects::isNull)) {
            throw new ApiException(HttpStatus.BAD_REQUEST, "suggestion_invalid");
        }
        return apply(account, List.of(id), () -> {
            var row = question(account.id(), id, true);
            if (!row.status().equals("accepted") || row.bundleId() != null) {
                throw new ApiException(HttpStatus.CONFLICT, "suggestion_answered");
            }
            var evidence = Set.of(row.materialIds());
            var chosen = materialIds.stream().filter(evidence::contains).distinct().toList();
            if (chosen.isEmpty()) throw new ApiException(HttpStatus.BAD_REQUEST, "suggestion_invalid");
            var created = bundles.create(account, name, chosen, "suggestion");
            db.sql("update suggestions set bundle_id = :bundle, apply_error = null where account_id = :account and id = :id")
                    .param("bundle", created.id()).param("account", account.id()).param("id", id).update();
            return created;
        });
    }

    // ---------------------------------------------------------------- 추가 후보(묶음 상세 띠)

    public Candidates candidates(CurrentAccount account, UUID bundle) {
        bundles.row(account, bundle); // 없거나 다른 계정의 묶음이면 404
        if (!evaluation.showsOrganization()) return new Candidates(List.of());
        var rows = openCandidates(account.id(), bundle, null, false);
        var byMaterial = rows.stream().collect(Collectors.toMap(r -> r.materialIds()[0], r -> r, (a, b) -> a));
        exposed(account.id(), byMaterial.values().stream().map(Row::id).toList());
        return new Candidates(materials.summaries(account, byMaterial.keySet()).stream()
                .map(m -> new Candidate(m, byMaterial.get(m.id()).clues(), byMaterial.get(m.id()).applyError() != null))
                .toList());
    }

    /** 고른 후보만 묶음에 넣는다. 고르지 않은 후보는 그대로다. 실패하면 아무것도 넣지 않고 고른 후보에 실패를 남긴다. */
    public BundleService.Added addCandidates(CurrentAccount account, UUID bundle, List<UUID> materialIds) {
        var ids = BundleService.ids(materialIds);
        bundles.row(account, bundle); // 없거나 다른 계정의 묶음이면 404
        var chosen = openCandidates(account.id(), bundle, ids, false).stream().map(Row::id).toList();
        // 응답은 적용 결과와 따로, 적용이 실패해도 남는다.
        chosen.forEach(id -> record(account.id(), "suggestion_response", id, Map.of("answer", "add")));
        return apply(account, chosen, () -> {
            var rows = openCandidates(account.id(), bundle, ids, true);
            if (rows.isEmpty()) return new BundleService.Added(0);
            var added = bundles.add(account, bundle, rows.stream().map(r -> r.materialIds()[0]).toList(), "suggestion");
            db.sql("""
                            update suggestions set status = 'accepted', responded_at = :now, apply_error = null
                            where account_id = :account and id in (:ids)
                            """)
                    .param("now", rules.now()).param("account", account.id())
                    .param("ids", rows.stream().map(Row::id).toList()).update();
            return added;
        });
    }

    /** ‘이번 후보는 넣지 않기’: 고른 후보를 거절한다. 같은 근거로는 다시 제안하지 않는다. */
    public void dismissCandidates(CurrentAccount account, UUID bundle, List<UUID> materialIds) {
        var ids = BundleService.ids(materialIds);
        bundles.row(account, bundle);
        tx.executeWithoutResult(status -> {
            for (var row : openCandidates(account.id(), bundle, ids, true)) {
                db.sql("""
                                update suggestions set status = 'rejected', responded_at = :now, apply_error = null
                                where account_id = :account and id = :id
                                """)
                        .param("now", rules.now()).param("account", account.id()).param("id", row.id()).update();
                record(account.id(), "suggestion_response", row.id(), Map.of("answer", "reject"));
            }
        });
    }

    // ---------------------------------------------------------------- 공통

    /** 적용 한 번: 성공·실패를 activity_events에 남기고, 예상하지 못한 실패는 고른 제안에 남긴다(입력 오류는 남기지 않는다). */
    private <T> T apply(CurrentAccount account, List<UUID> suggestionIds, Supplier<T> work) {
        try {
            return tx.execute(status -> {
                var result = work.get();
                suggestionIds.forEach(id -> record(account.id(), "suggestion_result", id, Map.of("result", "applied")));
                return result;
            });
        } catch (ApiException e) {
            throw e;
        } catch (RuntimeException e) {
            log.warn("suggestion apply failed", e);
            var message = String.valueOf(e.getMessage());
            tx.executeWithoutResult(status -> {
                if (!suggestionIds.isEmpty()) {
                    db.sql("update suggestions set apply_error = :error where account_id = :account and id in (:ids)")
                            .param("error", message.substring(0, Math.min(500, message.length())))
                            .param("account", account.id()).param("ids", suggestionIds).update();
                }
                suggestionIds.forEach(id -> record(account.id(), "suggestion_result", id, Map.of("result", "failed")));
            });
            throw new ApiException(HttpStatus.INTERNAL_SERVER_ERROR, "suggestion_apply_failed");
        }
    }

    private static final RowMapper<Row> ROW = (rs, n) -> new Row(
            rs.getObject("id", UUID.class), rs.getString("kind"), rs.getObject("bundle_id", UUID.class),
            rs.getString("purpose_text"), rs.getString("common_clues"), (UUID[]) rs.getArray("material_ids").getArray(),
            rs.getString("fingerprint"), rs.getString("status"), rs.getString("apply_error"),
            rs.getTimestamp("created_at").toInstant());

    private static final String COLUMNS = """
            id, kind, bundle_id, purpose_text, common_clues::text as common_clues, material_ids, fingerprint, status,
            apply_error, created_at""";

    private Row question(UUID account, UUID id, boolean lock) {
        return db.sql("select " + COLUMNS + " from suggestions where account_id = :account and id = :id"
                        + " and kind = 'purpose_question'" + (lock ? " for update" : ""))
                .param("account", account).param("id", id).query(ROW).optional()
                .orElseThrow(() -> new ApiException(HttpStatus.NOT_FOUND, "suggestion_not_found"));
    }

    /** 이 묶음의 아직 답하지 않은 추가 후보(지운 자료는 빠진다). materialIds가 있으면 그 자료만. */
    private List<Row> openCandidates(UUID account, UUID bundle, Set<UUID> materialIds, boolean lock) {
        return db.sql("select " + COLUMNS + """
                         from suggestions s
                        where s.account_id = :account and s.bundle_id = :bundle and s.kind = 'bundle_addition'
                          and s.status = 'shown' and exists (select 1 from materials m where m.account_id = s.account_id and m.id = s.material_ids[1])
                        """ + (materialIds == null ? "" : " and s.material_ids[1] in (:ids)")
                        + " order by s.created_at, s.id" + (lock ? " for update" : ""))
                .param("account", account).param("bundle", bundle)
                .param("ids", materialIds == null ? Set.of(new UUID(0, 0)) : materialIds)
                .query(ROW).list();
    }

    /** 목적 문구: 확인한 목적이 있으면 그것, 아니면 공통 단서 이름(모델로 목적을 추론하지 않는다) */
    private static String purpose(String recorded, List<Clue> clues) {
        return recorded != null ? recorded : clues.stream().map(Clue::name).collect(Collectors.joining(" · "));
    }

    private void record(UUID account, String type, UUID subject, Map<String, Object> payload) {
        activity.record(account, type, subject, payload);
    }

    /**
     * 노출 기록: 사용자가 본 제안마다 무엇을 근거로 보였는지 남긴다. 같은 근거(지문)로는 한 번만 남기고, 응답한 뒤 다시 보면
     * (보류한 제안 등) 다시 남긴다.
     */
    // shortcut: 동시에 두 번 열면 같은 노출이 두 번 남을 수 있고, 확인은 계정의 행동 기록을 훑는다. 집계가 흔들리거나
    // 느려지면 (제안, 지문)별 마지막 노출을 제안 행에 둔다.
    private void exposed(UUID account, List<UUID> ids) {
        if (ids.isEmpty()) return;
        var rows = db.sql("select " + COLUMNS + """
                         from suggestions s where s.account_id = :account and s.id in (:ids)
                          and not exists (select 1 from activity_events e
                                          where e.account_id = s.account_id and e.subject_id = s.id::text
                                            and e.event_type = 'suggestion_shown'
                                            and e.payload->>'fingerprint' = s.fingerprint
                                            and e.id > coalesce((select max(r.id) from activity_events r
                                                                 where r.account_id = s.account_id
                                                                   and r.subject_id = s.id::text
                                                                   and r.event_type = 'suggestion_response'), 0))
                        """)
                .param("account", account).param("ids", ids).query(ROW).list();
        for (var r : rows) {
            var payload = new LinkedHashMap<String, Object>();
            payload.put("kind", r.kind());
            if (r.bundleId() != null) payload.put("bundleId", r.bundleId());
            payload.put("materialIds", List.of(r.materialIds()));
            payload.put("clues", r.clues());
            payload.put("fingerprint", r.fingerprint());
            record(account, "suggestion_shown", r.id(), payload);
        }
    }
}
