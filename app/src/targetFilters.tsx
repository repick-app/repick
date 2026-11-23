import { StyleSheet, Text, View } from 'react-native';
import { Chip } from './design';
import { colors, space, type } from './ui';

type Stage = 'all' | 'want' | 'done';

const STAGES: [Stage, string][] = [
  ['all', '전체'],
  ['want', '할 일'],
  ['done', '해 봄'],
];

/** 대상 탭의 ‘보기’ 버튼에 적을 말: 정렬 · 고른 종류 · 고른 진행 상태 */
export function targetViewLabel(sort: string, kind: string | undefined, stage: Stage) {
  const stageLabel = stage === 'all' ? undefined : STAGES.find(([key]) => key === stage)?.[1];
  return [sort, kind, stageLabel].filter(Boolean).join(' · ');
}

/**
 * 기능 ‘단순한 화면’(features.simpleUi)의 대상 탭 거르기: 화면에 늘어놓던 종류 칩 줄과 진행 상태 칩 줄을
 * ‘정렬’ 시트 안으로 옮긴다. 화면에는 검색 칸과 ‘최근 연결순 ▾’ 버튼 하나만 남는다. 하는 일은 칩일 때와 같다.
 */
export function TargetSheetFilters({
  kinds,
  kind,
  onKind,
  stage,
  onStage,
  stageCounts,
}: {
  kinds: { id: string; name: string }[];
  kind: string | null;
  onKind: (id: string | null) => void;
  stage: Stage;
  onStage: (stage: Stage) => void;
  /** 진행 상태를 고른 대상이 있을 때만 준다(없으면 진행 상태 거르기를 보이지 않는다). */
  stageCounts?: Record<Stage, number>;
}) {
  return (
    <>
      {kinds.length > 0 && (
        <View style={styles.group}>
          <Text style={[type.caption, styles.muted]}>종류로 거르기</Text>
          <View style={styles.chips}>
            {[{ id: null as string | null, name: '전체' }, ...kinds].map((k) => (
              <Chip
                key={k.id ?? 'all'}
                compact
                label={k.name}
                variant={kind === k.id ? 'selected' : 'card'}
                onPress={() => onKind(k.id)}
                accessibilityState={{ selected: kind === k.id }}
              />
            ))}
          </View>
        </View>
      )}
      {stageCounts && (
        <View style={styles.group}>
          <Text style={[type.caption, styles.muted]}>진행 상태로 거르기</Text>
          <View style={styles.chips}>
            {STAGES.map(([key, label]) => (
              <Chip
                key={key}
                compact
                label={`${label} ${stageCounts[key]}`}
                variant={stage === key ? 'selected' : 'card'}
                onPress={() => onStage(key)}
                accessibilityState={{ selected: stage === key }}
              />
            ))}
          </View>
        </View>
      )}
    </>
  );
}

const styles = StyleSheet.create({
  group: { gap: space.s8, paddingTop: space.s12 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
  muted: { color: colors.textMuted },
});
