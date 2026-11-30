import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentReport } from '../../agentReport';
import { ActionBar, RangeRow, toggled, useAddToBundle } from '../../bundles';
import { CategoryGrid } from '../../categoryGrid';
import { store } from '../../core/expo';
import type { Group } from '../../core/groups';
import { useDeleteMaterials } from '../../deletion';
import { Button, Chip } from '../../design';
import { useFacets } from '../../facets';
import { features } from '../../features';
import { useFixture, useScreenParams } from '../../fixture';
import { GroupRows } from '../../groupRows';
import { BackToHome } from '../../homeShelves';
import { LIBRARY_VIEWS, type LibraryView, usesFacets, viewGroups } from '../../groupViews';
import {
  BudgetBanner,
  type Card,
  dayGroup,
  MaterialCard,
  TARGET_TYPE,
  OfflineBanner,
  QuickTerms,
  SearchBar,
  serverCard,
  useMaterials,
} from '../../materials';
import { NarrowButton } from '../../narrow';
import { usePurposeGroups } from '../../grouping';
import { Icon } from '../../icons';
import { LibraryBrief } from '../../libraryBrief';
import { LibrarySwitch } from '../../librarySwitch';
import type { Step } from '../../core/libraryTalk';
import { TalkLibrary } from '../../talkLibrary';
import { MemoTags, type TagView } from '../../memoTags';
import { colors, radius, screenTop, size, space, type } from '../../ui';
import { ViewPicker } from '../../viewPicker';
import { showBundle } from '../../libraryPanes';
import { useHideSave } from './_layout';

/**
 * 보관함 대화(features.talkLibrary): 보관함은 에이전트와 주고받으며 꺼내는 대화다(talkLibrary.tsx).
 * 자료를 고르는 동안(선택 모드·묶음에서 자료를 더하러 왔을 때)과 디자인 확인 화면·한 화면에서는 원래 보관함을 그린다.
 */
export default function Library() {
  const { pick } = useScreenParams<{ pick?: string }>();
  const fx = useFixture();
  // 대화에서 주고받은 것. 고르기 화면에 다녀와도 남게 여기서 든다.
  const [steps, setSteps] = useState<Step[]>([]);
  // 스마트 폴더·태그에서 열어 본 서랍(안쪽으로 좁혀 들어간 순서). 고르기 화면에 다녀와도 남게 여기서 든다.
  const [stack, setStack] = useState<TagView[]>([]);
  // 대화에서 연 고르기 화면(only: 그 자료만 놓고 고른다). null이면 대화다.
  const [select, setSelect] = useState<{ only?: string[] } | null>(null);
  if (features.talkLibrary && !fx && !features.oneScreen && !pick && !select) {
    return <TalkLibrary steps={steps} onSteps={setSteps} onSelect={(only) => setSelect({ only })} />;
  }
  // 스마트 폴더와 태그(features.memoTags): 보관함은 메모 앱의 정리 화면이다(memoTags.tsx). 고르는 동안은 원래 보관함(선택 모드)을 그린다.
  if (features.memoTags && !fx && !features.oneScreen && !pick && !select) {
    return <MemoTags stack={stack} onStack={setStack} onSelect={(only) => setSelect({ only })} />;
  }
  return <ClassicLibrary start={select} onEnd={() => setSelect(null)} />;
}

