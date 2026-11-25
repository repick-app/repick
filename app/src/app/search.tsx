import { router, useLocalSearchParams } from 'expo-router';
import { type ReactNode, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AgentSay } from '../agentSay';
import { useAskFind } from '../askFind';
import { store } from '../core/expo';
import type { ConditionCandidates, NarrowHit, SearchField, SearchHit, ServerMaterial } from '../core/store';
import type { components } from '../api/schema';
import { features } from '../features';
import { useFixture } from '../fixture';
import { Icon } from '../icons';
import { type Card, type Evidence, MaterialCard, QuickTerms, serverCard, useOnline } from '../materials';
import {
  AXIS,
  type Filters,
  NO_FILTERS,
  NarrowButton,
  NarrowPanel,
  SelectedFilters,
  filterCount,
  filterLabels,
  hasFilters,
  toQuery,
} from '../narrow';
import { colors, radius, screenTop, size, space, type } from '../ui';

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

/** 서버 기본 찾기 범위 전체를 찾았으면 시안(D2 130:1316) 문장으로, 아니면 찾은 범위를 나열한다. */
function scopeText(scope?: SearchField[]) {
  if (!scope?.length) return undefined;
  if (scope.length === Object.keys(FIELD).length) return '정리된 이름·요약·메모와 원문에서 찾아봤어요.';
  return `찾은 범위: ${scope.map((f) => FIELD[f]).join(' · ')}`;
}

const itemName = (item?: string) => (item ? `항목 ‘${item}’` : undefined);

/** ‘단어 일치’ 근거 내용: 항목 · 필드(속성 이름): 맞은 값 */
function termEvidence(match: TermMatch) {
  const field =
    match.field === 'attribute' && match.key
      ? match.key
      : match.field === 'classification' && match.key
        ? `분류(${AXIS[match.key] ?? match.key})`
        : FIELD[match.field];
  return [itemName(match.item), `${field}: ${match.value}`].filter(Boolean).join(' · ');
}

/** 카드 아래 근거 띠(안1-3 43:337): 조건 일치(항목 · 맞는 값)와 단어 일치 */
function evidence(hit: Hit): Evidence[] | undefined {
  const lines: Evidence[] = [];
  if (hit.conditionMatch) {
    lines.push({
      label: '조건 일치',
      text: [itemName(hit.conditionMatch.item), ...hit.conditionMatch.values].filter(Boolean).join(' · '),
    });
  }
  if (hit.match) lines.push({ label: '단어 일치', text: termEvidence(hit.match) });
  return lines.length ? lines : undefined;
}

type Hit = ServerMaterial & Partial<Pick<NarrowHit, 'conditionMatch'>> & Partial<Pick<SearchHit, 'match'>>;
/** 결과 한 줄: 자료 카드와 그 아래 근거 */
type Row = { id: string; card: Card; evidence?: string | Evidence[] };
export type Results = { hits: Hit[]; excluded: ServerMaterial[]; scope?: SearchField[] } | 'unavailable';
/** 디자인 확인 화면의 다시 찾기 상태 */
export type SearchFixture = {
  q?: string;
  filters?: Filters;
  panelOpen?: boolean;
  result?: Results;
  candidates?: ConditionCandidates | null;
};

