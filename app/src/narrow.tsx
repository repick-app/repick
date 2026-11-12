import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ConditionCandidates, NarrowCondition, NarrowQuery } from './core/store';
import { Chip as DesignChip } from './design';
import { Icon } from './icons';
import { colors, radius, size, space, type } from './ui';

export type Kind = 'image' | 'link' | 'text';
export type Period = 'all' | '7d' | '30d' | '365d';

/** 좁혀 찾기 조건. 내용 조건은 화면에 보일 이름을 함께 둔다. */
export type Filters = { kinds: Kind[]; period: Period; conditions: (NarrowCondition & { label: string })[] };

export const NO_FILTERS: Filters = { kinds: [], period: 'all', conditions: [] };

const KIND: Record<Kind, string> = { image: '사진', link: '링크', text: '텍스트' };
const PERIOD: Record<Period, string> = { all: '전체', '7d': '최근 7일', '30d': '최근 30일', '365d': '최근 1년' };
const DAYS: Record<Period, number> = { all: 0, '7d': 7, '30d': 30, '365d': 365 };
/** 분류 기준 이름(좁혀 찾기 성격·단어 일치 근거에서 함께 쓴다) */
export const AXIS: Record<string, string> = { kind: '종류', topic: '주제', region: '지역' };

/** 같은 내용 조건인가(분류값은 ID, 속성은 이름·값) */
const sameCondition = (a: NarrowCondition, b: NarrowCondition) =>
  a.type === b.type && (a.type === 'class' ? a.id === b.id : a.name === b.name && a.value === b.value);

/**
 * 좁혀 찾기 진입·접기 버튼(보관함·다시 찾기 화면). 검색 칸 오른쪽의 아이콘 버튼(D1 130:1227)이고,
 * applied(적용 중인 조건 수)가 있으면 ‘좁혀 찾기 n’ 정보 버튼(안1-3 43:318)이다.
 */
export function NarrowButton({ onPress, expanded, applied }: { onPress: () => void; expanded?: boolean; applied?: number }) {
  return (
    <Pressable
      style={applied ? styles.narrowApplied : styles.narrowButton}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel="좁혀 찾기"
      accessibilityState={expanded === undefined ? undefined : { expanded }}
    >
      {applied ? (
        <Text style={[type.label, styles.infoText]}>좁혀 찾기 {applied}</Text>
      ) : (
        <Icon name="sliders-2" color={colors.textPrimary} size={size.iconSmall} />
      )}
    </Pressable>
  );
}

/** 적용 중인 좁혀 찾기 조건 수(형식·시기·내용 조건 하나하나) */
export const filterCount = (f: Filters) => f.kinds.length + (f.period === 'all' ? 0 : 1) + f.conditions.length;

/** 선택한 조건의 화면 이름(형식 · 시기 · 내용 조건 순) */
export const filterLabels = (f: Filters) => [
  ...f.kinds.map((k) => KIND[k]),
  ...(f.period === 'all' ? [] : [PERIOD[f.period]]),
  ...f.conditions.map((c) => c.label),
];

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

/**
 * 선택한 조건 칩. 패널을 접어도 결과 위에 보이고, 한 번에 해제한다.
 * 검색어와 함께면 ‘좁혀 찾기 · … ✕’ 칩 하나(D2 130:1312), 조건만이면 정보 칩 + ‘모두 해제’(안1-3 43:320)다.
 */
export function SelectedFilters({
  filters,
  onChange,
  withQuery,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  withQuery?: boolean;
}) {
  if (!hasFilters(filters)) return null;
  const labels = filterLabels(filters);
  const clear = () => onChange(NO_FILTERS);
  if (withQuery) {
    return (
      <View style={styles.chips}>
        <DesignChip
          variant="quickSelected"
          label={`좁혀 찾기 · ${labels.join(' · ')} ✕`}
          onPress={clear}
          accessibilityLabel="좁혀 찾기 조건 모두 해제"
        />
      </View>
    );
  }
  // 내용 조건이 둘 이상이면 한 항목이 모두 만족해야 한다(같은 항목).
  const label = `${labels.join(' · ')}${filters.conditions.length > 1 ? ' (같은 항목)' : ''}`;
  return (
    <View style={styles.selected}>
      <View style={styles.selectedChips}>
        {/* 칩 하나에 조건 전부가 들어 있어 개별 해제가 없다. ✕는 시안 모양만 두고 해제는 ‘모두 해제’로 한다. */}
        <DesignChip variant="info" removable label={label} accessibilityRole="text" accessibilityLabel={labels.join(' · ')} />
      </View>
      <Pressable onPress={clear} accessibilityRole="button" accessibilityLabel="좁혀 찾기 조건 모두 해제" hitSlop={8}>
        <Text style={[type.label, styles.link]}>모두 해제</Text>
      </Pressable>
    </View>
  );
}

/** 조건 칩(안1-1 43:218·43:228): 고르지 않으면 흰 바탕·테두리, 고르면 정보 칩 */
function Chip({ label, on, onPress }: { label: string; on: boolean; onPress: () => void }) {
  return (
    <DesignChip
      variant={on ? 'info' : 'page'}
      label={label}
      onPress={onPress}
      accessibilityState={{ selected: on }}
    />
  );
}

