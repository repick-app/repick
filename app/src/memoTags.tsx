import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { BackHandler, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHideSave } from './app/(tabs)/_layout';
import { NO_REGION, NO_TARGET, OTHER_KIND } from './core/groups';
import { type Option, optionsOf, type Pile, pilesBy } from './core/libraryTalk';
import { Chip } from './design';
import { useFacets } from './facets';
import { features } from './features';
import { viewGroups } from './groupViews';
import { Icon } from './icons';
import { LibraryBoard } from './libraryBoard';
import { LibraryPanes } from './libraryPanes';
import { LibraryShelf } from './libraryShelf';
import { BudgetBanner, type Card, dayGroup, OfflineBanner, useMaterials } from './materials';
import { usePins } from './memoPins';
import { NoteWall, useNoteActions } from './memoWall';
import { useResurface } from './resurface';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 보관함에서 열어 본 서랍 하나: 스마트 폴더나 태그(여러 개를 겹칠 수 있다)와 그 안의 메모 */
export type TagView = { names: string[]; ids: string[]; tag: boolean };

const NONE = new Set([NO_REGION, NO_TARGET, OTHER_KIND]);
const REST = '그 밖';
const THIS_WEEK = new Set(['오늘', '어제', '이번 주']);

type Folder = { key: string; emoji: string; name: string; ids: string[] };

/**
 * 기능 ‘스마트 폴더와 태그’(features.memoTags): 보관함을 메모 앱의 정리 화면으로 바꾼다(애플 메모의 스마트 폴더·태그 보기, mymind의 자동 태그를 따랐다).
 * - 스마트 폴더: 조건으로 저절로 모이는 폴더(모든 메모·고정한 메모·메모·링크·사진·이번 주에 맡긴 것·다시 볼 만한 것·묶음에 없는 것·정리 중). 내가 옮겨 담지 않는다.
 * - 태그: 에이전트가 정리하며 붙인 종류와 지역이 #태그로 모인다. 내가 붙이지 않는다.
 * - 폴더나 태그를 누르면 그 메모만 메모 벽으로 보인다. 그 안에서 함께 붙은 태그를 눌러 더 좁힌다(#음식점 → #일본 → #후쿠오카).
 * - ‘선택’은 보이는 메모를 놓고 원래 보관함의 선택 모드를 연다(묶음에 담기·지우기).
 * stack은 보관함 화면이 들고 있다(선택 모드에 다녀와도 보던 곳이 남는다).
 */
