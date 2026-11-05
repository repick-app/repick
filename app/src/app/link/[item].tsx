import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { LinkCompared, LinkComparison, LinkDecision, TargetCard } from '../../core/store';
import { colors } from '../../ui';

const WARN = '#7A4B00';

/** 후보·현재 연결·직접 고른 대상 카드: 맞는 점·다른 점·내 보관함의 이 대상 자료 수 */
function TargetChoice({
  target,
  selected,
  onSelect,
  badge,
}: {
  target: LinkCompared;
  selected: boolean;
  onSelect?: () => void;
  badge?: string;
}) {
  return (
    <Pressable
      style={[styles.choice, selected && styles.choiceSelected]}
      onPress={onSelect}
      disabled={!onSelect}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      <View style={styles.choiceHead}>
        {onSelect && <View style={[styles.radio, selected && styles.radioOn]}>{selected && <View style={styles.dot} />}</View>}
        <Text style={styles.choiceName}>{target.name ?? '이름 없는 대상'}</Text>
        {badge && <Text style={styles.badge}>{badge}</Text>}
      </View>
      {target.matches.length > 0 && <Text style={styles.matches}>맞는 점 · {target.matches.join(', ')}</Text>}
      {target.differences.map((d) => (
        <Text key={d} style={styles.differences}>
          다른 점 · {d}
        </Text>
      ))}
      <Text style={styles.meta}>내 보관함의 이 대상 자료 {target.materialCount}개</Text>
    </Pressable>
  );
}

/**
 * 항목 연결 비교: 후보 확인(이 대상에 연결 / 해당 없음 / 나중에 확인 / 다른 대상 직접 찾기),
 * 연결 확인 필요(유지 / 해제 / 재연결 / 나중에), 연결된 항목의 해제·다른 대상에 연결.
 * 아무것도 고르지 않고 나가면 아무것도 바뀌지 않는다(무응답은 동의가 아니다).
 * shortcut: 반영 중·반영 실패는 이 화면에만 보인다. 반영 중에 화면을 나가면 실패를 알리지 않는다(기존 연결은 그대로).
 * 자료 상세에 반영 상태를 남기려면 store에 진행 중인 결정을 둔다.
 */
