import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ActionBar, BackHeader, CheckRow, FailureBand, RangeRow, clueText, toggled } from '../../bundles';
import { store } from '../../core/expo';
import { objectParticle } from '../../core/korean';
import type { SuggestionDetail } from '../../core/store';
import { Button } from '../../design';
import { useFixture, useScreenParams } from '../../fixture';
import { MaterialCard, serverCard } from '../../materials';
import { colors, radius, screenTop, sheet, size, space, type } from '../../ui';

type Answer = 'review' | 'confirm' | 'reject' | 'later';
type Failure = { title: string; body: string; retry: () => void };

/**
 * 목적 질문(Figma M7)과 묶음 만들기 검토(M8). 답해야만 기록되고, ‘만들기’를 눌러야만 묶음이 생긴다.
 * 검토의 이름·선택은 이 화면 상태라 자료를 열어 보고 돌아와도 남는다.
 */
export default function Suggestion() {
  const insets = useSafeAreaInsets();
  const { id } = useScreenParams<{ id: string }>();
  const fixture = useFixture();
  const [detail, setDetail] = useState<SuggestionDetail | 'unavailable' | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    const opened = (d: SuggestionDetail | 'unavailable') => {
      setDetail(d);
      // 검토 중이던 질문은 바로 검토로 연다.
      if (d !== 'unavailable' && d.status === 'accepted') startReview(d, fixture?.suggestionPicked);
    };
    if (fixture?.suggestion) opened(fixture.suggestion);
    else if (!fixture) void store.suggestion(id).then(opened);
  }, [id, fixture]);

  function startReview(d: SuggestionDetail, chosen = d.materials.map((m) => m.id)) {
    setDetail(d);
    setName(d.suggestedName);
    setPicked(new Set(chosen));
    setReviewing(true);
  }

  async function run(work: () => Promise<void>, fail: Omit<Failure, 'retry'>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch {
      setFailure({ ...fail, retry: () => void run(work, fail) });
    } finally {
      setBusy(false);
    }
  }

  const answer = (a: Answer) =>
    run(
      async () => {
        const next = await store.answerSuggestion(id, a);
        if (a === 'review') startReview(next);
        else router.back();
      },
      { title: '응답을 보내지 못했어요', body: '제안은 그대로예요. 연결이 돌아오면 다시 시도해 주세요.' },
    );

  const top = { paddingTop: screenTop(insets.top) };
  if (detail === null) return <View style={styles.screen} />;
  if (detail === 'unavailable') {
    return (
      <View style={[styles.screen, styles.content, top]}>
        <BackHeader title="묶음 제안" />
        <Text style={[type.body, styles.empty]}>제안을 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
      </View>
    );
  }

  if (!reviewing) {
    return (
      <View style={styles.screen}>
        <ScrollView contentContainerStyle={[styles.content, top, styles.questionPad]}>
          <BackHeader title="묶음 제안" />
          {failure && <FailureBand title={failure.title} body={failure.body} onRetry={failure.retry} busy={busy} />}
          <View style={styles.question}>
            <Text style={[type.label, styles.clues]}>공통 단서 · {clueText(detail.clues)}</Text>
            <Text style={[type.title, styles.primary]}>
              {detail.purpose}
              {objectParticle(detail.purpose)} 준비하고 있나요?
            </Text>
            <Text style={[type.caption, styles.secondary]}>
              최근 저장한 서로 다른 자료 {detail.materials.length}개에 같은 단서가 있어요. 맞다고 해도 묶음은 바로 만들지 않아요.
            </Text>
          </View>
          <Text style={[type.label, styles.muted]}>근거 자료 {detail.materials.length}</Text>
          <View style={styles.list}>
            {detail.materials.map((m) => (
              <MaterialCard key={m.id} card={serverCard(m)} />
            ))}
          </View>
        </ScrollView>
        <ActionBar>
          <Button label="맞아요 · 묶음 만들기 검토" onPress={() => void answer('review')} disabled={busy} />
          <Button label="맞아요 · 확인만 할게요" kind="secondary" onPress={() => void answer('confirm')} disabled={busy} />
          <View style={styles.others}>
            <Button label="아니에요" kind="text" onPress={() => void answer('reject')} disabled={busy} />
            <Button label="나중에" kind="text" onPress={() => void answer('later')} disabled={busy} />
          </View>
        </ActionBar>
      </View>
    );
  }

  const chosen = detail.materials.filter((m) => picked.has(m.id)).map((m) => m.id);
  const ready = !busy && !!chosen.length && !!name.trim();
  const create = () =>
    run(
      async () => {
        const bundle = await store.createSuggestedBundle(id, name.trim(), chosen);
        router.replace({ pathname: '/bundle/[id]', params: { id: bundle } });
      },
      {
        title: `‘${name.trim()}’ 묶음을 만들지 못했어요`,
        body: '고른 자료와 제안은 그대로예요. 아직 아무 묶음도 생기지 않았어요.',
      },
    );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, top]} keyboardShouldPersistTaps="handled">
        <BackHeader title="묶음 만들기" />
        {failure ? (
          <FailureBand title={failure.title} body={failure.body} onRetry={failure.retry} busy={busy} />
        ) : (
          detail.applyFailed && (
            <FailureBand
              title="지난번에 묶음을 만들지 못했어요"
              body="고른 자료와 제안은 그대로예요. 아직 아무 묶음도 생기지 않았어요. ‘만들기’로 다시 시도해 주세요."
            />
          )
        )}
        <View style={styles.name}>
          <Text style={[type.label, styles.muted]}>묶음 이름</Text>
          <TextInput
            style={[type.body, styles.input]}
            value={name}
            onChangeText={setName}
            maxLength={100}
            placeholder="묶음 이름"
            accessibilityLabel="묶음 이름"
          />
        </View>
        <RangeRow
          text={`제안 자료 ${detail.materials.length}개 중 ${chosen.length}개 선택`}
          onAll={() => setPicked(new Set(detail.materials.map((m) => m.id)))}
          onNone={() => setPicked(new Set())}
        />
        <View style={styles.list}>
          {detail.materials.map((m) => (
            <CheckRow key={m.id} card={serverCard(m)} checked={picked.has(m.id)} onToggle={() => setPicked((s) => toggled(s, m.id))} />
          ))}
        </View>
        <Text style={[type.caption, styles.muted]}>자료를 눌러 원본을 보고 돌아와도 이름과 선택은 그대로예요.</Text>
      </ScrollView>
      <ActionBar>
        <Button label={`만들기 · 자료 ${chosen.length}개`} onPress={() => void create()} disabled={!ready} />
        <Button label="만들지 않고 나가기" kind="text" onPress={() => router.back()} disabled={busy} />
      </ActionBar>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 180, gap: space.s14 },
  // 질문 화면은 아래 행동 띠가 더 높다(버튼 셋).
  questionPad: { paddingBottom: 240 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  question: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s16,
    gap: space.s10,
    ...sheet,
  },
  clues: { color: colors.statusInfoText },
  name: { gap: space.s6 },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.input,
    padding: space.s12,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
  },
  list: { gap: space.s10 },
  others: { flexDirection: 'row', justifyContent: 'center', gap: space.s8 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 80 },
});
