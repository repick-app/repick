import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import type { SearchField, SearchHit, SearchResult } from '../core/store';
import { MaterialCard, QuickTerms, serverCard, useOnline } from '../materials';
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

const AXIS: Record<string, string> = { kind: '종류', topic: '주제', region: '지역' };

/** 카드 아래 ‘단어 일치’ 근거: 항목 · 필드(속성 이름) · 맞은 값 */
function evidence({ match }: SearchHit) {
  const field =
    match.field === 'attribute' && match.key
      ? match.key
      : match.field === 'classification' && match.key
        ? `분류(${AXIS[match.key] ?? match.key})`
        : FIELD[match.field];
  return ['단어 일치', match.item, `${field}: ${match.value}`].filter(Boolean).join(' · ');
}

/** 다시 찾기: 기억나는 단어(일반 검색어)로 자료를 찾는다. */
export default function Search() {
  const params = useLocalSearchParams<{ q?: string }>();
  const online = useOnline();
  const [input, setInput] = useState(params.q ?? '');
  const [query, setQuery] = useState(params.q ?? '');
  const [result, setResult] = useState<SearchResult | null>(null);
  // 같은 검색어를 다시 보내도(다시 시도) 다시 찾도록 보낸 횟수를 함께 본다.
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!query.trim()) return setResult(null);
    let alive = true;
    setResult(null);
    void store.search(query).then((r) => alive && setResult(r));
    return () => {
      alive = false;
    };
  }, [query, attempt]);

  const submit = (term: string) => {
    setInput(term);
    setQuery(term);
    setAttempt((n) => n + 1);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.text} />
        </Pressable>
        <TextInput
          style={styles.input}
          value={input}
          onChangeText={setInput}
          onSubmitEditing={() => submit(input)}
          placeholder="기억나는 단어로 찾기"
          placeholderTextColor={colors.muted}
          returnKeyType="search"
          autoFocus={!params.q}
          editable={online}
          accessibilityLabel="검색어"
        />
      </View>
      {!online && <Text style={styles.hint}>연결되면 쓸 수 있어요</Text>}
      <FlatList
        data={result && result !== 'unavailable' ? result.hits : []}
        keyExtractor={(hit) => hit.id}
        renderItem={({ item }) => <MaterialCard card={serverCard(item)} evidence={evidence(item)} />}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={!query.trim() ? <QuickTerms onPick={submit} /> : undefined}
        ListEmptyComponent={
          !query.trim() ? undefined : !result ? (
            <Text style={styles.hint}>찾는 중…</Text>
          ) : result === 'unavailable' ? (
            <Text style={styles.hint}>찾지 못했어요. 연결을 확인하고 다시 시도해 주세요.</Text>
          ) : (
            <View style={styles.empty} accessibilityLiveRegion="polite">
              <Text style={styles.emptyTitle}>‘{query}’와 맞는 자료가 없어요</Text>
              <Text style={styles.hint}>찾은 범위: {result.scope.map((f) => FIELD[f]).join(' · ')}</Text>
              <Pressable
                style={styles.alt}
                onPress={() => router.push('/targets')}
                accessibilityRole="button"
              >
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
  screen: { flex: 1, backgroundColor: colors.background },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingTop: 8 },
  input: {
    flex: 1,
    fontSize: 16,
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  content: { padding: 16, gap: 10 },
  hint: { fontSize: 13, color: colors.muted, paddingHorizontal: 16 },
  empty: { gap: 12 },
  emptyTitle: { fontSize: 16, fontWeight: '600', color: colors.text, paddingHorizontal: 16 },
  alt: {
    alignSelf: 'flex-start',
    marginHorizontal: 16,
    borderColor: colors.primary,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  altText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  section: { fontSize: 14, fontWeight: '600', color: colors.text, paddingHorizontal: 16 },
  indent: { paddingHorizontal: 16 },
});
