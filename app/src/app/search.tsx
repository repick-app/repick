import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import type { ConditionCandidates, NarrowHit, SearchField, SearchHit, ServerMaterial } from '../core/store';
import type { components } from '../api/schema';
import { MaterialCard, QuickTerms, serverCard, useOnline } from '../materials';
import { AXIS, type Filters, NO_FILTERS, NarrowButton, NarrowPanel, SelectedFilters, hasFilters, toQuery } from '../narrow';
import { colors } from '../ui';

const FIELD: Record<SearchField, string> = {
  target_name: '이름',
  identity_unit: '구분 단위',
  descriptive_title: '설명형 제목',
  summary: '요약',
  keyword: '키워드',
  memo: '메모',
  text: '텍스트',
  source_title: '출처 제목',
  source_author: '작성자·채널',
  source_domain: '출처 주소',
  attribute: '속성',
  classification: '분류',
  link_body: '링크 본문',
};

type TermMatch = components['schemas']['TermMatch'];

/** 카드 아래 ‘단어 일치’ 근거: 항목 · 필드(속성 이름) · 맞은 값 */
function termEvidence(match: TermMatch) {
  const field =
    match.field === 'attribute' && match.key
      ? match.key
      : match.field === 'classification' && match.key
        ? `분류(${AXIS[match.key] ?? match.key})`
        : FIELD[match.field];
  return ['단어 일치', match.item, `${field}: ${match.value}`].filter(Boolean).join(' · ');
}

/** 카드 아래 근거 띠: 조건 일치(항목 · 맞는 값)와 단어 일치 */
function evidence(hit: Hit) {
  const lines = [];
  if (hit.conditionMatch) {
    lines.push(['조건 일치', hit.conditionMatch.item, hit.conditionMatch.values.join(', ')].filter(Boolean).join(' · '));
  }
  if (hit.match) lines.push(termEvidence(hit.match));
  return lines.join('\n') || undefined;
}

type Hit = ServerMaterial & Partial<Pick<NarrowHit, 'conditionMatch'>> & Partial<Pick<SearchHit, 'match'>>;
type Results = { hits: Hit[]; excluded: ServerMaterial[]; scope?: SearchField[] } | 'unavailable';

