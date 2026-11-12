import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { CheckRow, FailureBand, clueText, sheetStyles, toggled } from '../../bundles';
import { store } from '../../core/expo';
import type { SuggestionDetail } from '../../core/store';
import { MaterialCard, serverCard } from '../../materials';
import { colors } from '../../ui';

type Answer = 'review' | 'confirm' | 'reject' | 'later';
type Failure = { title: string; body: string; retry: () => void };

/**
 * 목적 질문(Figma M7)과 묶음 만들기 검토(M8). 답해야만 기록되고, ‘만들기’를 눌러야만 묶음이 생긴다.
 * 검토의 이름·선택은 이 화면 상태라 자료를 열어 보고 돌아와도 남는다.
 */
export default function Suggestion() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<SuggestionDetail | 'unavailable' | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);

  useEffect(() => {
    void store.suggestion(id).then((d) => {
      setDetail(d);
      // 검토 중이던 질문은 바로 검토로 연다.
      if (d !== 'unavailable' && d.status === 'accepted') startReview(d);
    });
  }, [id]);

  function startReview(d: SuggestionDetail) {
    setDetail(d);
    setName(d.suggestedName);
    setPicked(new Set(d.materials.map((m) => m.id)));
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

  if (detail === null) return <SafeAreaView style={styles.screen} />;
  if (detail === 'unavailable') {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}>
          <Header title="묶음 제안" />
          <Text style={styles.empty}>제안을 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
        </View>
      </SafeAreaView>
    );
  }

  if (!reviewing) {
    return (
      <SafeAreaView style={styles.screen}>
        <ScrollView contentContainerStyle={styles.content}>
          <Header title="묶음 제안" />
          {failure && <FailureBand title={failure.title} body={failure.body} onRetry={failure.retry} busy={busy} />}
          <View style={styles.question}>
            <Text style={styles.clues}>공통 단서 · {clueText(detail.clues)}</Text>
            <Text style={styles.ask}>{detail.purpose} 관련 자료를 모으고 있나요?</Text>
            <Text style={styles.note}>
              최근 저장한 서로 다른 자료 {detail.materials.length}개에 같은 단서가 있어요. 맞다고 해도 묶음은 바로 만들지 않아요.
            </Text>
          </View>
          <Text style={styles.label}>근거 자료 {detail.materials.length}</Text>
          {detail.materials.map((m) => (
            <MaterialCard key={m.id} card={serverCard(m)} />
          ))}
        </ScrollView>
        <View style={styles.bar}>
          <Button label="맞아요 · 묶음 만들기 검토" onPress={() => void answer('review')} disabled={busy} />
          <Button label="맞아요 · 확인만 할게요" kind="secondary" onPress={() => void answer('confirm')} disabled={busy} />
          <View style={styles.others}>
            <Button label="아니에요" kind="text" onPress={() => void answer('reject')} disabled={busy} />
            <Button label="나중에" kind="text" onPress={() => void answer('later')} disabled={busy} />
          </View>
        </View>
      </SafeAreaView>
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
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Header title="묶음 만들기" />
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
        <Text style={styles.label}>묶음 이름</Text>
        <TextInput
          style={styles.input}
          value={name}
          onChangeText={setName}
          maxLength={100}
          placeholder="묶음 이름"
          accessibilityLabel="묶음 이름"
        />
        <View style={styles.range}>
          <Text style={styles.rangeText}>
            제안 자료 {detail.materials.length}개 중 {chosen.length}개 선택
          </Text>
          <Pressable onPress={() => setPicked(new Set(detail.materials.map((m) => m.id)))} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>전체 선택</Text>
          </Pressable>
          <Pressable onPress={() => setPicked(new Set())} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>전체 해제</Text>
          </Pressable>
        </View>
        {detail.materials.map((m) => (
          <CheckRow key={m.id} card={serverCard(m)} checked={picked.has(m.id)} onToggle={() => setPicked((s) => toggled(s, m.id))} />
        ))}
        <Text style={styles.note}>자료를 눌러 원본을 보고 돌아와도 이름과 선택은 그대로예요.</Text>
      </ScrollView>
      <View style={styles.bar}>
        <Button label={`만들기 · 자료 ${chosen.length}개`} onPress={() => void create()} disabled={!ready} />
        <Button label="만들지 않고 나가기" kind="text" onPress={() => router.back()} disabled={busy} />
      </View>
    </SafeAreaView>
  );
}

function Header({ title }: { title: string }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
        <Ionicons name="arrow-back" size={22} color={colors.textPrimary} />
      </Pressable>
      <Text style={styles.title}>{title}</Text>
    </View>
  );
}

function Button({
  label,
  kind = 'primary',
  disabled,
  onPress,
}: {
  label: string;
  kind?: 'primary' | 'secondary' | 'text';
  disabled?: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      style={[styles[kind], disabled && sheetStyles.disabled]}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
    >
      <Text style={styles[`${kind}Text`]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: 16, paddingBottom: 240, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  question: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 16,
    gap: 10,
  },
  clues: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  ask: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  note: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  label: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
  },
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
  others: { flexDirection: 'row', justifyContent: 'center', gap: 8 },
  primary: sheetStyles.primary,
  primaryText: sheetStyles.primaryText,
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  text: { height: 48, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  textText: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
});