export default function LinkScreen() {
  const { item } = useLocalSearchParams<{ item: string }>();
  const [data, setData] = useState<LinkComparison | 'unavailable' | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<LinkCompared | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TargetCard[] | null>(null);
  const [applying, setApplying] = useState(false);
  const [failed, setFailed] = useState<LinkDecision | null>(null);

  useEffect(() => {
    let current = true;
    void store.itemLink(item).then((d) => current && setData(d));
    return () => {
      current = false;
    };
  }, [item]);

  async function submit(decision: LinkDecision) {
    setApplying(true);
    setFailed(null);
    try {
      const result = await store.decideLink(item, decision);
      if (result === 'conflict') {
        const target = [...(data && data !== 'unavailable' ? data.candidates : []), picked].find(
          (t) => t?.targetId === decision.targetId,
        );
        Alert.alert('구분 정보가 서로 달라요', [...(target?.differences ?? []), '그래도 이 대상에 연결할까요?'].join('\n'), [
          { text: '취소', style: 'cancel' },
          { text: '그래도 연결', onPress: () => void submit({ ...decision, confirmed: true }) },
        ]);
        return;
      }
      router.back();
    } catch {
      // 아무것도 바뀌지 않았다. 고른 것은 그대로 두고 다시 시도할 수 있게 한다.
      setFailed(decision);
    } finally {
      setApplying(false);
    }
  }

  async function search() {
    const list = await store.targets({ q: query.trim() });
    setResults(list === 'unavailable' ? [] : [...list.targets, ...list.empty]);
  }

  async function pick(targetId: string) {
    const d = await store.itemLink(item, targetId);
    if (d === 'unavailable' || !d.picked) return;
    setPicked(d.picked);
    setSelected(targetId);
    setSearching(false);
  }

  if (!data || data === 'unavailable') {
    return (
      <SafeAreaView style={styles.screen}>
        <Text style={styles.muted}>{data === null ? '불러오는 중…' : '연결되면 볼 수 있어요.'}</Text>
      </SafeAreaView>
    );
  }

  const name = data.name || '이 대상';
  const others = data.otherItems.filter(Boolean);
  const shown = new Set([data.current?.targetId, ...data.candidates.map((c) => c.targetId)]);
  const canLink = selected !== null && selected !== data.current?.targetId;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Ionicons name="chevron-back" size={24} color={colors.text} />
          </Pressable>
          <Text style={styles.heading}>{name} 연결 확인</Text>
        </View>
        {failed && (
          <View style={styles.failed} accessibilityLiveRegion="polite">
            <Text style={styles.failedTitle}>ⓘ {name} 연결을 반영하지 못했어요</Text>
            <Text style={styles.failedBody}>선택은 남아 있고, 기존 정보는 바뀌지 않았어요.</Text>
            <View style={styles.failedActions}>
              <Pressable style={styles.retry} onPress={() => void submit(failed)} accessibilityRole="button">
                <Text style={styles.retryText}>다시 시도</Text>
              </Pressable>
              <Pressable
                style={styles.cancelChoice}
                onPress={() => {
                  setFailed(null);
                  setSelected(null);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.cancelChoiceText}>선택 취소</Text>
              </Pressable>
            </View>
          </View>
        )}
        <View style={styles.scope}>
          <Ionicons name="checkbox-outline" size={18} color={colors.primary} />
          <Text style={styles.scopeText}>
            이 자료의 {name} 연결만 바뀌어요. {others.length > 0 ? `같은 자료의 ${others.join('·')} 연결·` : ''}원본·메모·분류는
            그대로예요.
          </Text>
        </View>
        <View>
          <Text style={styles.label}>원본 단서</Text>
          <Text style={styles.clues}>{data.clues.length > 0 ? data.clues.join(' · ') : '읽은 단서가 없어요'}</Text>
        </View>
        {data.current && (
          <>
            <Text style={styles.label}>지금 연결</Text>
            {data.needsConfirmation && (
              <Text style={styles.confirm}>연결은 그대로예요. 새 근거가 지금 대상과 달라 확인이 필요해요.</Text>
            )}
            <TargetChoice target={data.current} selected={false} badge={data.needsConfirmation ? '확인 필요' : undefined} />
          </>
        )}
        {(data.candidates.length > 0 || picked) && <Text style={styles.label}>후보</Text>}
        {data.candidates.map((c) => (
          <TargetChoice key={c.targetId} target={c} selected={selected === c.targetId} onSelect={() => setSelected(c.targetId)} />
        ))}
        {picked && !shown.has(picked.targetId) && (
          <TargetChoice
            target={picked}
            selected={selected === picked.targetId}
            onSelect={() => setSelected(picked.targetId)}
            badge={picked.conflict ? '구분 충돌' : '직접 찾음'}
          />
        )}
        {searching && (
          <View style={styles.search}>
            <TextInput
              style={styles.input}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => void search()}
              placeholder="대상 이름이나 남긴 정보로 찾기"
              returnKeyType="search"
              autoFocus
              accessibilityLabel="대상 찾기"
            />
            {results?.length === 0 && <Text style={styles.meta}>찾은 대상이 없어요</Text>}
            {results
              ?.filter((r) => !shown.has(r.id))
              .map((r) => (
                <Pressable key={r.id} style={styles.result} onPress={() => void pick(r.id)} accessibilityRole="button">
                  <Text style={styles.choiceName}>{r.name ?? '이름 없는 대상'}</Text>
                  <Text style={styles.meta}>
                    {r.kind ? `${r.kind} · ` : ''}자료 {r.materialCount}
                  </Text>
                </Pressable>
              ))}
          </View>
        )}
        <View style={styles.actions}>
          {data.candidates.length > 0 && (
            <TextButton label="해당 없음" disabled={applying} onPress={() => void submit({ decision: 'none' })} />
          )}
          <TextButton label="다른 대상 직접 찾기" disabled={applying} onPress={() => setSearching((s) => !s)} />
          {(data.candidates.length > 0 || data.needsConfirmation) && !data.deferred && (
            <TextButton label="나중에 확인" disabled={applying} onPress={() => void submit({ decision: 'defer' })} />
          )}
          {data.needsConfirmation && (
            <TextButton label="연결 유지" disabled={applying} onPress={() => void submit({ decision: 'keep' })} />
          )}
          {data.current && (
            <TextButton label="연결 해제" disabled={applying} onPress={() => void submit({ decision: 'unlink' })} />
          )}
        </View>
        {data.deferred && <Text style={styles.meta}>나중에 확인하기로 했어요. 새 근거가 생기면 다시 알려 드려요.</Text>}
      </ScrollView>
      <View style={styles.footer}>
        {applying && <Text style={styles.applying}>반영 중</Text>}
        <Pressable
          style={[styles.primary, (!canLink || applying) && styles.primaryDisabled]}
          disabled={!canLink || applying}
          onPress={() => selected && void submit({ decision: 'link', targetId: selected })}
          accessibilityRole="button"
        >
          <Text style={styles.primaryText}>{data.current ? '이 대상으로 바꿔 연결' : '이 대상에 연결'}</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

function TextButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable style={styles.textButton} onPress={onPress} disabled={disabled} accessibilityRole="button">
      <Text style={[styles.textButtonText, disabled && styles.disabledText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12, paddingBottom: 24 },
  muted: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.text },
  scope: { flexDirection: 'row', gap: 8, backgroundColor: colors.primarySoft, borderRadius: 12, padding: 12 },
  scopeText: { flex: 1, fontSize: 12, lineHeight: 17, color: colors.primary },
  label: { fontSize: 13, fontWeight: '500', color: colors.muted },
  clues: { fontSize: 15, lineHeight: 22, color: colors.text, marginTop: 4 },
  confirm: { fontSize: 12, color: WARN },
  choice: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 },
  choiceSelected: { borderColor: colors.primary, borderWidth: 2 },
  choiceHead: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  radio: { width: 20, height: 20, borderRadius: 10, borderWidth: 1.5, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  radioOn: { borderColor: colors.primary, backgroundColor: colors.primary },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: '#fff' },
  choiceName: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.text },
  badge: { fontSize: 12, fontWeight: '600', color: WARN, backgroundColor: colors.notice, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  matches: { fontSize: 12, color: '#3C3C40' },
  differences: { fontSize: 12, color: WARN },
  meta: { fontSize: 12, color: colors.muted },
  search: { gap: 8 },
  input: { backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, borderRadius: 12, padding: 12, fontSize: 15, color: colors.text },
  result: { backgroundColor: colors.surface, borderRadius: 12, padding: 12, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' },
  textButton: { height: 48, paddingHorizontal: 12, justifyContent: 'center' },
  textButtonText: { fontSize: 15, fontWeight: '500', color: colors.primary },
  disabledText: { color: colors.muted },
  footer: { padding: 16, gap: 8 },
  applying: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '600', color: colors.primary, backgroundColor: colors.primarySoft, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  primary: { height: 48, borderRadius: 12, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  primaryDisabled: { opacity: 0.4 },
  primaryText: { fontSize: 15, fontWeight: '500', color: '#fff' },
  failed: { backgroundColor: '#FDE7E7', borderRadius: 12, padding: 14, gap: 6 },
  failedTitle: { fontSize: 15, fontWeight: '600', color: colors.danger },
  failedBody: { fontSize: 12, color: colors.danger },
  failedActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  retry: { flex: 1, height: 44, borderRadius: 10, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' },
  retryText: { color: '#fff', fontSize: 15, fontWeight: '600' },
  cancelChoice: { flex: 1, height: 44, borderRadius: 10, backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  cancelChoiceText: { color: colors.text, fontSize: 15, fontWeight: '600' },
});
