package com.nebulaesthetic.repick.storage;

import com.nebulaesthetic.repick.auth.CurrentAccount;

import java.util.List;
import java.util.Set;
import java.util.UUID;

/**
 * 자료 삭제에 붙는 다른 모듈의 처리 자리. 대상(대표 정보 영향)이 쓰고, 묶음(#61)·공유(#63·#64)·보완 단서(#59)가
 * 같은 자리에 붙는다. 항목·정보값·연결·후보는 외래키(on delete cascade)로 함께 지워지므로 여기서 지우지 않는다.
 */
public interface MaterialDeletionHook {

    /**
     * 삭제 미리보기에 보일 영향. 지우기 전 상태에서 계산한다.
     * kind: target_info(대표 정보가 빠짐) · last_material(대상의 마지막 자료). 다른 모듈이 종류를 더한다.
     */
    record Impact(String kind, UUID id, String name, List<String> fields) {
    }

    default List<Impact> impacts(CurrentAccount account, Set<UUID> materialIds) {
        return List.of();
    }

    /** 자료 삭제 트랜잭션 안에서, 자료 행을 지우기 직전에 부른다. 예외를 던지면 아무것도 지우지 않는다. */
    default void beforeDelete(CurrentAccount account, Set<UUID> materialIds) {
    }
}
