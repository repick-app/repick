package com.nebulaesthetic.repick.analysis;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.stereotype.Component;

import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.UUID;

/** 켜져 있는 {@link PromptAddon}을 모아 시스템 프롬프트 뒤에 붙일 글과 실행 기록에 남길 값을 만든다. */
@Component
class PromptAddons {

    private static final Logger log = LoggerFactory.getLogger(PromptAddons.class);

    private final List<PromptAddon> addons;

    // 덧붙임 기능이 모두 꺼져 있으면 빈 목록이다(ObjectProvider가 아니면 빈이 하나도 없을 때 서버가 시작되지 않는다).
    PromptAddons(ObjectProvider<PromptAddon> addons) {
        this.addons = addons.orderedStream().toList();
    }

    /** text: 시스템 프롬프트 뒤에 그대로 붙일 글(없으면 빈 문자열). notes: 덧붙임 이름 → 실행 기록에 남길 값 */
    record Applied(String text, Map<String, Object> notes) {

        /** 실행 기록의 입력 변환에 덧붙임을 남긴 입력(붙인 것이 없으면 그대로) */
        AnalysisInput.Prepared noted(AnalysisInput.Prepared prepared) {
            if (notes.isEmpty()) return prepared;
            var transform = new LinkedHashMap<>(prepared.transform());
            transform.put("prompt_addons", notes);
            return new AnalysisInput.Prepared(prepared.images(), prepared.text(), transform, prepared.fingerprint(),
                    prepared.itemFingerprints(), prepared.usedLocation());
        }
    }

    Applied forMaterial(UUID accountId, UUID materialId) {
        var text = new StringBuilder();
        var notes = new LinkedHashMap<String, Object>();
        for (var addon : addons) {
            PromptAddon.Section section;
            try {
                section = addon.section(accountId, materialId);
            } catch (RuntimeException e) {
                // 덧붙임은 정리를 돕는 참고 글이다. 하나가 실패해도 정리는 그 단락 없이 계속한다.
                log.warn("prompt addon {} failed", addon.name(), e);
                continue;
            }
            if (section == null || section.text().isBlank()) continue;
            text.append("\n\n").append(section.text().strip());
            notes.put(addon.name(), section.note());
        }
        return new Applied(text.toString(), notes);
    }
}
