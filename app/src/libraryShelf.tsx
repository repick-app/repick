import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { categoryEmoji, categoryPreview } from './core/categories';
import type { Group } from './core/groups';
import { Chip } from './design';
import { BudgetBanner, type Card, OfflineBanner } from './materials';
import { TileGrid } from './tiles';
import { colors, screenTop, space, type } from './ui';

type Axis = 'kind' | 'region';
/** 마지막으로 고른 기준 */
let lastAxis: Axis = 'kind';
const AXES: { key: Axis; label: string }[] = [
  { key: 'kind', label: '종류' },
  { key: 'region', label: '지역' },
];

/**
 * 기능 ‘보관함 선반’(features.libraryShelf): 보관함 첫 화면은 한 가지만 보인다 — 에이전트가 나눠 둔 카테고리.
 * - 제목 아래 한 줄이 이 탭이 무엇인지 말한다(메모를 종류와 지역으로 나눠 둔 곳).
 * - ‘종류’·‘지역’ 가운데 하나를 고르면 그 기준의 카테고리가 타일로 놓인다(그림 · 이름 · 수 · 안에 든 것 한두 줄).
 * - 타일을 누르면 그 카테고리의 메모만 메모 벽으로 보이고, 그 안에서 함께 붙은 태그로 더 좁힌다(memoTags.tsx의 서랍 그대로).
 * 요약 문장, 스마트 폴더 줄, 스마트 스페이스, 태그 구름은 두지 않는다. 전체·고정·정리 중·맡긴 때는 메모 탭이 맡는다.
 * 고른 기준(종류·지역)은 앱을 쓰는 동안 기억한다(타일을 열었다 돌아와도 그대로다).
 */
export function LibraryShelf({
  cards,
  kinds,
  regions,
  onOpen,
  onSelect,
}: {
  cards: Card[];
  /** 종류·지역으로 나눈 그룹(묶어 보기와 같은 값) */
  kinds: Group<Card>[];
  regions: Group<Card>[];
  onOpen: (name: string, ids: string[]) => void;
  onSelect: () => void;
}) {
  const insets = useSafeAreaInsets();
  const [axis, setAxisState] = useState<Axis>(lastAxis);
  const setAxis = (next: Axis) => {
    lastAxis = next;
    setAxisState(next);
  };
  const groups = axis === 'kind' ? kinds : regions;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.head}>
        <View style={styles.header}>
          <Text style={[type.title, styles.primary, styles.flex]} accessibilityRole="header">
            보관함
          </Text>
          {cards.length > 0 && (
            <Pressable onPress={onSelect} accessibilityRole="button" accessibilityLabel="메모 고르기" hitSlop={8}>
              <Text style={[type.label, styles.action]}>선택</Text>
            </Pressable>
          )}
        </View>
        <Text style={[type.body, styles.secondary]}>맡긴 메모를 종류와 지역으로 나눠 둔 곳이에요.</Text>
      </View>
      <OfflineBanner />
      <BudgetBanner cards={cards} />
      {cards.length > 0 ? (
        <>
          <View style={styles.axes} accessibilityRole="tablist">
            {AXES.map(({ key, label }) => (
              <Chip
                key={key}
                compact
                variant={axis === key ? 'selected' : 'page'}
                label={`${label}별`}
                onPress={() => setAxis(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: axis === key }}
              />
            ))}
          </View>
          <TileGrid
            unit="메모"
            tiles={groups.map((group) => ({
              key: `${axis}:${group.name}`,
              emoji: categoryEmoji(axis, group.name),
              name: group.name,
              count: group.cards.length,
              preview: categoryPreview(group),
              onPress: () =>
                onOpen(
                  group.name,
                  group.cards.map((c) => c.id),
                ),
            }))}
          />
        </>
      ) : (
        <Text style={[type.body, styles.muted, styles.empty]}>아직 나눠 둘 메모가 없어요.{'\n'}메모 탭에서 맡기면 여기에 종류와 지역으로 나뉘어요.</Text>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s16 },
  head: { gap: space.s4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  axes: { flexDirection: 'row', gap: space.s6 },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
