package com.nebulaesthetic.repick.analysis;

import com.nebulaesthetic.repick.auth.CurrentAccount;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/**
 * 기능 ‘에이전트가 배운 것 보기’(스위치 repick.features.agent-state): 정리할 때 모델에 보여 주는 이 보관함의 참고 자료를
 * 사용자도 볼 수 있게 준다(읽기 전용). 사용자가 고친 분류의 최근 예({@link LearnedCorrections})와
 * 자주 쓰는 분류값({@link ClassVocabulary}). 그 기능이 꺼져 있으면 그 부분은 비어 있다.
 */
@RestController
@ConditionalOnProperty("repick.features.agent-state")
class AgentState {

    /** 기준마다 보여 줄 분류값 개수(정리에 쓰는 개수보다 적게, 화면에 한눈에 들어올 만큼) */
    static final int VOCABULARY_SHOWN = 8;
    /** 어느 자료와도 같지 않은 ID(‘정리하려는 자료는 뺀다’는 조건을 쓰지 않으려고 넘긴다) */
    private static final UUID NO_MATERIAL = new UUID(0, 0);

    private final ObjectProvider<LearnedCorrections> corrections;
    private final ObjectProvider<ClassVocabulary> vocabulary;

    AgentState(ObjectProvider<LearnedCorrections> corrections, ObjectProvider<ClassVocabulary> vocabulary) {
        this.corrections = corrections;
        this.vocabulary = vocabulary;
    }

    /** learned: ‘종류: "라멘 체인" → "음식점"’ 같은 한 줄씩. vocabulary: 기준(kind·topic·region) → 많이 쓰인 값 */
    record State(List<String> learned, Map<String, List<String>> vocabulary) {
    }

    @GetMapping("/api/agent/state")
    State state(CurrentAccount account) {
        var learned = corrections.getIfAvailable();
        var values = vocabulary.getIfAvailable();
        var shown = new LinkedHashMap<String, List<String>>();
        if (values != null) {
            values.vocabulary(account.id(), NO_MATERIAL)
                    .forEach((axis, names) -> shown.put(axis, names.stream().limit(VOCABULARY_SHOWN).toList()));
        }
        return new State(learned == null ? List.of()
                : learned.examples(account.id(), NO_MATERIAL).stream().map(line -> line.substring(2)).toList(), shown);
    }
}
