import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './design';
import { features } from './features';
import { Icon, type IconName } from './icons';
import { useBundleBadge } from './tabBadge';
import { colors, size, space, type } from './ui';

export type TabName = 'index' | 'library' | 'collections' | 'targets' | 'agent';

// repick/하단 탭 · 4개(47:425). 홈·보관함 글자는 Label, 묶음·대상 글자는 Caption이다(시안 그대로).
const TABS: { name: TabName; label: string; icon: IconName; text: object }[] = [
  // 대화 홈(features.talkHome): 홈이 대화가 된다.
  // 메모 벽(features.memoHome): 홈이 메모 앱의 첫 화면이 된다.
  { name: 'index', label: features.talkHome ? '대화' : features.memoHome ? '메모' : '홈', icon: 'home', text: type.label },
  { name: 'library', label: '보관함', icon: 'box-tab', text: type.label },
  // 할 일(features.todoTab): 묶음 탭이 챙길 것 목록이 된다(todoBoard.tsx).
  { name: 'collections', label: features.todoTab ? '할 일' : '묶음', icon: 'stack', text: type.caption },
  { name: 'targets', label: '대상', icon: 'target-tab', text: type.caption },
];

/**
 * 두 자리(features.twoTabs): 하단 탭은 맡기는 곳 ‘메모’와 꺼내는 곳 ‘보관함’ 둘이다. ‘할 일’ 탭을 빼고 둘을 고르게 놓는다.
 * 묶음과 챙긴 표시가 보관함에 있을 때만 뺀다(없으면 갈 곳이 없어진다).
 */
const TWO =
  features.twoTabs && features.libraryPanes && features.libraryBundles && features.doneMark && features.libraryDone && !features.agentStructure;

// 에이전트 구조(features.agentStructure): 홈·보관함·에이전트 셋. 대상·묶음은 보관함 안 전환(librarySwitch.tsx)으로 간다.
const AGENT_TABS: typeof TABS = [TABS[0], TABS[1], { name: 'agent', label: '에이전트', icon: 'spark', text: type.label }];

export function TabBar({ active, onPress }: { active: string; onPress: (name: TabName) => void }) {
  // 대상 탭 빼기(features.hideTargets): 하단 탭에서 ‘대상’을 뺀다. 대상 상세는 자료 상세·카테고리의 접힌 줄에서 연다.
  const tabs = (features.agentStructure ? AGENT_TABS : features.hideTargets ? TABS.filter((t) => t.name !== 'targets') : TABS).filter(
    (t) => !(TWO && t.name === 'collections'),
  );
  // 대상·묶음 화면에 있을 때는 보관함 탭이 선택된 것으로 보인다.
  const current = features.agentStructure && (active === 'collections' || active === 'targets') ? 'library' : active;
  // 기능 나누기(features.separate): 묶음 제안은 묶음 탭에서만 보이므로, 답할 제안이 있으면 묶음 탭에 점을 찍는다.
  const bundleBadge = useBundleBadge(features.separate);
  return (
    <View style={[styles.bar, TWO && styles.two]} accessibilityRole="tablist">
      {tabs.map((tab) => {
        const selected = tab.name === current;
        const color = selected ? colors.actionPrimary : colors.textMuted;
        return (
          <Pressable
            key={tab.name}
            style={styles.tab}
            onPress={() => onPress(tab.name)}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected }}
          >
            <View>
              <Icon name={tab.icon} color={color} size={size.icon} />
              {/* 보관함의 묶음(features.libraryBundles): 묶음 제안은 보관함의 ‘묶음별’에서 답하므로 점도 보관함에 찍는다. */}
              {tab.name === (features.libraryBundles && features.libraryPanes ? 'library' : 'collections') && bundleBadge && <View style={styles.badge} accessibilityLabel="새 제안 있음" />}
            </View>
            <Text style={[tab.text, { color }]}>{tab.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** 탭 위 ‘＋ 저장’ (홈 50:499: 모서리 999인 Primary 버튼, 탭 바 위 16, 오른쪽 16) */
export function SaveButton({ onPress }: { onPress: () => void }) {
  return <Button label="＋ 저장" pill style={styles.save} onPress={onPress} accessibilityLabel="저장" />;
}

const styles = StyleSheet.create({
  bar: {
    height: size.tabBar,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    paddingTop: space.s10,
    paddingBottom: space.s28,
    paddingHorizontal: space.s28,
    backgroundColor: colors.bgPage,
    borderTopWidth: size.border,
    borderTopColor: colors.borderSubtle,
  },
  two: { justifyContent: 'space-around' },
  tab: { alignItems: 'center', gap: space.s3 },
  badge: {
    position: 'absolute',
    top: -space.s2,
    right: -space.s4,
    width: space.s8,
    height: space.s8,
    borderRadius: space.s4,
    backgroundColor: colors.statusDangerText,
  },
  save: { position: 'absolute', right: space.s16, bottom: size.tabBar + space.s16 },
});
