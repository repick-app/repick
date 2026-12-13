import { router, useLocalSearchParams } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentSay } from '../agentSay';
import { useAddToBundle } from '../bundles';
import { categoryEmoji } from '../core/categories';
import { groupByRegion, type Section } from '../core/groups';
import { categorySay } from '../core/say';
import { useFacets } from '../facets';
import { features } from '../features';
import { GroupRows } from '../groupRows';
import { type LibraryView, viewGroups } from '../groupViews';
import { Icon } from '../icons';
import { type Card, useMaterials } from '../materials';
import { colors, radius, screenTop, size, space, type } from '../ui';

/**
 * 카테고리 화면(features.categoryLibrary): 보관함의 카테고리 타일을 누르면 그 카테고리의 자료만 보인다.
 * - 종류 카테고리는 그 안을 지역으로 나눈다(일본·서울특별시 …).
 * - 지역 카테고리는 그 안을 작은 지역으로 나눈다(후쿠오카·오사카 …).
 * 같은 대상의 자료는 한 줄로 접고, 자료 줄 아래에 들어 있는 묶음 이름을 보인다(보관함 묶어 보기와 같다).
 */
export default function Category() {
  const { view, name } = useLocalSearchParams<{ view: string; name: string }>();
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const group = viewGroups(view as LibraryView, cards, facets).find((g) => g.name === name);
  // 카테고리에서 묶음으로(features.categoryToBundle): 이 카테고리나 그 안의 한 구획을 통째로 묶음에 담고, 담은 묶음으로 간다.
  const bundling = useAddToBundle((bundleId) => router.push({ pathname: '/bundle/[id]', params: { id: bundleId } }));
  const toBundle = (list: Card[], label: string, what: string) =>
    features.categoryToBundle ? (
      <Pressable
        onPress={() => void bundling.start(list.map((c) => c.id))}
        accessibilityRole="button"
        accessibilityLabel={`${what} 자료 ${list.length}개 묶음에 담기`}
        hitSlop={8}
      >
        <Text style={[type.label, styles.action]}>{label}</Text>
      </Pressable>
    ) : null;

  let sections: Section<Card>[] = [];
  if (group) {
    // 종류 카테고리는 지역으로 한 번 더 나눈다. 지역이 하나뿐이면 나누지 않는다.
    const byRegion = view === 'kind' && facets ? groupByRegion(group.cards, facets) : [];
    sections =
      byRegion.length >= 2
        ? byRegion.map((g) => ({ name: g.name, cards: g.cards }))
        : (group.sections ?? [{ name: '', cards: group.cards }]);
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" style={styles.back} hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
            <Text style={[type.heading, styles.primary]}>{features.oneScreen ? '홈' : '보관함'}</Text>
          </Pressable>
          <View style={styles.grow} />
          {group && sections.length < 2 && toBundle(group.cards, '묶음에 담기', name)}
        </View>
        <View style={styles.titleRow}>
          <Text style={type.title}>{categoryEmoji(view, name)}</Text>
          <Text style={[type.title, styles.primary, styles.grow]} numberOfLines={1} accessibilityRole="header">
            {name}
          </Text>
          {group && <Text style={[type.label, styles.muted]}>자료 {group.cards.length}</Text>}
        </View>
        {/* 에이전트 말 통일(features.agentSay): 이 카테고리를 어떻게 나눠 두었는지 말한다. */}
        {features.agentSay && group && <AgentSay text={categorySay(name, group.cards.length, view, sections.length)} />}
        {!group ? (
          <Text style={[type.body, styles.empty]}>{cards.length ? '이 카테고리에 지금은 자료가 없어요.' : '불러오는 중…'}</Text>
        ) : (
          sections.map((section) => (
            <View key={section.name} style={styles.section}>
              {section.name ? (
                <View style={styles.sectionHead}>
                  <Text style={[type.label, styles.muted, styles.grow]}>
                    {section.name} · {section.cards.length}
                  </Text>
                  {sections.length >= 2 && toBundle(section.cards, '묶음에 담기', section.name)}
                </View>
              ) : null}
              <View style={styles.card}>
                <GroupRows group={{ cards: section.cards }} facets={facets} fold />
              </View>
            </View>
          ))
        )}
      </ScrollView>
      {bundling.element}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s14 },
  header: { flexDirection: 'row', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  grow: { flex: 1 },
  section: { gap: space.s6 },
  sectionHead: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  action: { color: colors.actionPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 80 },
});
