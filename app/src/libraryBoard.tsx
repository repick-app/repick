import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Cover, ListRow, Rows, ShareBar } from './boardParts';
import { type Heap, shares } from './core/board';
import { libraryHeadline, smartSpaces, weekCounts } from './core/libraryBoard';
import { revisitDeck } from './core/revisit';
import type { Pile } from './core/libraryTalk';
import { Chip } from './design';
import { features } from './features';
import { Icon } from './icons';
import { BudgetBanner, type Card, OfflineBanner, SearchBar } from './materials';
import type { Pins } from './memoPins';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 스마트 폴더 하나(memoTags.tsx가 만든다) */
export type BoardFolder = { key: string; emoji: string; name: string; ids: string[] };

/** 목록 줄의 설명: 수만 보이지 않고 무엇이 모인 곳인지 적는다. */
const ABOUT: Record<string, string> = {
  pinned: '맨 위에 올려 둔 메모예요',
  week: '오늘을 포함해 7일 안에 맡긴 것이에요',
  old: '맡긴 지 오래됐는데 아직 표시하지 않았어요',
  loose: '묶음에 담아 두면 챙기기 쉬워요',
  pending: '에이전트가 아직 정리하고 있어요',
};
/** 형식 칩으로 보이는 폴더 */
const FORMS = ['text', 'link', 'image'];

/**
 * 기능 ‘보관함 보드’(features.libraryBoard): 보관함 첫 화면을 요약 → 스페이스 → 목록 줄 순서의 보드로 바꾼다.
 * 토스 앱의 화면 구성(수에 뜻을 붙인 한 줄 요약, 구성 막대, 왼쪽 그림·이름·설명·값으로 된 목록 줄)과
 * mymind의 구조(찾기 칸이 먼저, 조건에 맞는 것이 저절로 모이는 스마트 스페이스, 오래된 것을 하나씩 다시 보기)를 따랐다.
 * - 요약: 메모를 몇 개 맡고 있는지, 지난 7일 동안 얼마나 맡겼는지 말하고, 종류별 구성을 막대와 줄로 보인다(줄을 누르면 그 메모만).
 * - 하나씩 다시 보기(features.libraryRevisit): 맡긴 지 일주일이 넘은 메모를 한 장씩 넘겨 본다(/revisit).
 * - 스마트 스페이스: 종류와 지역이 겹치는 메모(‘후쿠오카 음식점’)가 저절로 모인다. 표지는 안에 든 메모의 사진이다.
 * - 모아 보기: 조건으로 모이는 폴더(고정·이번 주·묶음에 없는 것·정리 중)를 설명과 함께 한 줄씩.
 * - 맨 아래에 모든 태그와 맡긴 때가 있다.
 * 폴더·태그·스페이스를 누른 뒤의 화면(메모 벽, 함께 붙은 태그로 좁히기)은 memoTags.tsx 그대로다.
 */
