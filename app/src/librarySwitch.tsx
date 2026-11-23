import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { features } from './features';
import { colors, radius, space, type } from './ui';

const VIEWS = [
  { key: 'library', label: '자료', path: '/library' },
  { key: 'targets', label: '대상', path: '/targets' },
  { key: 'collections', label: '묶음', path: '/collections' },
] as const;

/**
 * 보관함 안 전환(features.agentStructure): 자료 · 대상 · 묶음.
 * 탭이 홈·보관함·에이전트 셋일 때, 대상과 묶음은 보관함의 보기로 들어간다(화면 자체는 그대로다).
 * 스위치가 꺼져 있으면 아무것도 그리지 않는다(대상·묶음은 원래대로 하단 탭이다).
 */
export function LibrarySwitch({ current }: { current: (typeof VIEWS)[number]['key'] }) {
  if (!features.agentStructure) return null;
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {VIEWS.map((view) => {
        const selected = view.key === current;
        return (
          <Pressable
            key={view.key}
            style={[styles.tab, selected && styles.on]}
            onPress={() => !selected && router.navigate(view.path)}
            accessibilityRole="tab"
            accessibilityState={{ selected }}
          >
            <Text style={[selected ? type.bodyStrong : type.body, selected ? styles.text : styles.secondary]}>{view.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

// 보관함 묶어 보기 전환(library.tsx의 views)과 같은 모양
const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.control,
    padding: space.s4,
    gap: space.s4,
  },
  tab: { flex: 1, alignItems: 'center', paddingVertical: space.s8, borderRadius: radius.thumb },
  on: { backgroundColor: colors.bgPage },
  text: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
});