export function MemoTags({
  stack,
  onStack,
  onSelect,
}: {
  stack: TagView[];
  onStack: (stack: TagView[]) => void;
  onSelect: (only?: string[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const pins = usePins();
  const actions = useNoteActions(pins, facets);
  // 다시 볼 만한 것(features.resurface): 맡긴 지 오래됐는데 아직 표시하지 않은 것 몇 개(mymind의 Serendipity처럼 에이전트가 골라 꺼낸다).
  const old = useResurface(cards);
  const [list, setList] = useState(false);
  const hideSave = useHideSave();
  const depth = stack.length;
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      // 기기의 뒤로 버튼: 열어 본 서랍이 있으면 한 단계 돌아간다.
      const back = BackHandler.addEventListener('hardwareBackPress', () => {
        if (!depth) return false;
        onStack(stack.slice(0, -1));
        return true;
      });
      return () => {
        hideSave(false);
        back.remove();
      };
      // stack은 depth가 바뀔 때만 바뀐다.
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [hideSave, depth]),
  );

  const byId = new Map(cards.map((c) => [c.id, c]));
  const all = cards.map((c) => c.id);
  const view = stack.at(-1);
  // 지워진 메모는 열어 본 서랍에서도 뺀다.
  const current = view ? view.ids.filter((id) => byId.has(id)) : all;

  const pileOf = (group: { name: string; cards: Card[] }): Pile => ({ name: group.name, ids: group.cards.map((c) => c.id), last: NONE.has(group.name) });
  const kindGroups = viewGroups('kind', cards, facets);
  const kinds = kindGroups.map(pileOf);
  const regionGroups = viewGroups('region', cards, facets);
  const regions = regionGroups.map(pileOf);
  // 보고 있는 메모가 모두 한 큰 지역 안에 있으면 그 안의 지역(시·군·구, 도시)도 태그로 내놓는다.
  const subRegions = regionGroups.flatMap((group) => {
    const inGroup = new Set(group.cards.map((c) => c.id));
    const inside = current.length > 0 && current.every((id) => inGroup.has(id));
    return inside && group.sections ? group.sections.filter((s) => s.name !== REST).map(pileOf) : [];
  });

  const open = (names: string[], ids: string[], tag: boolean) => onStack([...stack, { names, ids, tag }]);

  if (view) {
    // 함께 붙은 태그: 지금 보는 메모를 더 좁히는 것만(전부이거나 하나도 없는 태그는 뺀다).
    const more: Option[] = [...optionsOf(kinds, current, 'kind'), ...optionsOf([...regions, ...subRegions], current, 'region')].filter(
      (option) => !NONE.has(option.name) && !view.names.includes(option.name),
    );
    const shown = current.map((id) => byId.get(id)!);
    return (
      <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <View style={styles.header}>
          <Pressable style={styles.back} onPress={() => onStack(stack.slice(0, -1))} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
            <Text style={[type.heading, styles.primary]}>{depth > 1 ? stack[depth - 2].names.map((n) => (stack[depth - 2].tag ? `#${n}` : n)).join(' ') : '보관함'}</Text>
          </Pressable>
          <View style={styles.flex} />
          {shown.length > 0 && (
            <>
              <Pressable onPress={() => setList(!list)} accessibilityRole="button" accessibilityLabel={list ? '카드로 보기' : '목록으로 보기'} hitSlop={8}>
                <Text style={[type.label, styles.action]}>{list ? '카드' : '목록'}</Text>
              </Pressable>
              <Pressable onPress={() => onSelect(current)} accessibilityRole="button" accessibilityLabel="이 메모들 고르기" hitSlop={8}>
                <Text style={[type.label, styles.action]}>선택</Text>
              </Pressable>
            </>
          )}
        </View>
        <View style={styles.titleRow}>
          <Text style={[type.title, styles.primary, styles.shrink]} accessibilityRole="header">
            {view.names.map((n) => (view.tag ? `#${n}` : n)).join(' ')}
          </Text>
          <Text style={[type.heading, styles.muted]}>{shown.length}</Text>
        </View>
        {more.length > 0 && (
          <View style={styles.block}>
            <Text style={[type.caption, styles.muted]}>함께 붙은 태그로 좁히기</Text>
            <View style={styles.cloud}>
              {more.map((option) => (
                <Chip
                  key={`${option.axis}:${option.name}`}
                  compact
                  variant="page"
                  label={`#${option.name} ${option.ids.length}`}
                  onPress={() => open(view.tag ? [...view.names, option.name] : [option.name], option.ids, true)}
                  accessibilityLabel={`태그 ${option.name}, ${option.ids.length}개`}
                />
              ))}
            </View>
          </View>
        )}
        {shown.length ? (
          <NoteWall cards={shown} facets={facets} pins={pins} list={list} dated={features.memoDates} onHold={actions.open} />
        ) : (
          <Text style={[type.body, styles.muted, styles.empty]}>여기에 해당하는 메모가 없어요.</Text>
        )}
        {actions.element}
      </ScrollView>
    );
  }

  // 정리함(features.libraryPanes): 카테고리와 그 안의 메모를 한 화면에 놓는다(libraryPanes.tsx). 서랍으로 들어가지 않는다.
  if (features.libraryPanes) {
    return (
      <>
        <LibraryPanes cards={cards} facets={facets} kinds={kindGroups} regions={regionGroups} onHold={actions.open} onSelect={(ids) => onSelect(ids)} />
        {actions.element}
      </>
    );
  }

  // 보관함 선반(features.libraryShelf): 첫 화면은 종류·지역 카테고리 타일 한 가지다(libraryShelf.tsx). 누른 뒤의 서랍은 위와 같다.
  if (features.libraryShelf) {
    return (
      <LibraryShelf
        cards={cards}
        kinds={kindGroups}
        regions={regionGroups}
        onOpen={(name, ids) => open([name], ids, !NONE.has(name))}
        onSelect={() => onSelect()}
      />
    );
  }

  const of = (test: (card: Card) => boolean) => cards.filter(test).map((c) => c.id);
  const folders: Folder[] = [
    { key: 'all', emoji: '🗂️', name: '모든 메모', ids: all },
    { key: 'pinned', emoji: '📌', name: '고정한 메모', ids: pins.pins.filter((id) => byId.has(id)) },
    { key: 'text', emoji: '📝', name: '메모', ids: of((c) => c.kind === 'text') },
    { key: 'link', emoji: '🔗', name: '링크', ids: of((c) => c.kind === 'link') },
    { key: 'image', emoji: '🖼️', name: '사진', ids: of((c) => c.kind === 'image') },
    { key: 'week', emoji: '🕒', name: '이번 주에 맡긴 것', ids: of((c) => THIS_WEEK.has(dayGroup(c.savedAt))) },
    { key: 'old', emoji: '🔁', name: '다시 볼 만한 것', ids: features.resurface ? old.picked.map((c) => c.id) : [] },
    // 묶음에 없는 것: 서버에 있는 자료만 안다(정리 값이 있는 자료).
    { key: 'loose', emoji: '📭', name: '묶음에 없는 것', ids: facets ? of((c) => facets.byId.get(c.id)?.bundles.length === 0) : [] },
    { key: 'pending', emoji: '⏳', name: '정리 중', ids: of((c) => !!c.badge) },
  ].filter((folder) => folder.key === 'all' || folder.ids.length > 0);
  // 태그: 하나도 없는 태그는 보이지 않는다. ‘없음’ 무더기는 맨 뒤다(pilesBy·viewGroups의 순서).
  const cloud = (title: string, piles: Pile[], hash = true) =>
    piles.length > 0 && (
      <View style={styles.block}>
        <Text style={[type.label, styles.muted]} accessibilityRole="header">
          {title}
        </Text>
        <View style={styles.cloud}>
          {piles.map((pile) => (
            <Chip
              key={pile.name}
              compact
              variant={pile.last ? 'neutral' : 'page'}
              label={`${hash && !pile.last ? '#' : ''}${pile.name} ${pile.ids.length}`}
              onPress={() => open([pile.name], pile.ids, hash && !pile.last)}
              accessibilityLabel={`${hash ? '태그 ' : ''}${pile.name}, ${pile.ids.length}개`}
            />
          ))}
        </View>
      </View>
    );
  // 맡긴 달: 날짜 묶음(오늘·어제·이번 주·이번 달·그 전은 달마다)
  const months = pilesBy(cards, (c) => [dayGroup(c.savedAt)]);

  // 보관함 보드(features.libraryBoard): 첫 화면을 요약 → 스페이스 → 목록 줄의 보드로 그린다(libraryBoard.tsx). 누른 뒤의 서랍은 위와 같다.
  if (features.libraryBoard) {
    // 좁은 지역: 작은 지역(도시, 시·군·구)이 있으면 그것, 없으면 큰 지역 그대로
    const narrow = regionGroups.flatMap((group) => {
      const inside = (group.sections ?? []).filter((s) => s.name !== REST).map(pileOf);
      return inside.length ? inside : [pileOf(group)];
    });
    return (
      <LibraryBoard
        cards={cards}
        pins={pins}
        folders={folders}
        kinds={kinds}
        regions={regions}
        narrowRegions={narrow}
        onOpen={open}
        onSelect={() => onSelect()}
      />
    );
  }

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.header}>
        <Text style={[type.title, styles.primary, styles.flex]} accessibilityRole="header">
          보관함
        </Text>
        {cards.length > 0 && (
          <Pressable onPress={() => onSelect()} accessibilityRole="button" accessibilityLabel="메모 고르기" hitSlop={8}>
            <Text style={[type.label, styles.action]}>선택</Text>
          </Pressable>
        )}
      </View>
      <OfflineBanner />
      <BudgetBanner cards={cards} />
      <View style={styles.block}>
        <Text style={[type.label, styles.muted]} accessibilityRole="header">
          스마트 폴더 · 조건에 맞는 메모가 저절로 모여요
        </Text>
        <View style={styles.rows}>
          {folders.map((folder, i) => (
            <View key={folder.key}>
              {i > 0 && <View style={styles.divider} />}
              <Pressable
                style={styles.row}
                onPress={() => open([folder.name], folder.ids, false)}
                accessibilityRole="button"
                accessibilityLabel={`${folder.name}, ${folder.ids.length}개`}
              >
                <View style={styles.face}>
                  <Text style={type.body}>{folder.emoji}</Text>
                </View>
                <Text style={[type.bodyStrong, styles.primary, styles.flex]}>{folder.name}</Text>
                <Text style={[type.body, styles.muted]}>{folder.ids.length}</Text>
                <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
              </Pressable>
            </View>
          ))}
        </View>
      </View>
      {cards.length > 0 && (
        <>
          {cloud('태그 · 종류 (에이전트가 붙였어요)', kinds)}
          {cloud('태그 · 지역', regions)}
          {cloud('맡긴 때', months, false)}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s8 },
  block: { gap: space.s8 },
  cloud: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  face: {
    width: size.icon36,
    height: size.icon36,
    borderRadius: radius.thumb,
    backgroundColor: colors.statusNeutralBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
