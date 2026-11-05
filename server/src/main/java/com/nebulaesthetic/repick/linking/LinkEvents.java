package com.nebulaesthetic.repick.linking;

import java.util.UUID;

/**
 * 연결이 바뀔 때 다른 모듈(공유)이 같은 트랜잭션에서 따라 처리할 일. 연결을 바꾸는 곳이 트랜잭션 안에서 낸다.
 */
public final class LinkEvents {

    private LinkEvents() {
    }

    /** 사용자 결정으로 자료의 항목이 대상에서 빠졌다(해제·다른 대상에 재연결). */
    public record Ended(UUID accountId, UUID materialId, UUID targetId) {
    }

    /** 연결에 확인이 필요해졌다. needs_confirmation을 켜는 곳은 이 이벤트를 함께 낸다. */
    public record NeedsConfirmation(UUID accountId, UUID materialId, UUID targetId) {
    }
}
