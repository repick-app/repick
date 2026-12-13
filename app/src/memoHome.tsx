import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentDesk } from './agentDesk';
import { AgentMark } from './agentMark';
import { useJustOrganized } from './agentReport';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { askItems } from './askFind';
import { AutoFileReport, useFileReports } from './autoFile';
import { findAsk, parseAsk } from './core/ask';
import { filterCounts, filterMemos, MEMO_FILTERS, type MemoFilter, type MemoSort, sortByName } from './core/memoWall';
import { revisitDeck } from './core/revisit';
import { findInText } from './core/textFind';
import { FileSay } from './deskReport';
import { BottomSheet, Button, Chip, Logo } from './design';
import { useFacets } from './facets';
import { features } from './features';
import { Icon, type IconName } from './icons';
import { BudgetBanner, type Card, OfflineBanner, SearchBar, useMaterials, useReview } from './materials';
import { usePins } from './memoPins';
import { NoteWall, titleOf, useNoteActions } from './memoWall';
import { NearbyNow } from './nearbyNow';
import { pickPhotos } from './photos';
import { QuickNote } from './quickNote';
import { Recommend, useRecommend } from './recommend';
import { DueSoon } from './timely';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 메모 탭의 벽에 놓는 수. 그보다 오래된 것은 보관함에서 본다. */
const SHOWN = 40;
/** 찾기 칸에 이만큼 적으면 벽을 거른다(한 글자는 너무 많이 맞는다. 말하듯 바로 찾기와 같다) */
const SEARCH_MIN = 2;

// 메모에 사진도 함께(features.memoPhotos): 메모 탭이 글·링크·사진을 모두 담으므로 글만 거르는 칩은 ‘글’이라 부른다.
const chipLabel = (key: MemoFilter, label: string) => (features.memoPhotos && key === 'text' ? '글' : label);

const memoOf = (card: Card) => ({ id: card.id, kind: card.kind, pending: !!card.badge });

/**
 * 기능 ‘메모 벽’(features.memoHome): 홈을 메모 앱의 첫 화면으로 바꾼다(구글 Keep·애플 메모·mymind의 구조를 따랐다).
 * - 맨 위가 찾기 칸이다. 적는 대로 벽의 카드가 걸러진다(features.memoSearch).
 * - 그 아래가 메모 벽이다: 맡긴 것이 내용이 보이는 카드로 두 줄에 쌓인다. 고정한 메모는 맨 위에 모이고,
 *   나머지는 맡긴 때로 나뉜다(features.memoDates).
 * - 벽 위의 칩으로 거른다(전체·고정·메모·링크·사진·정리 중). 머리의 ‘보기’에서 카드/목록과 정렬을 고른다.
 * - 카드를 길게 누르면 고정하기·묶음에 담기·지우기를 고른다.
 * - 오른쪽 아래 ‘＋ 새 메모’가 전체 화면 메모 쓰기를 열고, 옆의 작은 버튼이 사진·캡처와 촬영으로 간다(features.memoCompose).
 * - 에이전트가 물어볼 것(확인할 내용)은 벽 위 한 줄로 알린다. 에이전트가 일하는 방식·내 정리 기준은 머리의 에이전트 표시로 연다.
 * 고정은 이 기기에만 저장된다(memoPins.ts). 보기 방식과 정렬은 앱을 쓰는 동안만 기억한다.
 */
