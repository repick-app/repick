import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, BackHeader, CheckRow, FailureBand, RangeRow, clueText, toggled } from '../../bundles';
import { store } from '../../core/expo';
import type { BundleCandidate } from '../../core/store';
import { Button } from '../../design';
import { useFixture, useScreenParams } from '../../fixture';
import { serverCard } from '../../materials';
import { colors, screenTop, space, type } from '../../ui';

/**
 * 기존 묶음 추가 후보(Figma M9): 고른 자료만 넣는다. 고르지 않은 후보는 그대로 남는다.
 * ‘이번 후보는 넣지 않기’는 지금 보이는 후보를 넘긴다(같은 근거로는 다시 제안하지 않는다).
 */
export default function BundleCandidates() {
  const insets = useSafeAreaInsets();
  const { id, name } = useScreenParams<{ id: string; name?: string }>();
  const fixture = useFixture();
  const [candidates, setCandidates] = useState<BundleCandidate[] | 'unavailable' | null>(fixture?.bundleCandidates ?? null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<{ title: string; retry: () => void } | null>(null);

  useEffect(() => {
    if (!fixture) void store.bundleCandidates(id).then(setCandidates);
  }, [id, fixture]);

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
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <BackHeader title={name ? `${name}에 넣을 자료` : '넣을 자료'} />
        {failure && (
          <FailureBand
            title={failure.title}
            body="묶음과 후보는 그대로예요. 아무것도 넣지 않았어요."
            onRetry={failure.retry}
            busy={busy}
          />
        )}
        {candidates === 'unavailable' ? (
          <Text style={[type.body, styles.empty]}>후보를 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
        ) : candidates?.length === 0 ? (
          <Text style={[type.body, styles.empty]}>지금은 넣을 후보가 없어요.</Text>
        ) : (
          candidates && (
            <>
              <Text style={[type.caption, styles.note]}>
                최근 저장한 자료 중 이 묶음과 관련 있어 보이는 자료예요. 고른 자료만 넣어요.
              </Text>
              <RangeRow
                text={`이번 후보 ${list.length}개 중 ${chosen.length}개`}
                onAll={() => setPicked(new Set(list.map((c) => c.material.id)))}
                onNone={() => setPicked(new Set())}
              />
              <View style={styles.list}>
                {list.map((c) => (
                  <CheckRow
                    key={c.material.id}
                    card={serverCard(c.material)}
                    evidence={`근거: ‘${clueText(c.clues)}’ 키워드`}
                    checked={picked.has(c.material.id)}
                    onToggle={() => setPicked((s) => toggled(s, c.material.id))}
                  />
                ))}
              </View>
            </>
          )
        )}
      </ScrollView>
      {list.length > 0 && (
        <ActionBar>
          <Button
            label={`선택한 자료 추가${chosen.length ? ` · ${chosen.length}개` : ''}`}
            onPress={() => void add()}
            disabled={!chosen.length || busy}
            accessibilityState={{ disabled: !chosen.length || busy, busy }}
          />
          <Button kind="text" label="이번 후보는 넣지 않기" onPress={() => void dismiss()} disabled={busy} />
        </ActionBar>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 180, gap: space.s14 },
  note: { color: colors.textSecondary },
  list: { gap: space.s10 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 80 },
});
