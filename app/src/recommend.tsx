import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { DeskActions, DeskAsk, DeskChoice as Choice, DeskLink, DeskSay, DeskSpace } from './agentDesk';
import { useFinished } from './bundleFinish';
import { useSuggestions } from './bundles';
import { store } from './core/expo';
import { type Rec, approvedText, askLabel, namesLine, position, recAction, recommendations, whyLine } from './core/recommend';
import { features } from './features';
import { useFixture } from './fixture';
import { Icon } from './icons';
import { cardTitle, serverCard } from './materials';
import { Rise } from './motion';
import { colors, size, space, type } from './ui';

/**
 * 기능 ‘추천과 승인’(features.agentApprove): 에이전트가 내 것을 바꾸자고 추천하면, 그 자리에서 ‘승인’을 눌러야만 바뀐다.
 * - 추천은 두 가지다: 새 묶음을 만들자는 것(‘후쿠오카 맛집’ 메모 4개를 묶어 둘까요?), 있는 묶음에 메모를 넣자는 것(‘후쿠오카 여행’에 메모 3개를 넣을까요?).
 * - 보관함의 에이전트 자리에 한 번에 하나씩 놓인다: 무엇을 바꾸자는 것인지 한 문장 · 그 메모들의 이름 · ‘승인’ ‘거절’.
 *   글을 누르면 하나씩 골라 정하는 화면(묶음 제안·넣을 자료)이 열린다.
 * - 승인하면 바로 반영하고 그 묶음을 보인다(넣은 줄은 ‘새로 넣음’으로 반짝인다). 그 자리에 무엇을 했는지와 ‘되돌리기’가 남는다.
 * - 거절하면 같은 근거로는 다시 추천하지 않는다(서버의 ‘아니에요’ · ‘이번 후보는 넣지 않기’와 같다).
 * 끄면 추천은 묶음별의 띠(‘보고 정하기’ · ‘보기’)로 돌아간다.
 */

/** 방금 승인한 일: 한 말, 그 묶음, 넣은 메모, 되돌리는 방법. 보관함을 떠나거나 ‘확인’을 누르면 사라진다. */
type Approved = { text: string; bundleId: string; ids: Set<string>; undo: () => Promise<void> };