export function MemoHome() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const review = useReview();
  // 방금 정리가 끝난 자료가 있으면 자동 담기를 돌린다(useJustOrganized가 한다).
  useJustOrganized(cards);
  const pins = usePins();
  const actions = useNoteActions(pins, facets);
  const [filter, setFilter] = useState<MemoFilter>('all');
  const [list, setList] = useState(false);
  const [sort, setSort] = useState<MemoSort>('date');
  const [viewOpen, setViewOpen] = useState(false);
  const [query, setQuery] = useState('');
  // 보관함 선반(features.libraryShelf): 벽에 놓는 수. ‘더 보기’를 누를 때마다 늘린다(보관함은 카테고리만 보이므로 전체는 여기서 본다).
  const [shown, setShown] = useState(SHOWN);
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
  const ordered = sort === 'name' ? sortByName(filtered, titleOf) : filtered;
  const asked = suggestionRows(review, null);
  // 바로 고르기(features.deskChoice): 에이전트의 추천을 메모 탭에서도 승인·거절한다(보관함과 같은 카드).
  const rec = features.deskChoice && features.agentApprove ? useRecommend() : null;
  const recommend = rec?.any ? <Recommend recs={rec.recs} mark onApproved={() => {}} /> : undefined;
  // 에이전트 자리(features.agentDesk): 메모가 있으면 찾기 칸 아래에 늘 있다.
  const desk = features.agentDesk && cards.length > 0;
  // 에이전트 자리의 배치(features.oneDesk): 에이전트가 알아서 담은 일은 따로 뜬 띠가 아니라 자리의 첫 줄로 말한다.
  const filed = features.oneDesk ? useFileReports() : [];
  // 오래된 메모 다시 보기(features.libraryRevisit): 보관함 선반이 켜져 있으면 들어가는 곳이 벽 끝이다.
  const old =
    features.libraryShelf && features.libraryRevisit
      ? revisitDeck(cards, (id) => pins.isPinned(id) || !!cards.find((c) => c.id === id)?.badge, new Date()).length
      : 0;

  // 벽에서 바로 찾기: 적는 대로 기기에 있는 정리 값에서 찾아 그 카드만 놓는다.
  const asking = query.trim();
  const searching = features.memoSearch && asking.length >= SEARCH_MIN;
  const parsed = searching ? parseAsk(asking, new Date(), facets?.kindGroups ?? []) : null;
  const byId = new Map(cards.map((c) => [c.id, c]));
  const valueHits = parsed
    ? findAsk(askItems(cards, facets), parsed, asking)
        .map((hit) => byId.get(hit.id))
        .filter((c): c is Card => !!c)
    : [];
  // 메모 속 글도 바로 찾기(features.textFind): 정리한 값에서 못 찾았을 때만 기기에 있는 메모 글에서 찾는다.
  const inText = searching && features.textFind && !valueHits.length ? findInText(cards, asking) : [];
  const found = valueHits.length ? valueHits : inText;
  const fullSearch = () => router.push({ pathname: '/search', params: { q: asking } });

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }, features.memoCompose && styles.underButtons]}
        // 자판이 떠 있어도 카드와 버튼이 한 번에 눌리게 한다.
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Logo variant="home" />
          <View style={styles.flex} />
          {cards.length > 0 &&
            (features.memoDates ? (
              <Pressable onPress={() => setViewOpen(true)} accessibilityRole="button" accessibilityLabel="보기 방식과 정렬 고르기" hitSlop={8}>
                <Text style={[type.label, styles.action]}>보기</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setList(!list)} accessibilityRole="button" accessibilityLabel={list ? '카드로 보기' : '목록으로 보기'} hitSlop={8}>
                <Text style={[type.label, styles.action]}>{list ? '카드' : '목록'}</Text>
              </Pressable>
            ))}
          {/* 에이전트 자리가 보이는 동안에는 에이전트 표시가 그 자리에 있다(같은 표시를 두 번 두지 않는다). */}
          {!desk && (
            <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" accessibilityLabel="에이전트가 일하는 방식과 내 정리 기준" hitSlop={8}>
              <AgentMark icon="spark" color={colors.actionPrimary} />
            </Pressable>
          )}
          <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="설정" hitSlop={8}>
            <Icon name="account" color={colors.textPrimary} size={size.icon} />
          </Pressable>
        </View>
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        {features.memoSearch ? (
          <View style={styles.search}>
            <Icon name="search" color={colors.textMuted} size={size.iconSmall} />
            <View style={styles.searchField}>
              {/* 안내 글은 따로 겹쳐 놓는다(안드로이드의 입력 칸은 줄 높이가 큰 안내 글을 위로 밀어 자른다). */}
              {!query && (
                <Text style={[type.body, styles.muted, styles.placeholder]} numberOfLines={1} importantForAccessibility="no" accessible={false}>
                  메모 찾기 (예: 지난주 후쿠오카)
                </Text>
              )}
              <TextInput
                style={[type.body, styles.searchInput]}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={() => asking && fullSearch()}
                returnKeyType="search"
                autoCapitalize="none"
                accessibilityLabel="메모 찾기"
                accessibilityHint="적는 대로 아래 메모가 걸러져요. 예: 지난주 후쿠오카"
              />
            </View>
            {query ? (
              <Pressable onPress={() => setQuery('')} accessibilityRole="button" accessibilityLabel="찾는 말 지우기" hitSlop={8}>
                <Icon name="x" color={colors.textMuted} size={size.iconSmall} />
              </Pressable>
            ) : null}
          </View>
        ) : (
          <SearchBar />
        )}
        {searching ? (
          <>
            <View style={styles.result}>
              <Text style={[type.label, found.length ? styles.info : styles.secondary]} accessibilityLiveRegion="polite">
                {valueHits.length
                  ? `메모 ${found.length}개를 찾았어요`
                  : inText.length
                    ? `메모 글에서 ${inText.length}개를 찾았어요`
                    : features.textFind
                      ? '바로 찾지는 못했어요'
                      : '정리한 값에서는 찾지 못했어요'}
                {parsed && parsed.understood.length > 0 ? ` · ${parsed.understood.join(' · ')}` : ''}
              </Text>
              <Pressable onPress={fullSearch} accessibilityRole="button" hitSlop={8}>
                <Text style={[type.label, styles.action]}>원문·메모 속 글까지 찾기 ›</Text>
              </Pressable>
            </View>
            <NoteWall cards={found} facets={facets} pins={pins} list={list} flat onHold={actions.open} />
          </>
        ) : (
          <>
            {!features.memoCompose && <QuickNote cards={cards} />}
            {desk ? (
              // 에이전트 자리: 에이전트가 한 일·꺼내 줄 것·물어볼 것을 한 자리에 모은다(agentDesk.tsx).
              <AgentDesk
                cards={cards}
                facets={facets}
                asked={asked}
                lead={filed[0] ? <FileSay report={filed[0]} /> : undefined}
                recommend={recommend}
                approved={rec?.done}
              />
            ) : (
              <>
                {/* 제때 꺼내 주기: 날짜가 다가오는 메모를 에이전트가 먼저 꺼낸다(timely.tsx). */}
                {features.dueSoon && <DueSoon cards={cards} />}
                {/* 근처에서 꺼내기: 맡겨 둔 곳 근처에 오면 꺼낸다(nearbyNow.tsx). */}
                {features.nearbyNow && <NearbyNow cards={cards} facets={facets} />}
                {asked.map((row) => (
                  <Pressable key={row.key} style={styles.asked} onPress={row.onPress} accessibilityRole="button" accessibilityLabel={`${row.title}, ${row.detail}`}>
                    <Text style={[type.label, styles.warn, styles.flex]} numberOfLines={1}>
                      {row.title} · 에이전트가 여쭤볼 게 있어요
                    </Text>
                    <Icon name="chev-alt" color={colors.statusWarnText} size={size.icon14} />
                  </Pressable>
                ))}
              </>
            )}
            {!(features.oneDesk && desk) && <AutoFileReport />}
            {cards.length > 0 ? (
              <>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips} keyboardShouldPersistTaps="handled">
                  {MEMO_FILTERS.filter(({ key }) => key === 'all' || counts[key] > 0).map(({ key, label }) => (
                    <Chip
                      key={key}
                      compact
                      variant={current === key ? 'selected' : 'page'}
                      label={`${chipLabel(key, label)} ${counts[key]}`}
                      onPress={() => setFilter(key)}
                      accessibilityLabel={`${chipLabel(key, label)} ${counts[key]}개`}
                      accessibilityState={{ selected: current === key }}
                    />
                  ))}
                </ScrollView>
                <NoteWall
                  cards={ordered.slice(0, features.libraryShelf ? shown : SHOWN)}
                  facets={facets}
                  pins={pins}
                  list={list}
                  // 날짜 구획은 맡긴 날짜순일 때만 단다(이름순이면 날짜가 섞인다).
                  dated={features.memoDates && sort === 'date'}
                  onHold={actions.open}
                />
                {features.libraryShelf
                  ? ordered.length > shown && (
                      <Pressable onPress={() => setShown(shown + SHOWN)} accessibilityRole="button" hitSlop={8}>
                        <Text style={[type.label, styles.action, styles.center]}>메모 {Math.min(SHOWN, ordered.length - shown)}개 더 보기</Text>
                      </Pressable>
                    )
                  : ordered.length > SHOWN && (
                      <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" hitSlop={8}>
                        <Text style={[type.label, styles.action, styles.center]}>그 밖의 메모 {ordered.length - SHOWN}개는 보관함에서 보기</Text>
                      </Pressable>
                    )}
                {old > 0 && current === 'all' && (
                  <Pressable style={styles.old} onPress={() => router.push('/revisit')} accessibilityRole="button" hitSlop={8}>
                    <Text style={[type.label, styles.action]}>오래된 메모 {old}개 하나씩 다시 보기</Text>
                    <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
                  </Pressable>
                )}
              </>
            ) : (
              <Text style={[type.body, styles.muted, styles.empty]}>
                {features.memoCompose ? '아직 메모가 없어요.\n아래 ‘＋ 새 메모’로 적으면 여기에 카드로 쌓여요.' : '아직 메모가 없어요.\n위 칸에 적으면 여기에 카드로 쌓여요.'}
              </Text>
            )}
          </>
        )}
      </ScrollView>
      {features.memoCompose && (
        // 새 메모 버튼: 사진·캡처, 촬영, 전체 화면 메모 쓰기
        <View style={styles.buttons}>
          <Round
            icon="image"
            label="사진·캡처 맡기기"
            onPress={async () => {
              if (await pickPhotos()) router.push('/save-photos');
            }}
          />
          <Round icon="camera" label="촬영해서 맡기기" onPress={() => router.push('/camera')} />
          <Button label="＋ 새 메모" pill onPress={() => router.push('/note')} accessibilityLabel="새 메모 쓰기" />
        </View>
      )}
      <BottomSheet visible={viewOpen} onClose={() => setViewOpen(false)} title="보기" dense>
        <Text style={[type.label, styles.muted]}>모양</Text>
        <View style={styles.options}>
          <Chip compact variant={list ? 'page' : 'selected'} label="카드" onPress={() => setList(false)} accessibilityState={{ selected: !list }} />
          <Chip compact variant={list ? 'selected' : 'page'} label="목록" onPress={() => setList(true)} accessibilityState={{ selected: list }} />
        </View>
        <Text style={[type.label, styles.muted]}>정렬</Text>
        <View style={styles.options}>
          <Chip
            compact
            variant={sort === 'date' ? 'selected' : 'page'}
            label="맡긴 날짜순"
            onPress={() => setSort('date')}
            accessibilityState={{ selected: sort === 'date' }}
          />
          <Chip
            compact
            variant={sort === 'name' ? 'selected' : 'page'}
            label="이름순"
            onPress={() => setSort('name')}
            accessibilityState={{ selected: sort === 'name' }}
          />
        </View>
      </BottomSheet>
      {actions.element}
    </View>
  );
}

