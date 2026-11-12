import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Button } from './design';
import { Icon, type IconName } from './icons';
import { colors, size, space, type } from './ui';

export type TabName = 'index' | 'library' | 'collections' | 'targets';

// repick/하단 탭 · 4개(47:425). 홈·보관함 글자는 Label, 묶음·대상 글자는 Caption이다(시안 그대로).
const TABS: { name: TabName; label: string; icon: IconName; text: object }[] = [
  { name: 'index', label: '홈', icon: 'home', text: type.label },
  { name: 'library', label: '보관함', icon: 'box-tab', text: type.label },
  { name: 'collections', label: '묶음', icon: 'stack', text: type.caption },
  { name: 'targets', label: '대상', icon: 'target-tab', text: type.caption },
];

export function TabBar({ active, onPress }: { active: string; onPress: (name: TabName) => void }) {
  return (
    <View style={styles.bar} accessibilityRole="tablist">
      {TABS.map((tab) => {
        const selected = tab.name === active;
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
            <Icon name={tab.icon} color={color} size={size.icon} />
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
  tab: { alignItems: 'center', gap: space.s3 },
  save: { position: 'absolute', right: space.s16, bottom: size.tabBar + space.s16 },
});
