package com.nebulaesthetic.repick.analysis;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.core.annotation.Order;
import org.springframework.stereotype.Component;

import java.util.List;
import java.util.UUID;

/**
 * 기능 ‘큰 종류’(스위치 repick.features.broad-kinds, 목록 repick.broad-kinds).
 * 모델이 자유롭게 지은 종류(‘라멘 체인’·‘라멘집’)는 다시 써도 좁아서 잘 모이지 않는다. 그래서 대상마다 정해 둔 큰 종류
 * 목록에서 하나를 종류 분류로 함께 넣게 한다. 자세한 종류는 그대로 따로 둔다(분류는 여러 값을 가질 수 있다 — 결정 #12).
 * 큰 종류도 보통 분류값이다(따로 표시하는 칸이 없다). 어느 값이 큰 종류인지는 목록에 있는지로 알아본다.
 * shortcut: 이 기능을 켜기 전에 정리된 자료에는 큰 종류가 없다. 다시 정리될 때 붙는다.
 */
@Component
@Order(20)
@ConditionalOnProperty("repick.features.broad-kinds")
public class BroadKinds implements PromptAddon {

    static final String HEADER = "[큰 종류]";
    private static final String RULES = """
            대상마다 classifications의 종류에 아래 목록에서 맞는 큰 종류 하나를 목록의 글자 그대로 넣는다. 보관함에서 같은 종류끼리 모아 보는 데 쓴다.
            - 더 자세한 종류(예: "라멘집", "와인바")가 자료에 보이면 그 값도 종류에 따로 함께 둔다. 큰 종류로 충분하면 큰 종류만 둔다.
            - 맞는 큰 종류가 없거나 대상이 무엇인지 알 수 없으면 넣지 않는다. 목록에 없는 큰 종류를 새로 만들지 않는다.
            - basis는 다른 분류와 같은 기준으로 쓴다.
            """;

    private final List<String> names;

    BroadKinds(@Value("${repick.broad-kinds}") List<String> names) {
        this.names = names.stream().map(String::strip).filter(n -> !n.isEmpty() && !n.contains("\"")).toList();
    }

    /** 큰 종류 목록(설정에 적은 순서) */
    public List<String> names() {
        return names;
    }

    @Override
    public String name() {
        return "broad_kinds";
    }

    /** 실행 기록에는 보여 준 큰 종류 목록을 남긴다(목록이 바뀌면 어느 목록으로 정리했는지 알 수 있게). */
    @Override
    public Section section(UUID accountId, UUID materialId) {
        if (names.isEmpty()) return null;
        return new Section(HEADER + '\n' + RULES + "큰 종류: \"" + String.join("\", \"", names) + "\"", names);
    }
}
