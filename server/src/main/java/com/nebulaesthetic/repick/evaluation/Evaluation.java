package com.nebulaesthetic.repick.evaluation;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;

import java.util.Locale;

/**
 * 평가 모드: 서버 설정 하나(repick.evaluation.condition)로 재사용 비교의 세 조건을 바꾼다. 비우면 평가가 아니다(일반 사용).
 * 조건은 읽기(검색·표시)만 바꾸고 정리·연결 처리는 같게 둔다. 앱에는 조건을 알리지 않는다(일반 사용자에게 노출하지 않음).
 * <ul>
 *   <li>raw_list(원본 목록): AI 정리 결과를 검색·표시에서 빼고 기본 저장 정보(원문·메모·링크 주소·확보한 본문)로만 찾는다.</li>
 *   <li>ai_organize(AI 정리): 연결 표시(항목의 연결·대상·연결 할 일)만 뺀다.</li>
 *   <li>with_linking(연결 추가): 일반 사용과 같다. 행동 기록에 조건이 붙는다.</li>
 * </ul>
 */
@Component
public class Evaluation {

    public enum Condition {
        RAW_LIST, AI_ORGANIZE, WITH_LINKING;

        /** activity_events.eval_condition 값 */
        public String db() {
            return name().toLowerCase(Locale.ROOT);
        }
    }

    private final Condition condition;

    public Evaluation(@Value("${repick.evaluation.condition:}") String condition) {
        // 잘못 적은 값은 일반 사용으로 넘어가지 않고 시작에서 실패한다.
        this.condition = condition == null || condition.isBlank() ? null
                : Condition.valueOf(condition.strip().toUpperCase(Locale.ROOT));
    }

    /** 평가 조건. 평가가 아니면 null이다. */
    public Condition condition() {
        return condition;
    }

    /** AI 정리 결과(설명형 제목·요약·키워드·분류·속성·항목)를 보여 주고 찾는다. */
    public boolean showsOrganization() {
        return condition() != Condition.RAW_LIST;
    }

    /** 연결(항목의 연결·대상·연결 할 일)을 보여 준다. */
    public boolean showsLinks() {
        var c = condition();
        return c == null || c == Condition.WITH_LINKING;
    }
}
