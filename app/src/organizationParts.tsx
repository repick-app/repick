import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { Organization } from './core/store';
import { Icon } from './icons';
import { colors, size, space, type } from './ui';

// 자료 상세(organization.tsx)와 간단한 정보 카드(simpleInfo.tsx)가 함께 쓰는 조각. 두 파일이 서로 부르지 않게 따로 둔다.

type Value = NonNullable<Organization['descriptiveTitle']>;

/** 근거 종류. 사용자 값은 ‘내가 수정함’으로 따로 보인다. */
export const BASIS: Record<Value['basis'], string> = {
  original: '원본에서 읽음',
  inferred: 'AI 추정',
  searched: '검색 근거',
  user: '내가 수정함',
};

/** 항목 행동 줄의 글자 단추(N1 57:738): 앞 단추는 연필 + action/primary, 뒤는 text/secondary */
export function ActionText({ label, onPress, pencil, edit }: { label: string; onPress: () => void; pencil?: boolean; edit?: boolean }) {
  return (
    // edit: 예전 ‘✎ …’ 수정 링크였던 단추라 접근성 이름을 그대로 둔다.
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={edit ? `✎ ${label}` : undefined} hitSlop={8} style={styles.action}>
      {pencil && <Icon name="pencil" color={colors.actionPrimary} size={size.icon14} />}
      <Text style={[type.label, { color: pencil ? colors.actionPrimary : colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

/** 이름 칸 44 + 값(정리된 정보 33:114) */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[type.caption, styles.muted, styles.infoLabel]}>{label}</Text>
      <View style={styles.grow}>{children}</View>
    </View>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted },
  grow: { flex: 1 },
  action: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  infoLabel: { width: size.labelColumnWide },
});