export function LibraryBoard({
  cards,
  pins,
  folders,
  kinds,
  regions,
  narrowRegions,
  months,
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
  months: Pile[];
  onOpen: (names: string[], ids: string[], tag: boolean) => void;
  onSelect: () => void;
}) {
  const insets = useSafeAreaInsets();
  const byId = new Map(cards.map((c) => [c.id, c]));
  const all = cards.map((c) => c.id);
  const named = (piles: Pile[]): Heap[] => piles.filter((p) => !p.last);

  const { week, before } = weekCounts(
    cards.map((c) => c.savedAt),
    new Date(),
  );
  const head = libraryHeadline(cards.length, week, before);
  const kindShares = shares(named(kinds), all);
  const spaces = smartSpaces(named(kinds), named(narrowRegions), named(regions));
  const deck = features.libraryRevisit ? revisitDeck(cards, (id) => pins.isPinned(id) || !!byId.get(id)?.badge, new Date()) : [];

  const rows = folders.filter((f) => f.key !== 'all' && !FORMS.includes(f.key));
  const forms = folders.filter((f) => FORMS.includes(f.key));
  const pairs: (typeof spaces)[] = [];
  for (let i = 0; i < spaces.length; i += 2) pairs.push(spaces.slice(i, i + 2));

  const cloud = (title: string, piles: Pile[], hash = true) =>
    piles.length > 0 && (
      <View style={styles.block}>
        <Text style={[type.caption, styles.muted]}>{title}</Text>
        <View style={styles.cloud}>
          {piles.map((pile) => (
            <Chip
              key={pile.name}
              compact
              variant={pile.last ? 'neutral' : 'card'}
              label={`${hash && !pile.last ? '#' : ''}${pile.name} ${pile.ids.length}`}
              onPress={() => onOpen([pile.name], pile.ids, hash && !pile.last)}
              accessibilityLabel={`${hash ? '태그 ' : ''}${pile.name}, ${pile.ids.length}개`}
            />
          ))}
        </View>
      </View>
    );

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

      <View style={styles.card}>
        <View style={styles.block}>
          <Text style={[type.title, styles.primary]} accessibilityRole="header">
            {head.title}
          </Text>
          <Text style={[type.body, styles.secondary]}>{head.line}</Text>
        </View>
        {cards.length > 0 && (
          <>
            <ShareBar shares={kindShares} total={cards.length} hash onOpen={(share) => onOpen([share.name], share.ids, !share.rest)} />
            <View style={styles.divider} />
            <Pressable style={styles.footer} onPress={() => onOpen(['모든 메모'], all, false)} accessibilityRole="button">
              <Text style={[type.label, styles.secondary]}>모든 메모 {cards.length}개 보기</Text>
              <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
            </Pressable>
          </>
        )}
      </View>

      {deck.length > 0 && (
        <Pressable
          style={styles.revisit}
          onPress={() => router.push('/revisit')}
          accessibilityRole="button"
          accessibilityLabel={`오래된 메모 ${deck.length}개 하나씩 다시 보기`}
        >
          <View style={styles.stack}>
            <Cover cards={deck.slice(0, 1)} height={size.targetThumb} />
          </View>
          <View style={styles.rowBody}>
            <Text style={[type.bodyStrong, styles.primary]}>오래된 메모 {deck.length}개를 다시 볼까요?</Text>
            <Text style={[type.caption, styles.info]}>한 장씩 넘기며 남길지, 고정할지, 지울지 정해요</Text>
          </View>
          <Icon name="chev-alt" color={colors.statusInfoText} size={size.iconSmall} />
        </Pressable>
      )}

      {spaces.length > 0 && (
        <View style={styles.block}>
          <View style={styles.block2}>
            <Text style={[type.heading, styles.primary]} accessibilityRole="header">
              스마트 스페이스
            </Text>
            <Text style={[type.caption, styles.muted]}>종류와 지역이 맞는 메모가 저절로 모여요. 새로 맡기면 알아서 들어가요.</Text>
          </View>
          {pairs.map((pair, i) => (
            <View key={i} style={styles.pair}>
              {pair.map((space_) => (
                <Pressable
                  key={space_.names.join(' ')}
                  style={styles.space}
                  onPress={() => onOpen(space_.names, space_.ids, true)}
                  accessibilityRole="button"
                  accessibilityLabel={`${space_.names.join(' ')}, ${space_.ids.length}개`}
                >
                  <Cover cards={space_.ids.map((id) => byId.get(id)).filter((c): c is Card => !!c)} />
                  <View style={styles.spaceBody}>
                    <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                      {space_.names.join(' ')}
                    </Text>
                    <Text style={[type.caption, styles.muted]}>메모 {space_.ids.length}개</Text>
                  </View>
                </Pressable>
              ))}
              {pair.length < 2 && <View style={styles.flex} />}
            </View>
          ))}
        </View>
      )}

      {rows.length > 0 && (
        <View style={styles.block}>
          <Text style={[type.heading, styles.primary]} accessibilityRole="header">
            모아 보기
          </Text>
          <Rows>
            {rows.map((folder) => (
              <ListRow
                key={folder.key}
                face={<Text style={type.body}>{folder.emoji}</Text>}
                title={folder.name}
                sub={ABOUT[folder.key]}
                value={`${folder.ids.length}개`}
                tone={folder.key === 'pending' ? 'info' : 'plain'}
                onPress={() => onOpen([folder.name], folder.ids, false)}
              />
            ))}
          </Rows>
        </View>
      )}

      {cards.length > 0 && (
        <View style={styles.card}>
          <Text style={[type.heading, styles.primary]} accessibilityRole="header">
            모든 태그
          </Text>
          {forms.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.caption, styles.muted]}>형식</Text>
              <View style={styles.cloud}>
                {forms.map((folder) => (
                  <Chip
                    key={folder.key}
                    compact
                    variant="card"
                    label={`${folder.emoji} ${folder.name} ${folder.ids.length}`}
                    onPress={() => onOpen([folder.name], folder.ids, false)}
                    accessibilityLabel={`${folder.name}, ${folder.ids.length}개`}
                  />
                ))}
              </View>
            </View>
          )}
          {cloud('종류 · 에이전트가 붙였어요', kinds)}
          {cloud('지역', regions)}
          {cloud('맡긴 때', months, false)}
        </View>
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
  info: { color: colors.statusInfoText },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s16, gap: space.s14 },
  block: { gap: space.s8 },
  block2: { gap: space.s2 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  footer: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s4 },
  revisit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.targetCard,
    padding: space.s14,
  },
  stack: { width: size.targetThumb, borderRadius: radius.control, overflow: 'hidden' },
  rowBody: { flex: 1, gap: space.s2 },
  pair: { flexDirection: 'row', gap: space.s10 },
  space: { flex: 1, backgroundColor: colors.bgPage, borderRadius: radius.card, overflow: 'hidden' },
  spaceBody: { paddingHorizontal: space.s12, paddingVertical: space.s10, gap: space.s2 },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
});
