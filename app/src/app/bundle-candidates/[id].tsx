import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckRow, FailureBand, clueText, sheetStyles, toggled } from '../../bundles';
import { store } from '../../core/expo';
import type { BundleCandidate } from '../../core/store';
import { serverCard } from '../../materials';
import { colors } from '../../ui';

/**
 * 기존 묶음 추가 후보(Figma M9): 고른 자료만 넣는다. 고르지 않은 후보는 그대로 남는다.
 * ‘이번 후보는 넣지 않기’는 지금 보이는 후보를 넘긴다(같은 근거로는 다시 제안하지 않는다).
 */
export default function BundleCandidates() {
  const { id, name } = useLocalSearchParams<{ id: string; name?: string }>();
  const [candidates, setCandidates] = useState<BundleCandidate[] | 'unavailable' | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; retry: () => void } | null>(null);

  useEffect(() => void store.bundleCandidates(id).then(setCandidates), [id]);

  async function run(title: string, work: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
      router.back();
    } catch {
      setFailure({ title, retry: () => void run(title, work) });
    } finally {
      setBusy(false);
    }
  }

  const list = Array.isArray(candidates) ? candidates : [];
  const chosen = list.filter((c) => picked.has(c.material.id)).map((c) => c.material.id);
  const add = () => run('자료를 넣지 못했어요', () => store.addCandidates(id, chosen).then(() => {}));
  const dismiss = () =>
    run('후보를 넘기지 못했어요', () => store.dismissCandidates(id, list.map((c) => c.material.id)));

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.title} numberOfLines={1}>
            {name ? `${name}에 넣을 자료` : '넣을 자료'}
          </Text>
        </View>
        {failure && (
          <FailureBand
            title={failure.title}
            body="묶음과 후보는 그대로예요. 아무것도 넣지 않았어요."
            onRetry={failure.retry}
            busy={busy}
          />
        )}
        {candidates === 'unavailable' ? (
          <Text style={styles.empty}>후보를 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
        ) : candidates?.length === 0 ? (
          <Text style={styles.empty}>지금은 넣을 후보가 없어요.</Text>
        ) : (
          candidates && (
            <>
              <Text style={styles.note}>최근 저장한 자료 중 이 묶음과 관련 있어 보이는 자료예요. 고른 자료만 넣어요.</Text>
              <View style={styles.range}>
                <Text style={styles.rangeText}>
                  이번 후보 {list.length}개 중 {chosen.length}개
                </Text>
                <Pressable onPress={() => setPicked(new Set(list.map((c) => c.material.id)))} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.link}>전체 선택</Text>
                </Pressable>
                <Pressable onPress={() => setPicked(new Set())} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.link}>전체 해제</Text>
                </Pressable>
              </View>
              {list.map((c) => (
                <CheckRow
                  key={c.material.id}
                  card={serverCard(c.material)}
                  evidence={`근거: ‘${clueText(c.clues)}’ · 묶음 속 자료 다수와 같음`}
                  checked={picked.has(c.material.id)}
                  onToggle={() => setPicked((s) => toggled(s, c.material.id))}
                />
              ))}
            </>
          )
        )}
      </ScrollView>
      {list.length > 0 && (
        <View style={styles.bar}>
          <Pressable
            style={[sheetStyles.primary, (!chosen.length || busy) && sheetStyles.disabled]}
            onPress={() => void add()}
            disabled={!chosen.length || busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: !chosen.length || busy, busy }}
          >
            <Text style={sheetStyles.primaryText}>선택한 자료 추가{chosen.length ? ` · ${chosen.length}개` : ''}</Text>
          </Pressable>
          <Pressable style={styles.textButton} onPress={() => void dismiss()} disabled={busy} accessibilityRole="button">
            <Text style={styles.textButtonText}>이번 후보는 넣지 않기</Text>
          </Pressable>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: 16, paddingBottom: 180, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  note: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  range: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rangeText: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  link: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginTop: 80 },
  bar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bgPage,
    borderTopColor: colors.borderSubtle,
    borderTopWidth: 1,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 28,
    gap: 6,
  },
  textButton: { height: 48, alignItems: 'center', justifyContent: 'center' },
  textButtonText: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
});
