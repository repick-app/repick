package com.nebulaesthetic.repick.bundle;

import org.springframework.boot.context.properties.ConfigurationProperties;

import java.time.Duration;

/**
 * 묶음 제안 규칙의 수치(한곳). minSources: 목적 질문에 필요한 서로 다른 대상(또는 대상 없는 자료) 수,
 * period: 그 자료를 세는 기간(서버가 받은 시각 기준), minBundleMaterials: 추가 후보를 찾을 묶음의 최소 자료 수,
 * checkInterval: 주기 점검 간격(0이면 돌리지 않는다).
 */
@ConfigurationProperties("repick.suggestions")
public record SuggestionProperties(int minSources, Duration period, int minBundleMaterials, Duration checkInterval) {
}