/** 다시 찾기: 기억나는 단어(일반 검색어)와 좁혀 찾기 조건으로 자료를 찾는다. */
export default function Search() {
  const params = useLocalSearchParams<{ q?: string; narrow?: string }>();
  const online = useOnline();
  const [input, setInput] = useState(params.q ?? '');
  const [query, setQuery] = useState(params.q ?? '');
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [panelOpen, setPanelOpen] = useState(params.narrow === '1');
  const [showExcluded, setShowExcluded] = useState(false);
  const [result, setResult] = useState<Results | null>(null);
  // 내용 조건 후보는 패널을 처음 열 때 한 번 받는다(undefined: 받는 중, null: 실패).
  const [candidates, setCandidates] = useState<ConditionCandidates | null | undefined>(undefined);
  useEffect(() => {
    if (panelOpen && online && candidates === undefined) void store.conditions().then(setCandidates);
  }, [panelOpen, online, candidates]);
  const togglePanel = () => {
    // 받지 못했으면 다음에 열 때 다시 받는다.
    if (panelOpen && candidates === null) setCandidates(undefined);
    setPanelOpen((o) => !o);
  };
  // 같은 검색어를 다시 보내도(다시 시도) 다시 찾도록 보낸 횟수를 함께 본다.
  const [attempt, setAttempt] = useState(0);
  const narrowing = hasFilters(filters);
  const active = narrowing || query.trim() !== '';

  useEffect(() => {
    if (!active) return setResult(null);
    let alive = true;
    setResult(null);
    setShowExcluded(false);
    const run = async (): Promise<Results> => {
      if (narrowing) {
        const r = await store.narrow(toQuery(query, filters));
        return r === 'unavailable' ? r : { hits: r.hits, excluded: r.excluded };
      }
      const r = await store.search(query);
      return r === 'unavailable' ? r : { hits: r.hits, excluded: [], scope: r.scope };
    };
    void run().then((r) => alive && setResult(r));
    return () => {
      alive = false;
    };
  }, [query, filters, attempt]);

  const submit = (term: string) => {
    setInput(term);
    setQuery(term);
    setAttempt((n) => n + 1);
  };
  const clearConditions = () => setFilters(NO_FILTERS);

  const loaded = result && result !== 'unavailable' ? result : null;
  const excludedCount = loaded?.excluded.length ?? 0;

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
        </Pressable>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => submit(input)}
          placeholder="기억나는 단어로 찾기"
          placeholderTextColor={colors.textMuted}
          returnKeyType="search"
          autoFocus={!params.q && params.narrow !== '1'}
          editable={online}
          accessibilityLabel="검색어"
        />
      </View>
      {!online && <Text style={styles.hint}>연결되면 쓸 수 있어요</Text>}
      <FlatList
        data={loaded ? [...loaded.hits, ...(showExcluded ? loaded.excluded : [])] : []}
        keyExtractor={(m) => m.id}
        renderItem={({ item, index }) => (
          <MaterialCard
            card={serverCard(item)}
            evidence={loaded && index >= loaded.hits.length ? '조건이 서로 다른 항목에 나뉘어 있어요' : evidence(item)}
          />
        )}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={styles.top}>
            <NarrowButton onPress={togglePanel} expanded={panelOpen} />
            {panelOpen && online && <NarrowPanel filters={filters} onChange={setFilters} candidates={candidates} />}
            <SelectedFilters filters={filters} onChange={setFilters} />
            {!active && <QuickTerms onPick={submit} />}
          </View>
        }
        ListFooterComponent={
          loaded && excludedCount > 0 && loaded.hits.length > 0 ? (
            <Pressable onPress={() => setShowExcluded((v) => !v)} accessibilityRole="button" style={styles.excluded}>
              <Text style={styles.excludedText}>
                {showExcluded
                  ? '넣지 않은 자료 접기'
                  : `조건이 서로 다른 항목에만 맞는 자료 ${excludedCount}개는 넣지 않았어요 · 보기`}
              </Text>
            </Pressable>
          ) : undefined
        }
        ListEmptyComponent={
          !active ? undefined : !result ? (
            <Text style={styles.hint}>찾는 중…</Text>
          ) : result === 'unavailable' ? (
            <Text style={styles.hint}>찾지 못했어요. 연결을 확인하고 다시 시도해 주세요.</Text>
          ) : narrowing ? (
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Text style={styles.emptyTitle}>조건에 맞는 자료가 없어요</Text>
              <View style={styles.actions}>
                <Pressable style={styles.alt} onPress={clearConditions} accessibilityRole="button">
                  <Text style={styles.altText}>조건 빼고 다시 찾기</Text>
                </Pressable>
                {excludedCount > 0 && (
                  <Pressable style={styles.alt} onPress={() => setShowExcluded(true)} accessibilityRole="button">
                    <Text style={styles.altText}>넣지 않은 자료 보기 · {excludedCount}</Text>
                  </Pressable>
                )}
              </View>
            </View>
          ) : (
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Text style={styles.emptyTitle}>‘{query}’와 맞는 자료가 없어요</Text>
              <Text style={styles.hint}>찾은 범위: {(result.scope ?? []).map((f) => FIELD[f]).join(' · ')}</Text>
              <Pressable style={styles.alt} onPress={() => router.push('/targets')} accessibilityRole="button">
                <Text style={styles.altText}>대상 탭에서 찾기</Text>
              </Pressable>
              <Text style={styles.section}>자주 나온 말</Text>
              <View style={styles.indent}>
                <QuickTerms onPick={submit} />
              </View>
            </View>
          )
        }
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  content: { padding: 16, gap: 10 },
  top: { gap: 10 },
  excluded: { paddingVertical: 12 },
  excludedText: { fontSize: 14, color: colors.actionPrimary, textAlign: 'center' },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  hint: { fontSize: 13, color: colors.textMuted, paddingHorizontal: 16 },
  empty: { gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.textPrimary, paddingHorizontal: 16 },
  alt: {
    alignSelf: 'flex-start',
    marginHorizontal: 16,
    borderColor: colors.actionPrimary,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  altText: { fontSize: 14, fontWeight: '600', color: colors.actionPrimary },
  section: { fontSize: 14, fontWeight: '600', color: colors.textPrimary, paddingHorizontal: 16 },
  indent: { paddingHorizontal: 16 },
});
