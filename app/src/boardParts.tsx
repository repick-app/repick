import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './icons';
import { colors, radius, size, space, type } from './ui';

/**
 * 보관함 보드·묶음 보드가 함께 쓰는 조각.
 * - ListRow·Rows: 이름 · 값 · 화살표로 된 목록 줄과 그 줄을 담는 흰 카드(토스의 목록 줄 구성).
 * - Meter: 챙긴 것 / 챙길 것 진행 막대.
 */

/** 목록 한 줄: 이름 · 오른쪽 값 · 화살표 */
export function ListRow({ title, value, onPress }: { title: string; value?: string; onPress: () => void }) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={[title, value].filter(Boolean).join(', ')}>
      <Text style={[type.bodyStrong, styles.primary, styles.flex]} numberOfLines={1}>
        {title}
      </Text>
      {value ? <Text style={[type.body, styles.muted]}>{value}</Text> : null}
      <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

/** 목록 줄을 담는 흰 카드. 줄 사이에 가는 선을 넣는다. */
export function Rows({ children }: { children: ReactNode[] }) {
  const rows = children.filter(Boolean);
  return (
    <View style={styles.rows}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 && <View style={styles.divider} />}
          {row}
        </View>
      ))}
    </View>
  );
}

/** 진행 막대: 챙긴 것 / 챙길 것 */
export function Meter({ done, total }: { done: number; total: number }) {
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }}>
      <View style={[styles.fill, { flex: done }]} />
      <View style={{ flex: Math.max(total - done, 0) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s16, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8, paddingVertical: space.s14 },
  track: { flexDirection: 'row', height: space.s6, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.statusNeutralBg },
  fill: { backgroundColor: colors.actionPrimary },
});