/**
 * 좁혀 찾기 패널: 저장 정보(형식·저장 시기)와 보관함에 실제로 있는 내용 조건(성격·자료 수).
 * candidates는 불러오는 중이면 undefined, 불러오지 못했으면 null이다.
 */
export function NarrowPanel({
  filters,
  onChange,
  candidates,
}: {
  filters: Filters;
  onChange: (f: Filters) => void;
  candidates: ConditionCandidates | null | undefined;
}) {
  const toggleKind = (k: Kind) =>
    onChange({ ...filters, kinds: filters.kinds.includes(k) ? filters.kinds.filter((x) => x !== k) : [...filters.kinds, k] });
  const isOn = (c: NarrowCondition) => filters.conditions.some((x) => sameCondition(x, c));
  const toggle = (c: NarrowCondition & { label: string }) =>
    onChange({
      ...filters,
      conditions: isOn(c) ? filters.conditions.filter((x) => !sameCondition(x, c)) : [...filters.conditions, c],
    });

  const byId = new Map(candidates?.classes.map((c) => [c.id, c]) ?? []);
  // 지역은 상위 지역 이름을 붙여 보인다(‘제주특별자치도 › 서귀포시’).
  const className = (c: ConditionCandidates['classes'][number]) =>
    c.parentId && byId.get(c.parentId) ? `${byId.get(c.parentId)!.name} › ${c.name}` : c.name;
  const attributeNames = [...new Set(candidates?.attributes.map((a) => a.name) ?? [])];

  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text style={[type.heading, styles.title]} accessibilityRole="header">
          좁혀 찾기
        </Text>
        <Pressable
          onPress={() => onChange(NO_FILTERS)}
          accessibilityRole="button"
          accessibilityLabel="좁혀 찾기 조건 모두 해제"
          hitSlop={8}
        >
          <Text style={[type.label, styles.link]}>모두 지우기</Text>
        </Pressable>
      </View>
      <View style={styles.group}>
        <Text style={[type.label, styles.muted]}>저장 정보</Text>
        <Text style={[type.bodyStrong, styles.text]}>자료 형식</Text>
        <View style={styles.chips}>
          {(Object.keys(KIND) as Kind[]).map((k) => (
            <Chip key={k} label={KIND[k]} on={filters.kinds.includes(k)} onPress={() => toggleKind(k)} />
          ))}
        </View>
        <Text style={[type.bodyStrong, styles.text]}>저장 시기</Text>
        <View style={styles.chips}>
          {(Object.keys(PERIOD) as Period[]).map((p) => (
            <Chip key={p} label={PERIOD[p]} on={filters.period === p} onPress={() => onChange({ ...filters, period: p })} />
          ))}
        </View>
      </View>
      <View style={styles.group}>
        <Text style={[type.label, styles.muted]}>내용 조건</Text>
        <Text style={[type.caption, styles.secondary]}>내 보관함에 실제로 있는 값에서 골라요.</Text>
        {candidates === undefined ? (
          <Text style={[type.caption, styles.muted]}>내용 조건을 불러오는 중…</Text>
        ) : candidates === null ? (
          <Text style={[type.caption, styles.muted]}>내용 조건을 불러오지 못했어요.</Text>
        ) : (
          <>
            {(['kind', 'topic', 'region'] as const).map((axis) => {
              const values = candidates.classes.filter((c) => c.axis === axis);
              if (!values.length) return null;
              return (
                <View key={axis} style={styles.group}>
                  <Text style={[type.bodyStrong, styles.text]}>{AXIS[axis]}</Text>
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
              <View key={name} style={styles.group}>
                <Text style={[type.bodyStrong, styles.text]}>속성 · {name}</Text>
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
            {/* 안1-1 43:248 ‘같은 항목 안내’ */}
            <View style={styles.sameItem}>
              <Text style={[type.caption, styles.secondary]}>
                내용 조건을 함께 고르면 한 대상 항목이 모두 맞아야 해요. 제주 카페와 서울 서점이 따로 담긴 자료는 넣지 않아요.
              </Text>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 안1-1 43:209 조건 시트를 다시 찾기 화면 안에 펼친다(시트 대신 패널, 옵션 A).
  panel: {
    gap: space.s18,
    backgroundColor: colors.bgPage,
    borderRadius: radius.sheet,
    paddingHorizontal: space.s16,
    paddingTop: space.s18,
    paddingBottom: space.s28,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  group: { gap: space.s10 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  secondary: { color: colors.textSecondary },
  link: { color: colors.actionPrimary },
  infoText: { color: colors.statusInfoText },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 },
  sameItem: {
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s12,
    paddingVertical: space.s10,
    gap: space.s4,
  },
  selected: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  selectedChips: { flex: 1, flexDirection: 'row', flexWrap: 'wrap', rowGap: space.s8 },
  // D1 130:1227: 테두리 없는 흰 사각 버튼
  narrowButton: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14 },
  // 안1-3 43:318: 적용 중
  narrowApplied: {
    height: size.searchCompact,
    justifyContent: 'center',
    paddingHorizontal: space.s14,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
  },
});