let approved: Approved | null = null;
const listeners = new Set<() => void>();
const setApproved = (next: Approved | null) => {
  approved = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const NONE = new Set<string>();
const NO_RECS: Rec[] = [];

/**
 * 보관함이 쓰는 값: 지금 답할 추천(recs), 방금 승인해 넣은 메모(lit — 그 줄을 반짝이게 한다), 그릴 것이 있는지(any).
 * first: 지금 보고 있는 묶음(그 묶음에 넣자는 추천을 먼저 보인다).
 */
export function useRecommend(first?: string): { recs: Rec[]; lit: Set<string>; any: boolean; done: boolean } {
  const suggestions = useSuggestions();
  const list = suggestions && suggestions !== 'unavailable' ? suggestions : null;
  const finish = useFinished(features.bundleFinish && list ? list.additions.map((a) => a.bundleId) : []);
  const done = useSyncExternalStore(subscribe, () => approved);
  // 보관함을 떠나면 승인한 일의 알림을 닫는다(바뀐 것은 그대로다).
  useFocusEffect(useCallback(() => () => setApproved(null), []));
  const finished = new Set(Object.keys(finish.at).filter((id) => finish.at[id]));
  const recs = list ? recommendations(list, finished, first) : NO_RECS;
  return { recs, lit: done?.ids ?? NONE, any: recs.length > 0 || !!done, done: !!done };
}

/** clues: 서버가 준 추천의 근거(지역·주제 단서 이름, 메모마다 겹칠 수 있다) */
type Loaded = { key: string; ids: string[]; names: string[]; clues: string[] };

const nameOf = (m: Parameters<typeof serverCard>[0]) => {
  const card = serverCard(m);
  return card.targets || cardTitle(card.preview, card.kind);
};

/** 추천이 가리키는 메모(이름과 ID). 읽지 못하면 null이다. */
async function load(rec: Rec): Promise<Loaded | null> {
  if (rec.kind === 'add') {
    const candidates = await store.bundleCandidates(rec.bundleId);
    if (candidates === 'unavailable') return null;
    return {
      key: rec.key,
      ids: candidates.map((c) => c.material.id),
      names: candidates.map((c) => nameOf(c.material)),
      clues: candidates.flatMap((c) => c.clues.map((clue) => clue.name)),
    };
  }
  const detail = await store.suggestion(rec.id);
  if (detail === 'unavailable') return null;
  return { key: rec.key, ids: detail.materials.map((m) => m.id), names: detail.materials.map(nameOf), clues: detail.clues.map((clue) => clue.name) };
}

/** 추천을 승인한다: 바로 반영하고, 한 일과 되돌리는 방법을 돌려준다. 실패하면 오류를 던진다. */
async function approve(rec: Rec, shown: Loaded | null): Promise<Approved> {
  if (rec.kind === 'add') {
    // 화면에 이름을 보인 그 메모만 넣는다(그 사이 후보가 늘었어도 보지 않은 것은 넣지 않는다).
    const ids = (shown ?? (await load(rec)))?.ids ?? [];
    if (!ids.length) throw new Error('no candidates');
    const count = await store.addCandidates(rec.bundleId, ids);
    return {
      text: approvedText(rec, { count: count || ids.length }),
      bundleId: rec.bundleId,
      ids: new Set(ids),
      undo: () => store.removeFromBundle(rec.bundleId, ids),
    };
  }
  // 새 묶음: 서버의 순서(‘맞아요 · 묶음 만들기 검토’ → ‘만들기’)를 그대로 따르되, 추천한 이름과 메모를 그대로 쓴다.
  const before = await store.suggestion(rec.id);
  if (before === 'unavailable') throw new Error('suggestion unavailable');
  const detail = before.status === 'accepted' ? before : await store.answerSuggestion(rec.id, 'review');
  const ids = detail.materials.map((m) => m.id);
  const bundleId = await store.createSuggestedBundle(rec.id, detail.suggestedName, ids);
  return {
    text: approvedText(rec, { name: detail.suggestedName }),
    bundleId,
    ids: new Set(ids),
    // 묶음만 지운다(메모는 그대로다).
    undo: () => store.deleteBundle(bundleId),
  };
}

/** 추천을 거절한다(같은 근거로는 다시 추천하지 않는다). 실패하면 오류를 던진다. */
async function reject(rec: Rec, shown: Loaded | null) {
  if (rec.kind === 'bundle') {
    await store.answerSuggestion(rec.id, 'reject');
    return;
  }
  const ids = (shown ?? (await load(rec)))?.ids ?? [];
  if (!ids.length) throw new Error('no candidates');
  await store.dismissCandidates(rec.bundleId, ids);
}

const open = (rec: Rec) =>
  rec.kind === 'add'
    ? router.push({ pathname: '/bundle-candidates/[id]', params: { id: rec.bundleId, name: rec.name } })
    : router.push({ pathname: '/suggestion/[id]', params: { id: rec.id } });

/**
 * 추천 한 장: 에이전트 자리 안에 놓인다(libraryPanes.tsx).
 * mark: 에이전트 표시를 함께 그린다(위에 에이전트의 다른 말이 없을 때). 없으면 위의 말과 글머리를 맞춰 들여 쓴다.
 * onApproved: 승인한 뒤 그 묶음을 보이게 한다.
 */
export function Recommend({ recs, mark, onApproved }: { recs: Rec[]; mark: boolean; onApproved: (bundleId: string) => void }) {
  const fixture = useFixture();
  const done = useSyncExternalStore(subscribe, () => approved);
  const rec = recs[0];
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [busy, setBusy] = useState<'approve' | 'reject' | 'undo' | null>(null);
  const [failed, setFailed] = useState('');
  const key = rec?.key;
  const title = rec?.title;

  // 추천이 가리키는 메모의 이름을 읽는다(추천이 바뀌거나 수가 달라지면 다시).
  useEffect(() => {
    setFailed('');
    if (!rec || fixture) return;
    let current = true;
    void load(rec)
      .catch(() => null)
      .then((value) => current && setLoaded(value));
    return () => {
      current = false;
    };
    // rec은 그릴 때마다 새 값이라 키와 문장으로 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, title, fixture]);

  if (!rec && !done) return null;
  const shown = rec && loaded?.key === rec.key ? loaded : null;

  async function run(what: 'approve' | 'reject', failedText: string) {
    if (!rec || busy) return;
    setBusy(what);
    setFailed('');
    try {
      if (what === 'approve') {
        const result = await approve(rec, shown);
        setApproved(result);
        onApproved(result.bundleId);
      } else await reject(rec, shown);
    } catch {
      setFailed(failedText);
    } finally {
      setBusy(null);
    }
  }

  async function undo() {
    if (!done || busy) return;
    setBusy('undo');
    try {
      await done.undo();
      setApproved(null);
    } catch {
      Alert.alert('되돌리지 못했어요', '묶음은 그대로예요. 연결을 확인하고 다시 눌러 주세요.');
    } finally {
      setBusy(null);
    }
  }

  // 승인한 일을 먼저 말한다. ‘확인’을 누르면 다음 추천으로 넘어간다.
  const head = done
    ? { title: done.text, detail: '', working: false }
    : { title: rec.title, detail: shown ? namesLine(shown.names) : '', working: busy === 'approve' };
  const press = done ? undefined : () => open(rec);
  const hint = '하나씩 골라서 정해요';
  const approveButton = (
    <Choice
      primary
      label={busy === 'approve' ? '승인하는 중…' : '승인'}
      onPress={() => void run('approve', '승인을 반영하지 못했어요. 묶음은 그대로예요. 다시 눌러 주세요.')}
      disabled={!!busy}
      hint="추천한 대로 바로 바꿔요"
    />
  );
  const rejectButton = (
    <Choice
      label="거절"
      onPress={() => void run('reject', '거절을 보내지 못했어요. 추천은 그대로예요. 다시 눌러 주세요.')}
      disabled={!!busy}
      hint="같은 근거로는 다시 추천하지 않아요"
    />
  );

  // 알기 쉬운 추천(features.clearAsk): 어떤 행동인지 · 물음 · 까닭 · 바뀔 메모 · 버튼과 ‘하나씩 고르기’를 한 장에 보인다.
  if (features.clearAsk && mark && !done) {
    return (
      <View style={styles.rec}>
        <DeskAsk
          label={askLabel(recAction(rec), recs.length)}
          title={rec.title}
          why={shown ? whyLine(shown.clues) : ''}
          memos={shown ? shown.ids.map((id, i) => ({ id, name: shown.names[i] })) : []}
          working={busy === 'approve'}
        >
          <DeskActions>
            {approveButton}
            {rejectButton}
            <DeskSpace />
            <DeskLink label="하나씩 고르기" onPress={() => open(rec)} hint={hint} />
          </DeskActions>
        </DeskAsk>
        {failed ? <Text style={[type.caption, styles.danger, styles.indent]}>{failed}</Text> : null}
      </View>
    );
  }

  return (
    <View style={styles.rec} accessibilityLiveRegion="polite">
      {mark ? (
        <DeskSay head={head} onPress={press} hint={hint} lines={2} />
      ) : (
        <Pressable
          style={[styles.say, styles.indent]}
          onPress={press}
          disabled={!press}
          accessibilityRole={press ? 'button' : 'text'}
          accessibilityLabel={[head.title, head.detail].filter(Boolean).join(', ')}
          accessibilityHint={press ? hint : undefined}
        >
          <Rise key={head.title} style={styles.flex}>
            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
              {head.title}
            </Text>
            {head.detail ? (
              <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
                {head.detail}
              </Text>
            ) : null}
          </Rise>
          {press && <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />}
        </Pressable>
      )}
      <DeskActions>
        {done ? (
          <>
            <Choice label="되돌리기" onPress={() => void undo()} disabled={!!busy} hint="방금 승인한 것을 되돌려요" />
            <Choice label="확인" onPress={() => setApproved(null)} disabled={!!busy} />
          </>
        ) : (
          <>
            {approveButton}
            {rejectButton}
            <DeskSpace />
            {position(recs.length) ? (
              <Text style={[type.caption, styles.info]} accessibilityLabel={`추천 ${recs.length}개 가운데 첫 번째`}>
                {position(recs.length)}
              </Text>
            ) : null}
          </>
        )}
      </DeskActions>
      {failed ? <Text style={[type.caption, styles.danger, styles.indent]}>{failed}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  rec: { gap: space.s10 },
  // 에이전트 표시(26)와 그 옆 간격만큼 들여, 위의 에이전트 말과 글머리를 맞춘다.
  indent: { marginLeft: size.icon26 + space.s8 },
  say: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
});
