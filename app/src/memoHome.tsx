import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentMark } from './agentMark';
import { useJustOrganized } from './agentReport';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { filterCounts, filterMemos, MEMO_FILTERS, type MemoFilter } from './core/memoWall';
import { Chip, Logo } from './design';
import { useFacets } from './facets';
import { Icon } from './icons';
import { BudgetBanner, type Card, OfflineBanner, SearchBar, useMaterials, useReview } from './materials';
import { usePins } from './memoPins';
import { NoteWall, useNoteActions } from './memoWall';
import { QuickNote } from './quickNote';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 메모 탭의 벽에 놓는 수. 그보다 오래된 것은 보관함에서 본다. */
const SHOWN = 40;

const memoOf = (card: Card) => ({ id: card.id, kind: card.kind, pending: !!card.badge });

/**
 * 기능 ‘메모 벽’(features.memoHome): 홈을 메모 앱의 첫 화면으로 바꾼다(구글 Keep·애플 메모의 구조를 따랐다).
 * - 맨 위에 찾기 칸과 바로 적는 칸(적으면 그 자리에서 맡긴다).
 * - 그 아래가 메모 벽이다: 맡긴 것이 내용이 보이는 카드로 두 줄에 쌓인다. 고정한 메모는 맨 위에 모인다.
 * - 벽 위의 칩으로 거른다(전체·고정·메모·링크·사진·정리 중). 머리의 ‘목록’·‘카드’로 한 줄 보기와 카드 보기를 바꾼다.
 * - 카드를 길게 누르면 고정하기·묶음에 담기·지우기를 고른다.
 * - 에이전트가 물어볼 것(확인할 내용)은 벽 위 한 줄로 알린다. 에이전트가 일하는 방식·내 정리 기준은 머리의 에이전트 표시로 연다.
 * 고정은 이 기기에만 저장된다(memoPins.ts). 보기 방식은 앱을 쓰는 동안만 기억한다.
 */
export function MemoHome() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const review = useReview();
  // 방금 정리가 끝난 자료가 있으면 자동 담기를 돌린다(useJustOrganized가 한다).
  useJustOrganized(cards);
  const pins = usePins();
  const actions = useNoteActions(pins);
  const [filter, setFilter] = useState<MemoFilter>('all');
  const [list, setList] = useState(false);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );

  const counts = filterCounts(cards.map(memoOf), pins.pins);
  // 0개가 된 칩을 보고 있었으면 전체로 돌아간다.
  const current = counts[filter] ? filter : 'all';
  const wanted = new Set(filterMemos(cards.map(memoOf), current, pins.pins).map((m) => m.id));
  const filtered = cards.filter((c) => wanted.has(c.id));
  const asked = suggestionRows(review, null);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
      // 적는 칸: 자판이 떠 있어도 ‘맡기기’가 한 번에 눌리게 한다.
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Logo variant="home" />
        <View style={styles.flex} />
        {cards.length > 0 && (
          <Pressable
            onPress={() => setList(!list)}
            accessibilityRole="button"
            accessibilityLabel={list ? '카드로 보기' : '목록으로 보기'}
            hitSlop={8}
          >
            <Text style={[type.label, styles.action]}>{list ? '카드' : '목록'}</Text>
          </Pressable>
        )}
        <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" accessibilityLabel="에이전트가 일하는 방식과 내 정리 기준" hitSlop={8}>
          <AgentMark icon="spark" color={colors.actionPrimary} />
        </Pressable>
        <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="설정" hitSlop={8}>
          <Icon name="account" color={colors.textPrimary} size={size.icon} />
        </Pressable>
      </View>
      <OfflineBanner />
      <BudgetBanner cards={cards} />
      <SearchBar />
      <QuickNote cards={cards} />
      {asked.map((row) => (
        <Pressable key={row.key} style={styles.asked} onPress={row.onPress} accessibilityRole="button" accessibilityLabel={`${row.title}, ${row.detail}`}>
          <Text style={[type.label, styles.warn, styles.flex]} numberOfLines={1}>
            {row.title} · 에이전트가 여쭤볼 게 있어요
          </Text>
          <Icon name="chev-alt" color={colors.statusWarnText} size={size.icon14} />
        </Pressable>
      ))}
      <AutoFileReport />
      {cards.length > 0 ? (
        <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
            {MEMO_FILTERS.filter(({ key }) => key === 'all' || counts[key] > 0).map(({ key, label }) => (
              <Chip
                key={key}
                compact
                variant={current === key ? 'selected' : 'page'}
                label={`${label} ${counts[key]}`}
                onPress={() => setFilter(key)}
                accessibilityLabel={`${label} ${counts[key]}개`}
                accessibilityState={{ selected: current === key }}
              />
            ))}
          </ScrollView>
          <NoteWall cards={filtered.slice(0, SHOWN)} facets={facets} pins={pins} list={list} onHold={actions.open} />
          {filtered.length > SHOWN && (
            <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" hitSlop={8}>
              <Text style={[type.label, styles.action, styles.center]}>그 전 메모 {filtered.length - SHOWN}개는 보관함에서 보기</Text>
            </Pressable>
          )}
        </>
      ) : (
        <Text style={[type.body, styles.muted, styles.empty]}>{'아직 메모가 없어요.\n위 칸에 적으면 여기에 카드로 쌓여요.'}</Text>
      )}
      {actions.element}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  warn: { color: colors.statusWarnText },
  center: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  asked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusWarnBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  chips: { gap: space.s6 },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
