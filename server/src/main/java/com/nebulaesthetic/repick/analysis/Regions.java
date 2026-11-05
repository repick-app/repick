package com.nebulaesthetic.repick.analysis;

import org.springframework.core.io.ClassPathResource;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/**
 * 시·도/시·군·구 공개 목록(resources/regions/kr-sigungu.tsv)으로 지역 글을 읽는다.
 * 확인한 수준까지만 돌려준다: ‘제주 애월’은 제주특별자치도까지(애월은 목록에 없다), ‘제주 서귀포’는 서귀포시까지.
 */
final class Regions {

    /** sigungu가 null이면 시·도까지만 확인했다. */
    record Region(String sido, String sigungu) {
    }

    /** 줄임말·옛 이름 → 지금 시·도 이름(전남광주통합특별시는 2026-07-01 출범) */
    private static final Map<String, String> ALIASES = Map.ofEntries(
            Map.entry("서울", "서울특별시"), Map.entry("부산", "부산광역시"), Map.entry("대구", "대구광역시"),
            Map.entry("인천", "인천광역시"), Map.entry("대전", "대전광역시"), Map.entry("울산", "울산광역시"),
            Map.entry("세종", "세종특별자치시"), Map.entry("경기", "경기도"), Map.entry("강원", "강원특별자치도"),
            Map.entry("강원도", "강원특별자치도"), Map.entry("충북", "충청북도"), Map.entry("충남", "충청남도"),
            Map.entry("전북", "전북특별자치도"), Map.entry("전라북도", "전북특별자치도"),
            Map.entry("전남", "전남광주통합특별시"), Map.entry("전라남도", "전남광주통합특별시"),
            Map.entry("광주", "전남광주통합특별시"), Map.entry("광주광역시", "전남광주통합특별시"),
            Map.entry("전남광주", "전남광주통합특별시"), Map.entry("광주특별시", "전남광주통합특별시"),
            Map.entry("경북", "경상북도"), Map.entry("경남", "경상남도"), Map.entry("제주", "제주특별자치도"),
            Map.entry("제주도", "제주특별자치도"), Map.entry("서울시", "서울특별시"), Map.entry("부산시", "부산광역시"),
            Map.entry("대구시", "대구광역시"), Map.entry("인천시", "인천광역시"), Map.entry("대전시", "대전광역시"),
            Map.entry("울산시", "울산광역시"), Map.entry("세종시", "세종특별자치시"));

    private static final Map<String, List<String>> SIGUNGU = load();

    private Regions() {
    }

    private static Map<String, List<String>> load() {
        try {
            var text = new ClassPathResource("regions/kr-sigungu.tsv").getContentAsString(StandardCharsets.UTF_8);
            var map = new LinkedHashMap<String, List<String>>();
            for (var line : text.lines().toList()) {
                if (line.isBlank() || line.startsWith("#")) continue;
                var cols = line.split("\t", -1);
                var list = map.computeIfAbsent(cols[0], k -> new ArrayList<>());
                if (cols.length > 1 && !cols[1].isBlank()) list.add(cols[1]);
            }
            return map;
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    /** 지역 글에서 시·도(와 있으면 시·군·구)를 찾는다. 목록에서 찾지 못하면 null이다. */
    static Region parse(String text) {
        if (text == null) return null;
        var tokens = text.strip().split("[\\s,·/>]+");
        String sido = null;
        String sidoToken = null;
        for (var t : tokens) {
            var found = SIGUNGU.containsKey(t) ? t : ALIASES.get(t);
            if (found != null) {
                sido = found;
                sidoToken = t;
                break;
            }
        }
        for (var t : tokens) {
            if (t.equals(sidoToken)) continue; // ‘제주’를 시·도로 읽었으면 제주시로 다시 읽지 않는다
            if (t.isEmpty()) continue;
            var candidates = new ArrayList<Region>(); // 같은 이름이 여러 시·도에 있으면 모두 담긴다
            for (var e : SIGUNGU.entrySet()) {
                if (sido != null && !sido.equals(e.getKey())) continue;
                for (var g : e.getValue()) {
                    var bare = g.substring(0, g.length() - 1); // ‘서귀포시’ → ‘서귀포’
                    if (t.equals(g) || (bare.length() >= 2 && t.equals(bare))) candidates.add(new Region(e.getKey(), g));
                }
            }
            // 시·도를 모르면 시·군·구가 하나로 정해질 때만 쓴다(‘중구’처럼 여러 곳이면 버린다).
            if (candidates.size() == 1) return candidates.getFirst();
        }
        return sido == null ? null : new Region(sido, null);
    }
}
