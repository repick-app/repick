import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ListRow, Rows } from './boardParts';
import { type Heap, libraryHeadline, smartSpaces, weekCount } from './core/libraryBoard';
import type { Pile } from './core/libraryTalk';
import { revisitDeck } from './core/revisit';
import { Chip } from './design';
import { features } from './features';
import { BudgetBanner, type Card, OfflineBanner, SearchBar } from './materials';
import type { Pins } from './memoPins';
import { colors, screenTop, space, type } from './ui';

/** 스마트 폴더 하나(memoTags.tsx가 만든다) */
export type BoardFolder = { key: string; emoji: string; name: string; ids: string[] };

/** 목록 줄로 보이는 폴더(이 순서). 형식(메모·링크·사진)은 메모 탭의 칩이 거른다. */
const ROWS = ['all', 'pinned', 'week', 'loose', 'pending'];

/**
 * 기능 ‘보관함 보드’(features.libraryBoard): 보관함 첫 화면을 한 줄 요약 → 목록 한 장 → 스마트 스페이스 → 태그로 줄여 보인다.
 * 토스 앱의 화면 구성(수를 한 문장으로 말하는 요약, 이름·값·화살표뿐인 목록 줄)과
 * mymind의 구조(찾기 칸이 먼저, 조건에 맞는 것이 저절로 모이는 스마트 스페이스, 오래된 것을 하나씩 다시 보기)를 따랐다.
 * - 요약: 메모를 몇 개 맡고 있는지, 지난 7일 동안 얼마나 맡겼는지 두 줄.
 * - 목록: 모든 메모 · 고정한 메모 · 이번 주에 맡긴 것 · 묶음에 없는 것 · 정리 중 · 오래된 메모 다시 보기(features.libraryRevisit, /revisit).
 * - 스마트 스페이스: 종류와 지역이 겹치는 메모(‘후쿠오카 음식점’)가 저절로 모인다(네 개까지).
 * - 태그: 에이전트가 붙인 종류와 지역.
 * 한 가지는 한 곳에만 둔다(같은 메모 묶음을 줄·칩·카드로 되풀이하지 않는다).
 * 줄·스페이스·태그를 누른 뒤의 화면(메모 벽, 함께 붙은 태그로 좁히기)은 memoTags.tsx 그대로다.
 */
export function LibraryBoard({
  cards,
  pins,
  folders,
  kinds,
  regions,
  narrowRegions,
  onOpen,
  onSelect,
}: {
  cards: Card[];
  pins: Pins;
  folders: BoardFolder[];
  /** 태그 무더기. last는 ‘없음’ 무더기다(태그로 치지 않는다). */
  kinds: Pile[];
  regions: Pile[];
  /** 좁은 지역: 큰 지역 안의 작은 지역(도시, 시·군·구). 작은 지역이 없는 곳은 큰 지역 그대로 */
  narrowRegions: Pile[];
  onOpen: (names: string[], ids: string[], tag: boolean) => void;
  onSelect: () => void;
}) {
  const insets = useSafeAreaInsets();
  const byId = new Map(cards.map((c) => [c.id, c]));
  const named = (piles: Pile[]): Heap[] => piles.filter((p) => !p.last);

  const head = libraryHeadline(
    cards.length,
    weekCount(
      cards.map((c) => c.savedAt),
      new Date(),
    ),
  );
  const rows = ROWS.map((key) => folders.find((f) => f.key === key)).filter((f): f is BoardFolder => !!f);
  const deck = features.libraryRevisit ? revisitDeck(cards, (id) => pins.isPinned(id) || !!byId.get(id)?.badge, new Date()) : [];
  const spaces = smartSpaces(named(kinds), named(narrowRegions));
  const tags = [...named(kinds), ...named(regions)];

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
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
      <OfflineBanner />
      <BudgetBanner cards={cards} />
      {cards.length > 0 && <SearchBar variant="library" />}

      <View style={styles.summary}>
        <Text style={[type.title, styles.primary]}>{head.title}</Text>
        <Text style={[type.body, styles.secondary]}>{head.line}</Text>
      </View>

      {cards.length > 0 && (
        <Rows>
          {[
            ...rows.map((folder) => (
              <ListRow key={folder.key} title={folder.name} value={`${folder.ids.length}개`} onPress={() => onOpen([folder.name], folder.ids, false)} />
            )),
            deck.length > 0 && <ListRow key="revisit" title="오래된 메모 다시 보기" value={`${deck.length}개`} onPress={() => router.push('/revisit')} />,
          ]}
        </Rows>
      )}

      {spaces.length > 0 && (
        <View style={styles.block}>
          <Text style={[type.heading, styles.primary]} accessibilityRole="header">
            스마트 스페이스
          </Text>
          <Rows>
            {spaces.map((item) => (
              <ListRow key={item.names.join(' ')} title={item.names.join(' ')} value={`${item.ids.length}개`} onPress={() => onOpen(item.names, item.ids, true)} />
            ))}
          </Rows>
        </View>
      )}

      {tags.length > 0 && (
        <View style={styles.block}>
          <Text style={[type.heading, styles.primary]} accessibilityRole="header">
            태그
          </Text>
          <View style={styles.cloud}>
            {tags.map((tag) => (
              <Chip
                key={tag.name}
                compact
                variant="page"
                label={`#${tag.name} ${tag.ids.length}`}
                onPress={() => onOpen([tag.name], tag.ids, true)}
                accessibilityLabel={`태그 ${tag.name}, ${tag.ids.length}개`}
              />
            ))}
          </View>
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  action: { color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s20 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  summary: { gap: space.s4 },
  block: { gap: space.s10 },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
});
