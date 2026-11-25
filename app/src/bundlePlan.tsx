import { AgentMark } from './agentMark';
import { setStringAsync } from 'expo-clipboard';
import { router, useFocusEffect } from 'expo-router';
import { Children, type ReactNode, useCallback, useRef, useState } from 'react';
import { Alert, Image, Linking, Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { checkKey, doneLabel, PLAN_WORDS, planCounts, planKind, planOrder, planText, shareText } from './core/bundlePlan';
import { store } from './core/expo';
import { copyText, mapLaunch, type MapInfo } from './core/naverMap';
import { Chip } from './design';
import { Icon } from './icons';
import { type Card, cardTitle } from './materials';
import { type Progress, readProgress, writeProgress } from './targetActions';
import { colors, heldOpacity, radius, size, space, type } from './ui';

/**
 * 챙긴 것 표시. 대상 상세의 진행 상태(가 봤어요·샀어요)와 같은 값을 읽고 쓴다(이 기기에만 저장된다).
 * 화면에 돌아올 때마다 다시 읽는다(대상 상세에서 바꾸고 돌아온 값이 보인다).
 */
export function useChecks(keys: string[]) {
  const [map, setMap] = useState<Record<string, Progress>>({});
  // 체크를 풀면 체크하기 전 값(가고 싶어요 등)으로 돌려놓는다.
  const before = useRef<Record<string, Progress>>({});
  const joined = [...new Set(keys)].sort().join(',');
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const ids = joined ? joined.split(',') : [];
      void Promise.all(ids.map(async (id) => [id, await readProgress(id)] as const)).then(
        (pairs) => current && setMap(Object.fromEntries(pairs)),
      );
      return () => {
        current = false;
      };
    }, [joined]),
  );
  const isDone = (key: string) => map[key] === 'done';
  function toggle(key: string) {
    let next: Progress;
    if (isDone(key)) next = before.current[key] ?? null;
    else {
      before.current[key] = map[key] ?? null;
      next = 'done';
    }
    setMap((m) => ({ ...m, [key]: next }));
    void writeProgress(key, next);
  }
  return { isDone, toggle };
}

/** 묶음에 담긴 자료로 본 지금 상태: 수, 성격, 남은 것·챙긴 것 */
export function planOf(cards: Card[], isDone: (key: string) => boolean) {
  const kind = planKind(cards);
  const order = planOrder(cards, isDone);
  // 같은 대상의 자료가 여럿이면 이름은 한 번만 적는다.
  const left = [...new Set(order.left.map(nameOf))];
  return { kind, counts: planCounts(cards, isDone), order, left };
}

const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);
/** 이름 아래 한 줄: 자세한 종류 · 지역. 둘 다 없고 이름이 대상 이름이면 자료 제목 */
const detailOf = (card: Card) =>
  [card.targetKind, card.region].filter(Boolean).join(' · ') || (card.targets ? cardTitle(card.preview, card.kind) : '');

/**
 * 기능 ‘묶음 쓰기’(features.bundleChecklist)의 머리 카드: 묶음을 어디까지 썼고 다음에 무엇을 하면 되는지 에이전트가 말한다.
 * 진행 막대는 챙긴 것 / 챙길 것. children에는 이 묶음으로 할 수 있는 다음 행동(목록 보내기·끝내기)이 들어온다.
 */
export function PlanCard({
  plan,
  finished,
  children,
}: {
  plan: ReturnType<typeof planOf>;
  finished?: boolean;
  children?: ReactNode;
}) {
  const { counts } = plan;
  const text = planText({ ...counts, kind: plan.kind, left: plan.left, finished });
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <View style={styles.head}>
        <AgentMark icon="spark" color={colors.statusInfoText} />
        <Text style={[type.bodyStrong, styles.primary, styles.flex]}>{text.title}</Text>
      </View>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityValue={{ min: 0, max: counts.total, now: counts.done }}
      >
        <View style={[styles.fill, { flex: counts.done }]} />
        <View style={{ flex: counts.total - counts.done }} />
      </View>
      <Text style={[type.caption, styles.secondary]}>{text.line}</Text>
      {Children.toArray(children).length > 0 && <View style={styles.actions}>{children}</View>}
    </View>
  );
}

/**
 * 챙길 것 목록: 남은 것이 위, 챙긴 것이 아래. 줄 앞의 ○를 누르면 챙긴 것으로 표시하고, 줄을 누르면 자료를 연다.
 * 장소는 ‘지도’로 네이버 지도를 바로 연다.
 */
export function PlanList({ plan, isDone, onToggle }: { plan: ReturnType<typeof planOf>; isDone: (key: string) => boolean; onToggle: (key: string) => void }) {
  const { left, done } = plan.order;
  const rows = (cards: Card[]) => (
    <View style={styles.list}>
      {cards.map((card, i) => (
        <View key={card.id}>
          {i > 0 && <View style={styles.divider} />}
          <PlanRow card={card} done={isDone(checkKey(card))} onToggle={() => onToggle(checkKey(card))} />
        </View>
      ))}
    </View>
  );
  return (
    <View style={styles.sections}>
      {left.length > 0 && rows(left)}
      {done.length > 0 && (
        <>
          <Text style={[type.label, styles.muted]} accessibilityRole="header">
            {PLAN_WORDS[plan.kind].past} · {plan.counts.done}
          </Text>
          {rows(done)}
        </>
      )}
    </View>
  );
}

