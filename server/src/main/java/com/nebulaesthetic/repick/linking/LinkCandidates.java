package com.nebulaesthetic.repick.linking;

import java.util.List;
import java.util.UUID;

/**
 * 연결 후보 생성. 같은 보관함의 대상 중 새 항목과 같은 대상일 수 있는 것을 고른다.
 * 임베딩 등 다른 방식을 나중에 붙일 수 있게 이 인터페이스 하나 뒤에 둔다.
 */
public interface LinkCandidates {

    /** 후보를 찾을 항목. name·unit은 그 항목의 현재 이름·구분 단위(없으면 빈 문자열), fingerprint는 입력 지문이다. */
    record Query(UUID accountId, UUID materialId, UUID itemId, String name, String unit, String fingerprint) {
    }

    record Candidate(UUID targetId, double score) {
    }

    /**
     * 점수가 높은 순으로 최대 설정 수만큼. 같은 자료의 다른 항목만 연결된 대상, 같은 근거로 해당 없음·해제한 대상은 빼고,
     * 같은 근거로 대상이 삭제된 적이 있으면 후보를 내지 않는다.
     */
    List<Candidate> find(Query query);
}
