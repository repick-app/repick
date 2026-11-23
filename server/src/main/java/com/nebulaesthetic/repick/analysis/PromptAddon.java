package com.nebulaesthetic.repick.analysis;

import java.util.UUID;

/**
 * 정리 프롬프트 덧붙임: 기능 하나가 정리 A·검색 보완 B2의 시스템 프롬프트 뒤에 단락 하나를 붙인다.
 * 기능을 더하려면 이 인터페이스를 구현한 {@code @Component} 파일 하나를 더하고, 빼려면 그 파일을 지우거나
 * 스위치({@code repick.features.*})를 false로 둔다. 정리 코드(OrganizeMaterial·SearchSupplement)는 고치지 않는다.
 * 붙이는 순서는 {@code @Order}를 따른다.
 * 단락은 시스템 프롬프트에만 붙는다: 자료 입력(글·이미지)이 아니므로 입력 지문(같은 근거)을 바꾸지 않는다.
 */
interface PromptAddon {

    /** 실행 기록(analysis_runs.input_transform의 prompt_addons)에 남는 이름 */
    String name();

    /** 이 자료를 정리할 때 붙일 단락. 붙일 것이 없으면 null이다. */
    Section section(UUID accountId, UUID materialId);

    /** text: 붙일 글(머리글 포함). note: 실행 기록에 남길 값(무엇을 보여 줬는지 알아볼 수 있는 짧은 값) */
    record Section(String text, Object note) {
    }
}
