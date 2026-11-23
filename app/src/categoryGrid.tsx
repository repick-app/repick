import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { categoryEmoji, categoryPreview } from './core/categories';
import type { Group } from './core/groups';
import { Icon } from './icons';
import type { Card } from './materials';
import { colors, radius, space, type } from './ui';

// 타일마다 돌려 쓰는 그림 바탕색(색 토큰만 쓴다)
const TINTS = [colors.statusInfoBg, colors.statusWarnBg, colors.statusNeutralBg, colors.statusDangerBg];

const open = (view: string, name: string) => router.push({ pathname: '/category', params: { view, name } });

/**
 * 기능 ‘카테고리 보관함’(features.categoryLibrary): 보관함의 그룹(종류·지역·출처)을 카테고리 타일로 보인다.
 * 자료가 가장 많은 카테고리는 맨 위에 크게, 나머지는 두 칸씩 놓는다. 타일을 누르면 그 카테고리 화면으로 간다.
 * 카테고리는 사용자가 만들지 않는다. AI가 정리한 값으로 나뉘고 자료가 늘면 따라 바뀐다.
 */
export function CategoryGrid({ view, groups }: { view: string; groups: Group<Card>[] }) {
  if (!groups.length) return null;
  const [top, ...rest] = groups;
  return (
    <View style={styles.grid}>
      <Pressable
        style={styles.hero}
        onPress={() => open(view, top.name)}
        accessibilityRole="button"
        accessibilityLabel={`${top.name}, 자료 ${top.cards.length}개, 가장 많이 저장한 카테고리`}
      >
        <View style={styles.heroTop}>
          <Text style={type.title}>{categoryEmoji(view, top.name)}</Text>
          <Text style={[type.label, styles.heroNote]}>가장 많이 저장했어요</Text>
          <Icon name="chev-alt" color={colors.textOnAction} />
        </View>
        <View style={styles.heroName}>
          <Text style={[type.title, styles.onAction]} numberOfLines={1}>
            {top.name}
          </Text>
          <Text style={[type.heading, styles.onAction]}>{top.cards.length}</Text>
        </View>
        <Text style={[type.caption, styles.onAction]} numberOfLines={1}>
          {categoryPreview(top)}
        </Text>
      </Pressable>
      <View style={styles.tiles}>
        {rest.map((group, i) => (
          <Pressable
            key={group.name}
            style={styles.tile}
            onPress={() => open(view, group.name)}
            accessibilityRole="button"
            accessibilityLabel={`${group.name}, 자료 ${group.cards.length}개`}
          >
            <View style={styles.tileTop}>
              <View style={[styles.bubble, { backgroundColor: TINTS[i % TINTS.length] }]}>
                <Text style={type.heading}>{categoryEmoji(view, group.name)}</Text>
              </View>
              <View style={styles.count}>
                <Text style={[type.label, styles.secondary]}>{group.cards.length}</Text>
              </View>
            </View>
            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
              {group.name}
            </Text>
            <Text style={[type.caption, styles.muted]} numberOfLines={2}>
              {categoryPreview(group)}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.s10 },
  hero: { backgroundColor: colors.actionPrimary, borderRadius: radius.targetCard, padding: space.s16, gap: space.s6 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  heroNote: { flex: 1, color: colors.textOnAction },
  heroName: { flexDirection: 'row', alignItems: 'baseline', gap: space.s8 },
  onAction: { color: colors.textOnAction },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s10 },
  // 두 칸: 남는 너비를 나눠 갖고, 마지막 하나가 남으면 한 줄을 채운다.
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.bgPage,
    borderRadius: radius.targetCard,
    padding: space.s14,
    gap: space.s6,
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bubble: { width: 44, height: 44, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  count: {
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.pill,
    paddingHorizontal: space.s10,
    paddingVertical: space.s2,
  },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
});