function ClassicLibrary({ start, onEnd }: { start?: { only?: string[] } | null; onEnd?: () => void }) {
  // pick: 묶음 상세 ‘＋ 자료 추가’에서 왔다(선택 모드로 열고 그 묶음을 미리 고른다).
  const { pick } = useScreenParams<{ pick?: string }>();
  const cards = useMaterials();
  const insets = useSafeAreaInsets();
  const fx = useFixture();
  // 보관함 선택 모드 고정 데이터: M5·M6은 librarySelect, C5는 selected
  const fixture = fx?.librarySelect;
  // null = 선택 모드가 아님(Figma C5·M5)
  const [selected, setSelected] = useState<Set<string> | null>(
    fixture ? new Set(fixture.selected) : fx?.selected ? new Set(fx.selected) : start ? new Set() : null,
  );
  // 선택 모드 안에서 찾기. 결과가 있으면 그 결과가 ‘현재 결과’다.
  const [query, setQuery] = useState(fixture?.query ?? '');
  const [hits, setHits] = useState<Card[] | 'unavailable' | null>(fixture?.hits ?? null);
  // 선택 모드 동안 찾기 결과로 나온 자료(보관함 목록 200개 밖일 수 있다)
  const found = useRef(new Set<string>(fixture?.hits?.map((c) => c.id)));
  // 늦게 온 이전 찾기 응답이 새 결과를 덮지 않게 마지막 요청만 반영한다.
  const searches = useRef(0);
  // 보관함 한마디(features.libraryBrief)의 ‘묶음에 없는 자료 골라 담기’: 선택 모드의 목록을 이 자료로 좁힌다.
  const [only, setOnly] = useState<Set<string> | null>(start?.only ? new Set(start.only) : null);
  const end = () => {
    // 보관함 대화에서 연 고르기 화면이면 대화로 돌아간다.
    onEnd?.();
    setSelected(null);
    setOnly(null);
    setQuery('');
    setHits(null);
    found.current.clear();
    searches.current++;
    // 묶음에서 왔어도 취소하거나 떠나면 다음에 보관함을 열 때 선택 모드로 열지 않는다.
    if (pick) router.setParams({ pick: undefined });
  };
  const deletion = useDeleteMaterials(end);
  const bundling = useAddToBundle((bundleId) => {
    end();
    // 묶음 상세에서 왔으면 그 묶음으로 돌아간다(이미 열려 있으면 새로 쌓지 않는다).
    // 묶음 쓰기(features.bundleChecklist): 담은 뒤에는 그 묶음으로 가서 이어서 쓴다.
    // 보관함의 묶음(features.libraryBundles): 보관함에서 골라 담았으면 보관함의 그 묶음을 보인다(묶음 상세로 떠나지 않는다).
    if (!pick && features.libraryBundles && features.libraryPanes) showBundle(bundleId);
    else if (pick || features.bundleChecklist) router.navigate({ pathname: '/bundle/[id]', params: { id: bundleId } });
  });
  const hideSave = useHideSave();
  const selecting = selected !== null;
  useEffect(() => {
    hideSave(selecting);
    return () => hideSave(false);
  }, [hideSave, selecting]);
  // 다른 탭으로 가면 선택 모드를 끝낸다(‘+ 저장’도 돌아온다). 묶음에서 자료를 더하러 왔으면 선택 모드로 연다.
  useFocusEffect(
    useCallback(() => {
      if (pick) setSelected((s) => s ?? new Set());
      return end;
    }, [pick]),
  );

  async function find() {
    const request = ++searches.current;
    const q = query.trim();
    if (!q) return setHits(null);
    const result = await store.search(q);
    if (request !== searches.current) return;
    const next = result === 'unavailable' ? 'unavailable' : result.hits.map(serverCard);
    if (next !== 'unavailable') next.forEach((c) => found.current.add(c.id));
    setHits(next);
  }

  const visible = hits && hits !== 'unavailable' ? hits : only ? cards.filter((c) => only.has(c.id)) : cards;
  // [로컬 시연 전용 — 커밋 금지] 종류 걸러 보기 + 날짜별 묶음 목록
  const [filter, setFilter] = useState('all');
  const count = (f: string) => cards.filter((c) => match(c, f)).length;
  const match = (c: Card, f: string) =>
    f === 'all' || (f === 'pending' ? !!c.badge : f === 'etc' ? !c.badge && !(c.targetType && c.targetType in TYPE_FILTERS) : c.targetType === f);
  // [로컬 시연 전용] 그룹 보기: 최근(날짜) | 목적(AI) | 지역 | 종류
  // 카테고리 보관함(features.categoryLibrary): 처음부터 종류 카테고리로 연다.
  // 한 화면(features.oneScreen): 카테고리는 홈에 있으므로 이 화면은 ‘전체 자료’(최근 저장순 목록과 선택)만 맡는다.
  const [view, setView] = useState<LibraryView>(features.categoryLibrary && !features.oneScreen ? 'kind' : 'recent');
  // 서버의 자료별 정리 값(지역 두 단계·큰 종류). 못 받으면 null이고 예전 낱말 규칙으로 묶는다.
  const facets = useFacets(usesFacets, cards.filter((c) => c.badge).length);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const purpose = usePurposeGroups(view === 'purpose', cards);
  let groups: Group<Card>[] = [];
  if (view === 'recent') {
    for (const c of cards.filter((c) => match(c, filter))) {
      const name = dayGroup(c.savedAt);
      if (groups.at(-1)?.name === name) groups.at(-1)!.cards.push(c);
      else groups.push({ name, cards: [c] });
    }
  } else if (view === 'purpose') {
    groups = purpose.groups;
  } else {
    groups = viewGroups(view, cards, facets);
  }
  const categories = features.categoryLibrary && !selected && cards.length > 0 && view !== 'recent' && view !== 'purpose';
  const filters = [
    { key: 'all', label: `전체 ${cards.length}` },
    ...Object.keys(TYPE_FILTERS).map((k) => ({ key: k, label: `${TARGET_TYPE[k]} ${count(k)}` })),
    { key: 'etc', label: `기타 ${count('etc')}` },
    { key: 'pending', label: `정리 중 ${count('pending')}` },
  ].filter((f) => f.key === 'all' || f.key === filter || !f.label.endsWith(' 0'));
  // 지워졌거나 목록에서 빠진 자료는 선택에서도 뺀다.
  const present = new Set(cards.map((c) => c.id));
  const chosen = selected ? [...selected].filter((id) => present.has(id) || found.current.has(id)) : [];
  const shownChosen = visible.filter((c) => selected?.has(c.id)).length;
  const hidden = chosen.length - shownChosen;
  const toggle = (id: string) => setSelected((s) => toggled(s, id));
  const selectAll = (on: boolean) =>
    setSelected((s) => {
      const next = new Set(s);
      visible.forEach((c) => (on ? next.add(c.id) : next.delete(c.id)));
      return next;
    });

  return (
    <SafeAreaView style={styles.screen} edges={[]}>
      <FlatList<Card | Group<Card>>
        // 카테고리 보관함: 그룹은 목록 대신 머리의 카테고리 타일로 보인다(날짜순·목적 보기는 목록 그대로).
        data={selected ? (hits === 'unavailable' ? [] : visible) : categories ? [] : groups}
        keyExtractor={(row) => ('id' in row ? row.id : `g:${row.name}`)}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) =>
          'id' in item ? (
            <MaterialCard card={item} selected={selected?.has(item.id)} onPress={selected ? () => toggle(item.id) : undefined} />
          ) : (
            <View style={styles.group}>
              <Pressable
                style={styles.groupHead}
                onPress={() => view !== 'recent' && setClosed((s) => toggled(s, item.name) ?? new Set())}
                accessibilityRole="button"
                accessibilityState={{ expanded: !closed.has(item.name) }}
              >
                <Text style={[view === 'recent' ? type.label : type.bodyStrong, view === 'recent' ? styles.muted : styles.title]}>
                  {item.name} · {item.cards.length}
                </Text>
                {view !== 'recent' && (
                  <View style={closed.has(item.name) ? undefined : styles.up}>
                    <Icon name="down" color={colors.textSecondary} size={size.icon18} />
                  </View>
                )}
              </Pressable>
              {'note' in item && typeof item.note === 'string' && item.note ? <Text style={[type.caption, styles.secondary]}>{item.note}</Text> : null}
              {!closed.has(item.name) && <View style={styles.groupCard}>
                <GroupRows group={item} facets={facets} fold={view !== 'recent'} />
              </View>}
            </View>
          )
        }
        ListHeaderComponent={
          selected ? (
            <View style={styles.selectHead}>
              {/* C5 124:1250 선택 헤더 */}
              <View style={styles.selectHeader}>
                <Text style={[type.heading, styles.text]} accessibilityLabel={`${chosen.length}개 선택`}>
                  {chosen.length}개 선택됨
                </Text>
                <Button kind="text" label="취소" onPress={end} />
              </View>
              <TextInput
                style={[type.body, styles.search]}
                value={query}
                onChangeText={(text) => {
                  setQuery(text);
                  if (!text.trim()) {
                    searches.current++;
                    setHits(null);
                  }
                }}
                onSubmitEditing={() => void find()}
                returnKeyType="search"
                placeholder="기억나는 단어로 좁히기"
                accessibilityLabel="선택할 자료 찾기"
              />
              {hits === 'unavailable' && <Text style={[type.caption, styles.muted]}>연결되면 찾을 수 있어요.</Text>}
              <RangeRow
                text={`${hits ? '현재 검색 결과' : only ? (start ? '꺼내 놓은 자료' : '묶음에 없는 자료') : '보관함'} ${hits === 'unavailable' ? 0 : visible.length}개 중 ${shownChosen}개`}
                onAll={() => selectAll(true)}
                onNone={() => selectAll(false)}
              />
              {hidden > 0 && (
                <View style={styles.hidden}>
                  <Text style={[type.caption, styles.secondary]}>
                    {hits ? '이 검색 결과' : '지금 목록'} 밖에서 선택한 자료 {hidden}개가 더 있어요. 전체 해제는 지금 보이는
                    결과에만 적용돼요.
                  </Text>
                </View>
              )}
            </View>
          ) : (
            // D1 130:1218 보관함 홈
            <View style={styles.head}>
              {features.oneScreen && <BackToHome />}
              <View style={styles.header}>
                <Text style={[type.title, styles.title]} accessibilityRole="header">
                  {features.oneScreen ? `전체 자료 ${cards.length}` : '보관함'}
                </Text>
                {cards.length > 0 && (
                  <Pressable onPress={() => setSelected(new Set())} accessibilityRole="button" hitSlop={8}>
                    <Text style={[type.label, styles.action]}>선택</Text>
                  </Pressable>
                )}
              </View>
              <LibrarySwitch current="library" />
              <OfflineBanner />
              <BudgetBanner cards={cards} />
              {!features.separate && <AgentReport cards={cards} />}
              {features.libraryBrief && !fx && !features.oneScreen && (
                <LibraryBrief
                  cards={cards}
                  groups={groups}
                  view={view}
                  facets={facets}
                  onPick={(ids) => {
                    setOnly(new Set(ids));
                    setSelected(new Set());
                  }}
                />
              )}
              {/* 겹치는 기능 줄이기(features.lean): 검색은 홈에 있다(둘 다 같은 다시 찾기 화면을 연다). */}
              {!features.lean && (
              <View style={styles.searchRow}>
                <View style={styles.searchField}>
                  <SearchBar variant="library" />
                </View>
                {/* 단순한 화면(features.simpleUi): 좁혀 찾기와 자주 나온 말은 검색 칸을 누르면 나오는 다시 찾기 화면에 있다. */}
                {!features.simpleUi && (
                  <NarrowButton onPress={() => router.push({ pathname: '/search', params: { narrow: '1' } })} />
                )}
              </View>
              )}
              {!features.simpleUi && <QuickTerms title="내 보관함에서 자주 나온 말" variant="library" />}
              {cards.length > 0 && (
                <>
                  {/* 단순한 화면: 보기 탭 다섯 개와 거르기 칩을 ‘보기’ 버튼 하나(아래 시트)로 모은다. */}
                  {features.simpleUi && !features.oneScreen && (
                    <ViewPicker
                      // 보관함 한마디가 자료 수를 말하므로 이 줄은 카테고리 수를 적는다.
                      title={features.libraryBrief && !fx && categories ? `카테고리 ${groups.length}` : undefined}
                      count={cards.length}
                      views={LIBRARY_VIEWS}
                      view={view}
                      onView={(k) => setView(k as LibraryView)}
                      // 겹치는 기능 줄이기: 장소·상품으로 거르기는 ‘종류별’ 보기와 겹쳐 뺀다.
                      filters={features.lean ? [] : filters}
                      filter={filter}
                      onFilter={setFilter}
                    />
                  )}
                  {!features.simpleUi && (
                    <>
                  <View style={styles.recent}>
                    <Text style={[type.heading, styles.title]}>최근 저장</Text>
                    <Text style={[type.caption, styles.muted]}>자료 {cards.length}</Text>
                  </View>
                  <View style={styles.views}>
                    {LIBRARY_VIEWS.map(({ key: k, label }) => (
                      <Pressable
                        key={k}
                        style={[styles.viewTab, view === k && styles.viewTabOn]}
                        onPress={() => setView(k)}
                        accessibilityRole="tab"
                        accessibilityState={{ selected: view === k }}
                      >
                        <Text style={[view === k ? type.bodyStrong : type.body, view === k ? styles.text : styles.secondary]}>
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                    </>
                  )}
                  {view === 'purpose' && (
                    <Text style={[type.caption, styles.muted]}>
                      {purpose.state === 'loading'
                        ? 'AI가 저장한 목적별로 묶는 중이에요…'
                        : purpose.state === 'unavailable'
                          ? '연결되면 목적별로 묶어 볼 수 있어요.'
                          : 'AI 추정 · 한 자료가 여러 그룹에 들어갈 수 있어요'}
                    </Text>
                  )}
                  {!features.simpleUi && view === 'recent' && <View style={styles.filters}>
                    {filters.map((f) => (
                      <Chip
                        key={f.key}
                        compact
                        variant={filter === f.key ? 'selected' : 'card'}
                        label={f.label}
                        onPress={() => setFilter(f.key)}
                        accessibilityState={{ selected: filter === f.key }}
                      />
                    ))}
                  </View>}
                  {categories && <CategoryGrid view={view} groups={groups} />}
                </>
              )}
            </View>
          )
        }
        ListEmptyComponent={
          categories ? undefined : (
            <Text style={[type.body, styles.empty]}>{selected && hits ? '찾은 자료가 없어요.' : features.agentWords ? '맡긴 자료가 여기에 모여요.' : '저장한 자료가 여기에 모여요.'}</Text>
          )
        }
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
      />
      {selected && (
        // 하단 행동 띠(M5 53:680). 시안에는 ‘삭제’가 없지만 삭제(G11)를 위해 둔다.
        <ActionBar>
          <View style={styles.barRow}>
            <Button
              label={`묶음에 담기 · ${chosen.length}개`}
              style={styles.bundle}
              disabled={!chosen.length}
              onPress={() => void bundling.start(chosen, pick)}
              accessibilityState={{ disabled: !chosen.length }}
            />
            <Button
              label="삭제"
              style={styles.delete}
              disabled={!chosen.length}
              onPress={() => void deletion.start(chosen)}
              accessibilityState={{ disabled: !chosen.length }}
            />
          </View>
        </ActionBar>
      )}
      {deletion.element}
      {bundling.element}
    </SafeAreaView>
  );
}


const TYPE_FILTERS = { place: true, product: true, content: true };

const styles = StyleSheet.create({
  group: { gap: space.s6 },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  up: { transform: [{ rotate: '180deg' }] },
  views: {
    flexDirection: 'row',
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.control,
    padding: space.s4,
    gap: space.s4,
  },
  viewTab: { flex: 1, alignItems: 'center', paddingVertical: space.s8, borderRadius: radius.thumb },
  viewTabOn: { backgroundColor: colors.bgPage },
  groupCard: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  filters: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 160, gap: space.s14 },
  head: { gap: space.s14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  searchField: { flex: 1 },
  recent: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  // 선택 모드(C5·M5): 위 여백은 content의 screenTop이 준다. 요소 사이 14, 마지막 요소와 첫 카드 사이 14(목록 gap 10 + 4)
  selectHead: { gap: space.s14, marginBottom: space.s4 },
  selectHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.s8 },
  secondary: { color: colors.textSecondary },
  action: { color: colors.actionPrimary },
  search: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    color: colors.textPrimary,
  },
  hidden: {
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 120 },
  barRow: { flexDirection: 'row', gap: space.s10 },
  bundle: { flex: 3 },
  delete: { flex: 1, backgroundColor: colors.statusDangerText },
});
