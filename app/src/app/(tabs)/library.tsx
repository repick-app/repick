import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, RangeRow, toggled, useAddToBundle } from '../../bundles';
import { store } from '../../core/expo';
import { useDeleteMaterials } from '../../deletion';
import { Button } from '../../design';
import { useFixture, useScreenParams } from '../../fixture';
import {
  BudgetBanner,
  type Card,
  MaterialCard,
  OfflineBanner,
  QuickTerms,
  SearchBar,
  serverCard,
  useMaterials,
} from '../../materials';
import { NarrowButton } from '../../narrow';
import { colors, radius, screenTop, size, space, type } from '../../ui';
import { useHideSave } from './_layout';

export default function Library() {
  // pick: 묶음 상세 ‘＋ 자료 추가’에서 왔다(선택 모드로 열고 그 묶음을 미리 고른다).
  const { pick } = useScreenParams<{ pick?: string }>();
  const cards = useMaterials();
  const insets = useSafeAreaInsets();
  const fx = useFixture();
  // 보관함 선택 모드 고정 데이터: M5·M6은 librarySelect, C5는 selected
  const fixture = fx?.librarySelect;
  // null = 선택 모드가 아님(Figma C5·M5)
  const [selected, setSelected] = useState<Set<string> | null>(
    fixture ? new Set(fixture.selected) : fx?.selected ? new Set(fx.selected) : null,
  );
  // 선택 모드 안에서 찾기. 결과가 있으면 그 결과가 ‘현재 결과’다.
  const [query, setQuery] = useState(fixture?.query ?? '');
  const [hits, setHits] = useState<Card[] | 'unavailable' | null>(fixture?.hits ?? null);
  // 선택 모드 동안 찾기 결과로 나온 자료(보관함 목록 200개 밖일 수 있다)
  const found = useRef(new Set<string>(fixture?.hits?.map((c) => c.id)));
  // 늦게 온 이전 찾기 응답이 새 결과를 덮지 않게 마지막 요청만 반영한다.
  const searches = useRef(0);
  const end = () => {
    setSelected(null);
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
    if (pick) router.navigate({ pathname: '/bundle/[id]', params: { id: bundleId } });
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

  const visible = hits && hits !== 'unavailable' ? hits : cards;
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
      <FlatList
        data={selected && hits === 'unavailable' ? [] : visible}
        keyExtractor={(card) => card.id}
        keyboardShouldPersistTaps="handled"
        renderItem={({ item }) =>
          selected ? (
            <MaterialCard card={item} selected={selected.has(item.id)} onPress={() => toggle(item.id)} />
          ) : (
            <MaterialCard card={item} />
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
                text={`${hits ? '현재 검색 결과' : '보관함'} ${hits === 'unavailable' ? 0 : visible.length}개 중 ${shownChosen}개`}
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
              <View style={styles.header}>
                <Text style={[type.title, styles.title]} accessibilityRole="header">
                  보관함
                </Text>
                {cards.length > 0 && (
                  <Pressable onPress={() => setSelected(new Set())} accessibilityRole="button" hitSlop={8}>
                    <Text style={[type.label, styles.action]}>선택</Text>
                  </Pressable>
                )}
              </View>
              <OfflineBanner />
              <BudgetBanner cards={cards} />
              <View style={styles.searchRow}>
                <View style={styles.searchField}>
                  <SearchBar variant="library" />
                </View>
                <NarrowButton onPress={() => router.push({ pathname: '/search', params: { narrow: '1' } })} />
              </View>
              <QuickTerms title="내 보관함에서 자주 나온 말" variant="library" />
              {cards.length > 0 && (
                <View style={styles.recent}>
                  <Text style={[type.heading, styles.title]}>최근 저장</Text>
                  <Text style={[type.caption, styles.muted]}>자료 {cards.length}</Text>
                </View>
              )}
            </View>
          )
        }
        ListEmptyComponent={
          <Text style={[type.body, styles.empty]}>{selected && hits ? '찾은 자료가 없어요.' : '저장한 자료가 여기에 모여요.'}</Text>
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

const styles = StyleSheet.create({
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
  selectTitle: { flex: 1, color: colors.textPrimary },
  link: { color: colors.actionPrimary },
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
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 120 },
  barRow: { flexDirection: 'row', gap: space.s10 },
  bundle: { flex: 3 },
  delete: { flex: 1, backgroundColor: colors.statusDangerText },
});