/** 새 메모 버튼 옆의 작은 둥근 버튼 */
function Round({ icon, label, onPress }: { icon: IconName; label: string; onPress: () => void | Promise<void> }) {
  return (
    <Pressable style={styles.round} onPress={() => void onPress()} accessibilityRole="button" accessibilityLabel={label}>
      <Icon name={icon} color={colors.actionPrimary} size={size.icon22} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  warn: { color: colors.statusWarnText },
  center: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s12 },
  // 떠 있는 버튼이 마지막 카드를 가리지 않게 그 높이만큼 더 내려 볼 수 있게 한다.
  underButtons: { paddingBottom: size.button + space.s32 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    height: size.search,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    paddingHorizontal: space.s16,
  },
  searchField: { flex: 1, height: size.search, justifyContent: 'center' },
  placeholder: { position: 'absolute', left: 0, right: 0 },
  searchInput: { height: size.search, paddingVertical: 0, paddingHorizontal: 0, color: colors.textPrimary },
  result: { gap: space.s4 },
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
  old: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: space.s4, paddingTop: space.s8 },
  empty: { textAlign: 'center', paddingTop: space.s32 },
  buttons: { position: 'absolute', right: space.s16, bottom: space.s16, flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  round: {
    width: size.button,
    height: size.button,
    borderRadius: radius.pill,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  options: { flexDirection: 'row', gap: space.s8, paddingBottom: space.s8 },
});