function PlanRow({ card, done, onToggle }: { card: Card; done: boolean; onToggle: () => void }) {
  const name = nameOf(card);
  const detail = detailOf(card);
  return (
    <View style={styles.row}>
      <Pressable
        style={[styles.check, done ? styles.checked : styles.unchecked]}
        onPress={onToggle}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`${name} ${doneLabel(card.targetType)}`}
      >
        {done && <Icon name="check-16" color={colors.textOnAction} />}
      </Pressable>
      <Pressable
        style={[styles.body, done && styles.held]}
        onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
        accessibilityRole="button"
        accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
      >
        <View style={styles.thumb}>
          {card.image ? (
            <Image source={card.image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
          ) : (
            <Icon name={card.targetType === 'place' ? 'pin' : 'box-22'} color={colors.textMuted} />
          )}
        </View>
        <View style={styles.text}>
          <Text style={[type.bodyStrong, styles.primary, done && styles.struck]} numberOfLines={1}>
            {name}
          </Text>
          {detail ? (
            <Text style={[type.caption, styles.muted]} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {card.targetType === 'place' && !done && (
        // 칩은 스스로 위쪽에 붙으므로(alignSelf) 감싸서 줄 가운데에 둔다.
        <View>
          <Chip compact variant="map" icon="pin-16" label="지도" onPress={() => void openMap(card)} accessibilityLabel={`${name} 지도에서 보기`} />
        </View>
      )}
    </View>
  );
}

/**
 * 기능 ‘묶음 목록 보내기’(features.bundleShare): 묶음에 모은 것을 글 목록으로 만들어 기기의 공유 창으로 보낸다
 * (같이 갈 사람에게 메신저로 보내거나 메모 앱에 붙인다). 이름·종류·지역과 챙긴 표시만 담고 원본 자료는 보내지 않는다.
 */
export function PlanShare({ name, plan, isDone }: { name: string; plan: ReturnType<typeof planOf>; isDone: (key: string) => boolean }) {
  const send = () => {
    const rows = [...plan.order.left, ...plan.order.done].map((card) => ({
      name: nameOf(card),
      detail: [card.targetKind, card.region].filter(Boolean).join(' · ') || undefined,
      done: isDone(checkKey(card)),
    }));
    // 공유 창을 닫거나 열지 못해도 묶음은 그대로다.
    void Share.share({ message: shareText(name, plan.kind, rows) }).catch(() => {});
  };
  return <Chip compact variant="add" icon="ext" label="목록 보내기" onPress={send} accessibilityLabel="이 묶음의 목록을 글로 보내기" />;
}

/**
 * 장소를 네이버 지도에서 연다. 대상에 확인된 지도 정보가 있으면 그것으로, 없으면 이름과 지역으로 검색한다(대상 상세의 위치 카드와 같은 경로).
 * 앱을 열지 못하면 대상 상세로 가서 웹 지도·복사를 쓸 수 있게 하고, 대상이 없으면 이름을 복사해 둔다.
 */
async function openMap(card: Card) {
  const map = card.targetId ? await store.targetMap(card.targetId).catch(() => 'unavailable' as const) : 'unavailable';
  const info: MapInfo = (map !== 'unavailable' && map.current) || {
    kind: 'search_clue',
    placeName: nameOf(card),
    regionText: card.region ?? null,
    url: null,
    lat: null,
    lng: null,
    address: null,
  };
  try {
    await Linking.openURL(mapLaunch(info).app);
  } catch {
    if (card.targetId) return router.push({ pathname: '/target/[id]', params: { id: card.targetId } });
    const copied = await setStringAsync(copyText(info)).catch(() => false);
    Alert.alert('네이버 지도 앱을 열지 못했어요', copied ? '이름을 복사했어요. 지도에서 붙여 넣어 찾아 주세요.' : undefined);
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  track: {
    flexDirection: 'row',
    height: space.s6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.statusNeutralBg,
  },
  fill: { backgroundColor: colors.actionPrimary },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s8, paddingTop: space.s2 },
  sections: { gap: space.s10 },
  list: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  // 고르기 체크 상자(네모)와 구분되게 둥글다.
  check: { width: size.check, height: size.check, borderRadius: radius.radio, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.actionPrimary },
  unchecked: { backgroundColor: colors.bgPage, borderWidth: size.checkBorder, borderColor: colors.borderSubtle },
  body: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  held: { opacity: heldOpacity },
  thumb: {
    width: size.pendingThumb,
    height: size.pendingThumb,
    borderRadius: radius.control,
    overflow: 'hidden',
    backgroundColor: colors.bgWallpaper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: space.s2 },
  struck: { textDecorationLine: 'line-through' },
});