/** 다시 찾기: 기억나는 단어(일반 검색어)와 좁혀 찾기 조건으로 자료를 찾는다. */
export default function Search() {
  const params = useLocalSearchParams<{ q?: string; narrow?: string }>();
  // 디자인 확인 화면은 시안 상태를 넣고 서버에 묻지 않는다.
  const fixture = useFixture()?.search;
  const insets = useSafeAreaInsets();
  const online = useOnline();
  const [input, setInput] = useState(fixture?.q ?? params.q ?? '');
  const [query, setQuery] = useState(fixture?.q ?? params.q ?? '');
  const [filters, setFilters] = useState<Filters>(fixture?.filters ?? NO_FILTERS);
  const [panelOpen, setPanelOpen] = useState(fixture?.panelOpen ?? params.narrow === '1');
  const [showExcluded, setShowExcluded] = useState(false);
  const [result, setResult] = useState<Results | null>(fixture?.result ?? null);
  // 내용 조건 후보는 패널을 처음 열 때 한 번 받는다(undefined: 받는 중, null: 실패).
  const [candidates, setCandidates] = useState<ConditionCandidates | null | undefined>(fixture?.candidates);
  useEffect(() => {
    if (fixture) return;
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
  // 검색어 없이 조건만 적용하면 안1-3(43:309) 모양, 아니면 D1·D2 모양이다.
  const applied = narrowing && query.trim() === '';

  useEffect(() => {
    if (fixture) return;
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
  const serverRows: Row[] = loaded
    ? [
        ...loaded.hits.map((hit) => ({ id: hit.id, card: serverCard(hit), evidence: evidence(hit) })),
        ...(showExcluded
          ? loaded.excluded.map((m) => ({ id: m.id, card: serverCard(m), evidence: '조건이 서로 다른 항목에 나뉘어 있어요' }))
          : []),
      ]
    : [];
  // 말하듯 바로 찾기(features.askFind): 적는 동안은 기기에서 바로 찾은 자료만, 검색을 누른 뒤에는 서버가 더 찾은 자료를 아래에 잇는다.
  const ask = useAskFind(input, features.askFind && !fixture);
  const askOn = !!ask && !narrowing && input.trim().length >= 2;
  const typing = input.trim() !== query.trim();
  const instant = askOn ? ask.rows : [];
  const instantIds = new Set(instant.map((row) => row.id));
  const rows: Row[] = askOn ? [...instant, ...(typing ? [] : serverRows.filter((row) => !instantIds.has(row.id)))] : serverRows;
  const gap = applied ? styles.gapApplied : styles.gap;

  return (
    <View style={[styles.screen, gap, { paddingTop: screenTop(insets.top) }]}>
      <View style={[styles.top, gap]}>
        <View style={styles.titleRow}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
          </Pressable>
          <Text style={[applied ? type.heading : type.title, styles.text]} accessibilityRole="header">
            {/* 화면 머리 통일(features.unifiedHeads): 홈에서도 여는 화면이라 하는 일로 부른다. */}
            {features.unifiedHeads && !fixture ? '다시 찾기' : '보관함'}
          </Text>
        </View>
        <View style={styles.searchRow}>
          <View style={applied ? styles.fieldCompact : styles.field}>
            <Icon
              name={applied ? 'search' : 'search-alt'}
              color={applied ? colors.textMuted : colors.textSecondary}
              size={size.iconSmall}
            />
            <TextInput
              style={[type.body, styles.input]}
              value={input}
              onChangeText={setInput}
              onSubmitEditing={() => submit(input)}
              placeholder="기억나는 단어로 찾기"
              placeholderTextColor={colors.textMuted}
              returnKeyType="search"
              autoFocus={!fixture && !params.q && params.narrow !== '1'}
              editable={online}
              accessibilityLabel="검색어"
            />
          </View>
          <NarrowButton onPress={togglePanel} expanded={panelOpen} applied={applied ? filterCount(filters) : undefined} />
        </View>
        {!online && <Text style={[type.caption, styles.muted]}>연결되면 쓸 수 있어요</Text>}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(row) => row.id}
        renderItem={({ item }) => <MaterialCard card={item.card} evidence={item.evidence} />}
        contentContainerStyle={[styles.content, applied ? styles.resultsApplied : gap]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          // 안1-3은 결과끼리 12, 결과 앞뒤는 16이다.
          <View style={[gap, applied && styles.headApplied]}>
            {panelOpen && online && <NarrowPanel filters={filters} onChange={setFilters} candidates={candidates} />}
            <SelectedFilters filters={filters} onChange={setFilters} withQuery={!applied} />
            {!active && !askOn && <QuickTerms onPick={submit} title="내 보관함에서 자주 나온 말" variant="library" />}
            {askOn
              ? rows.length > 0 &&
                (features.agentSay ? (
                  // 에이전트 말 통일(features.agentSay): 몇 개를 집었는지와 어떻게 알아들었는지를 같은 모양으로 말한다.
                  <AgentSay
                    text={`자료 ${rows.length}개를 집었어요.${ask.understood.length ? ` 알아들은 말: ${ask.understood.join(' · ')}` : ''}`}
                  />
                ) : (
                  <Text style={[type.label, styles.secondary]} accessibilityLiveRegion="polite">
                    자료 {rows.length}개{ask.understood.length ? ` · ${ask.understood.join(' · ')}` : ''}
                  </Text>
                ))
              : loaded &&
                loaded.hits.length > 0 && <Text style={[type.label, styles.secondary]}>자료 {loaded.hits.length}개</Text>}
          </View>
        }
        ListFooterComponent={
          askOn && typing ? (
            rows.length > 0 ? (
              <Text style={[type.caption, styles.muted]}>원문·메모 속 글까지 찾으려면 키보드의 검색을 눌러 주세요.</Text>
            ) : undefined
          ) : loaded && excludedCount > 0 && loaded.hits.length > 0 ? (
            // 안1-3 43:364 제외 안내
            <View style={[styles.excluded, applied && styles.footApplied]}>
              <Text style={[type.caption, styles.excludedText]}>
                조건이 서로 다른 항목에만 있는 자료 {excludedCount}개는 넣지 않았어요.
              </Text>
              <Pressable
                onPress={() => setShowExcluded((v) => !v)}
                accessibilityRole="button"
                accessibilityLabel={
                  showExcluded
                    ? '넣지 않은 자료 접기'
                    : `조건이 서로 다른 항목에만 맞는 자료 ${excludedCount}개는 넣지 않았어요 · 보기`
                }
                hitSlop={8}
              >
                <Text style={[type.label, styles.link]}>{showExcluded ? '접기' : '보기'}</Text>
              </Pressable>
            </View>
          ) : undefined
        }
        ListEmptyComponent={
          askOn && typing ? (
            <Text style={[type.caption, styles.muted]}>
              정리한 값에서는 찾지 못했어요. 키보드의 검색을 누르면 원문·메모 속 글까지 찾아요.
            </Text>
          ) : !active ? undefined : !result ? (
            <Text style={[type.caption, styles.muted]}>찾는 중…</Text>
          ) : result === 'unavailable' ? (
            <Text style={[type.caption, styles.muted]}>찾지 못했어요. 연결을 확인하고 다시 시도해 주세요.</Text>
          ) : (
            // D2 130:1297 결과 없음 + 이렇게 찾아볼 수 있어요
            <View style={gap} accessibilityLiveRegion="polite">
              <View style={styles.emptyHead}>
                <Text
                  style={[type.heading, styles.text, styles.center]}
                  accessibilityLabel={query.trim() ? `‘${query}’와 맞는 자료가 없어요` : undefined}
                >
                  {query.trim() ? `‘${query}’에 맞는 자료가 없어요` : '조건에 맞는 자료가 없어요'}
                </Text>
                {scopeText(result.scope) && (
                  <Text
                    style={[type.caption, styles.muted, styles.center]}
                    accessibilityLabel={`찾은 범위: ${(result.scope ?? []).map((f) => FIELD[f]).join(' · ')}`}
                  >
                    {scopeText(result.scope)}
                  </Text>
                )}
              </View>
              <View style={styles.tips}>
                <Text style={[type.label, styles.muted]}>이렇게 찾아볼 수 있어요</Text>
                {narrowing && (
                  <Tip onPress={clearConditions} label="조건 빼고 다시 찾기">· 좁혀 찾기 조건 ‘{filterLabels(filters).join(' · ')}’를 빼고 다시 찾기</Tip>
                )}
                {/* 한 화면(features.oneScreen): 탭이 없으므로 ‘대상 탭’으로 보내는 줄을 뺀다. */}
                {query.trim() !== '' && !features.oneScreen && <Tip onPress={() => router.push('/targets')} label="대상 탭에서 찾기">· 같은 단어로 대상 탭에서 찾기</Tip>}
                {excludedCount > 0 && (
                  <Tip onPress={() => setShowExcluded(true)} label={`넣지 않은 자료 보기 · ${excludedCount}`}>· 다른 항목에만 맞아 넣지 않은 자료 {excludedCount}개 보기</Tip>
                )}
              </View>
              <QuickTerms onPick={submit} title="내 보관함에서 자주 나온 말" variant="library" />
            </View>
          )
        }
      />
    </View>
  );
}

/** 결과 없음 대안. 보이는 글은 시안(D2) 문구, 접근성 이름은 예전 단추 이름(label)이다. */
function Tip({ onPress, label, children }: { onPress: () => void; label: string; children: ReactNode }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
      <Text style={[type.body, styles.text]}>{children}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  // D2는 요소 사이 14, 안1-3은 16이다.
  gap: { gap: space.s14 },
  gapApplied: { gap: space.s16 },
  resultsApplied: { gap: space.s12 },
  headApplied: { paddingBottom: space.s4 },
  footApplied: { marginTop: space.s4 },
  top: { paddingHorizontal: space.s16 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  // D1·D2 130:1300: 테두리 없는 칸
  field: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
  },
  // 안1-3 43:313: 테두리 칸
  fieldCompact: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    height: size.searchCompact,
    backgroundColor: colors.bgPage,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
  },
  input: { flex: 1, padding: 0, color: colors.textPrimary },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  secondary: { color: colors.textSecondary },
  link: { color: colors.actionPrimary },
  center: { textAlign: 'center' },
  emptyHead: { paddingVertical: space.s24, gap: space.s6 },
  tips: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  excluded: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s12,
    paddingVertical: space.s10,
  },
  excludedText: { flex: 1, color: colors.textSecondary },
});
