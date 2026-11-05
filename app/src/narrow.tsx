import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import type { ConditionCandidates, NarrowCondition, NarrowQuery } from './core/store';
import { colors } from './ui';

export type Kind = 'image' | 'link' | 'text';
export type Period = 'all' | '7d' | '30d' | '365d';

/** 좁혀 찾기 조건. 내용 조건은 화면에 보일 이름을 함께 둔다. */
export type Filters = { kinds: Kind[]; period: Period; conditions: (NarrowCondition & { label: string })[] };

export const NO_FILTERS: Filters = { kinds: [], period: 'all', conditions: [] };

const KIND: Record<Kind, string> = { image: '사진', link: '링크', text: '텍스트' };
const PERIOD: Record<Period, string> = { all: '전체', '7d': '최근 7일', '30d': '최근 30일', '365d': '최근 1년' };
const DAYS: Record<Period, number> = { all: 0, '7d': 7, '30d': 30, '365d': 365 };
const AXIS: Record<string, string> = { kind: '종류', topic: '주제', region: '지역' };

export const hasFilters = (f: Filters) => f.kinds.length > 0 || f.period !== 'all' || f.conditions.length > 0;

/** 선택한 조건을 서버 질의로 바꾼다. */
export function toQuery(query: string, f: Filters, now = new Date()): NarrowQuery {
  return {
    query: query.trim() || undefined,
    kinds: f.kinds.length ? f.kinds : undefined,
    savedFrom: f.period === 'all' ? undefined : new Date(now.getTime() - DAYS[f.period] * 86_400_000).toISOString(),
    conditions: f.conditions.map(({ label: _label, ...c }) => c),
  };
}

/** 선택한 조건 칩. 패널을 접어도 결과 위에 보이고, 한 번에 해제한다. */
export function SelectedFilters({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  if (!hasFilters(filters)) return null;
  const labels = [
    ...filters.kinds.map((k) => KIND[k]),
    ...(filters.period === 'all' ? [] : [PERIOD[filters.period]]),
    ...filters.conditions.map((c) => c.label),
  ];
  return (
    <View style={styles.selected}>
      <Text style={styles.selectedText}>{labels.join(' · ')}</Text>
      <Pressable onPress={() => onChange(NO_FILTERS)} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.link}>모두 해제</Text>
      </Pressable>
    </View>
  );
}

function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <Pressable
      style={[styles.chip, on && styles.chipOn]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
    >
      <Text style={[styles.chipText, on && styles.chipTextOn]}>{label}</Text>
    </Pressable>
  );
}

/** 좁혀 찾기 패널: 저장 정보(형식·저장 시기)와 보관함에 실제로 있는 내용 조건(성격·자료 수) */
export function NarrowPanel({ filters, onChange }: { filters: Filters; onChange: (f: Filters) => void }) {
  const [candidates, setCandidates] = useState<ConditionCandidates | null>(null);
  useEffect(() => {
    void store.conditions().then(setCandidates);
  }, []);

  const toggleKind = (k: Kind) =>
    onChange({ ...filters, kinds: filters.kinds.includes(k) ? filters.kinds.filter((x) => x !== k) : [...filters.kinds, k] });
  const toggle = (c: NarrowCondition & { label: string }) => {
    const same = (x: NarrowCondition) =>
      x.type === c.type && (c.type === 'class' ? x.id === c.id : x.name === c.name && x.value === c.value);
    onChange({
      ...filters,
      conditions: filters.conditions.some(same)
        ? filters.conditions.filter((x) => !same(x))
        : [...filters.conditions, c],
    });
  };
  const isOn = (c: NarrowCondition) =>
    filters.conditions.some((x) =>
      c.type === 'class' ? x.id === c.id : x.type === 'attribute' && x.name === c.name && x.value === c.value,
    );

  const byId = new Map(candidates?.classes.map((c) => [c.id, c]) ?? []);
  // 지역은 상위 지역 이름을 붙여 보인다(‘제주특별자치도 › 서귀포시’).
  const className = (c: ConditionCandidates['classes'][number]) =>
    c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name;
  const attributeNames = [...new Set(candidates?.attributes.map((a) => a.name) ?? [])];

  return (
    <View style={styles.panel}>
      <Text style={styles.group}>자료 형식</Text>
      <View style={styles.chips}>
        {(Object.keys(KIND) as Kind[]).map((k) => (
          <Chip key={k} label={KIND[k]} on={filters.kinds.includes(k)} onPress={() => toggleKind(k)} />
        ))}
      </View>
      <Text style={styles.group}>저장 시기</Text>
      <View style={styles.chips}>
        {(Object.keys(PERIOD) as Period[]).map((p) => (
          <Chip key={p} label={PERIOD[p]} on={filters.period === p} onPress={() => onChange({ ...filters, period: p })} />
        ))}
      </View>
      {candidates === null ? (
        <Text style={styles.hint}>내용 조건을 불러오지 못했어요.</Text>
      ) : (
        <>
          {(['kind', 'topic', 'region'] as const).map((axis) => {
            const values = candidates.classes.filter((c) => c.axis === axis);
            if (!values.length) return null;
            return (
              <View key={axis} style={styles.section}>
                <Text style={styles.group}>{AXIS[axis]}</Text>
                <View style={styles.chips}>
                  {values.map((c) => {
                    const label = className(c);
                    return (
                      <Chip
                        key={c.id}
                        label={`${label} · ${c.materials}`}
                        on={isOn({ type: 'class', id: c.id })}
                        onPress={() => toggle({ type: 'class', id: c.id, label })}
                      />
                    );
                  })}
                </View>
              </View>
            );
          })}
          {attributeNames.map((name) => (
            <View key={name} style={styles.section}>
              <Text style={styles.group}>속성 · {name}</Text>
              <View style={styles.chips}>
                {candidates.attributes
                  .filter((a) => a.name === name)
                  .map((a) => (
                    <Chip
                      key={a.value}
                      label={`${a.value} · ${a.materials}`}
                      on={isOn({ type: 'attribute', name, value: a.value })}
                      onPress={() => toggle({ type: 'attribute', name, value: a.value, label: `${name}: ${a.value}` })}
                    />
                  ))}
              </View>
            </View>
          ))}
          <Text style={styles.hint}>내용 조건은 한 항목이 모두 만족해야 맞아요.</Text>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    gap: 8,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  section: { gap: 8 },
  group: { fontSize: 13, fontWeight: '600', color: colors.muted, marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderColor: colors.border, borderWidth: 1, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  chipOn: { backgroundColor: colors.primarySoft, borderColor: colors.primary },
  chipText: { fontSize: 14, color: colors.text },
  chipTextOn: { color: colors.primary, fontWeight: '600' },
  hint: { fontSize: 12, color: colors.muted },
  selected: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  selectedText: { flex: 1, fontSize: 13, color: colors.text },
  link: { fontSize: 13, fontWeight: '600', color: colors.primary },
});
