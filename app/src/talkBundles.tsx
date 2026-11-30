import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { useFinished } from './bundleFinish';
import { planOf, useChecks } from './bundlePlan';
import { useBundles, useSuggestions } from './bundles';
import { bundleBriefText } from './core/bundleBrief';
import { checkKey } from './core/bundlePlan';
import { type RoomLine, roomLine } from './core/bundleRooms';
import { bundleEmoji } from './core/categories';
import { relativeDay } from './core/days';
import { store } from './core/expo';
import { splitSay } from './core/say';
import type { BundleCard } from './core/store';
import { useFacets } from './facets';
import { features } from './features';
import { type Card, cardTitle, useMaterials } from './materials';
import { Replies, Reply, Said, TalkDock } from './talkParts';
import { colors, heldOpacity, radius, screenTop, size, space, type } from './ui';

/** 방 목록 한 줄에 적을 자료 이름 수 */
const NAMES = 3;

export type RoomRow = { bundle: BundleCard; line: RoomLine; unread: number; finishedAt: string | null };

/**
 * 묶음마다 지금 상태(담긴 것, 어디까지 챙겼는지, 넣을 만한 새 자료 수, 끝냈는지)와 한 줄 말.
 * 묶음 방 목록(talkBundles)과 묶음 폴더(memoFolders)가 같은 값을 쓴다.
 */
export function useBundleRows(/** 묶음에 담기지 않은 메모의 챙긴 표시도 함께 읽는다(할 일 탭, todoBoard.tsx) */ allChecks = false) {
  const bundles = useBundles();
  const suggestions = useSuggestions();
  const ready = suggestions && suggestions !== 'unavailable' ? suggestions : null;
  const cards = useMaterials();
  const facets = useFacets(true, cards.length);

  const list = bundles && bundles !== 'unavailable' ? bundles : [];
  // 방마다 담긴 자료(최근 저장순). 서버의 자료별 정리 값이 없으면 비어 있다.
  const members = new Map<string, Card[]>();
  for (const card of cards) {
    for (const bundle of facets?.byId.get(card.id)?.bundles ?? []) members.set(bundle.id, [...(members.get(bundle.id) ?? []), card]);
  }
  const checks = useChecks(allChecks ? cards.map(checkKey) : features.bundleChecklist ? [...members.values()].flat().map(checkKey) : []);
  const finish = useFinished(features.bundleFinish ? list.map((b) => b.id) : []);
  const additions = new Map(ready?.additions.map((a) => [a.bundleId, a.count]) ?? []);

  const rows: RoomRow[] = list.map((bundle) => {
    const inside = members.get(bundle.id) ?? [];
    const plan = planOf(inside, checks.isDone);
    const finishedAt = finish.at[bundle.id] ?? null;
    const unread = finishedAt ? 0 : (additions.get(bundle.id) ?? 0);
    const line = roomLine({
      materials: bundle.materialCount,
      ...plan.counts,
      kind: plan.kind,
      left: plan.left,
      names: inside.slice(0, NAMES).map((c) => c.targets || cardTitle(c.preview, c.kind)),
      additions: unread,
      finished: !!finishedAt,
    });
    return { bundle, line, unread, finishedAt };
  });
  const active = rows.filter((r) => !r.finishedAt);
  const finished = rows.filter((r) => r.finishedAt);

  const states = rows.map((r) => {
    const plan = planOf(members.get(r.bundle.id) ?? [], checks.isDone);
    return { name: r.bundle.name, materials: r.bundle.materialCount, ...plan.counts, finished: !!r.finishedAt };
  });
  // members·checks: 묶음 보드(bundleBoard.tsx)가 표지와 ‘지금 챙길 것’을 그릴 때 쓴다.
  return { bundles, ready, rows, active, finished, states, members, checks, cards, facets };
}

/**
 * 기능 ‘묶음 방 목록’(features.talkBundles): 묶음 탭을 메신저의 대화방 목록으로 바꾼다.
 * - 묶음 하나가 방 하나다. 방마다 에이전트의 마지막 말이 한 줄 보인다(어디까지 챙겼고 다음은 무엇인지, 넣을 만한 새 자료가 있는지).
 *   에이전트가 답을 기다리는 방에는 수가 붙는다.
 * - 새 묶음을 묶을지 묻는 제안은 맨 위에서 에이전트가 말로 묻는다(답해야만 만들어진다).
 * - 아래 적는 칸에 이름을 적고 ‘만들기’를 누르면 새 방이 생기고 바로 들어간다.
 * - 끝낸 묶음은 아래에 흐리게 모인다.
 * 챙긴 표시와 끝낸 시각은 이 기기에 저장된 값이다(묶음 쓰기·묶음 끝내기와 같다).
 */
export function TalkBundles() {
  const insets = useSafeAreaInsets();
  const { bundles, ready, active, finished, states } = useBundleRows();
  const list = bundles && bundles !== 'unavailable' ? bundles : [];
  const [failed, setFailed] = useState(false);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );

  const brief = splitSay(bundleBriefText(states));
  // 새 묶음을 묶을지 묻는 제안만 여기서 말한다. 기존 묶음에 넣을 자료는 그 방의 마지막 말과 수로 보인다.
  const questions = suggestionRows(null, ready).filter((row) => row.key.startsWith('q:'));
  const open = (id: string) => router.push({ pathname: '/bundle/[id]', params: { id } });

  async function create(name: string) {
    setFailed(false);
    try {
      open(await store.createBundle(name));
    } catch {
      // 적은 이름은 지우지 않는다(다시 누르면 된다).
      setFailed(true);
      return false;
    }
  }

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: screenTop(insets.top) }]} behavior="padding">
      <View style={styles.header}>
        <Text style={[type.title, styles.primary]} accessibilityRole="header">
          묶음
        </Text>
      </View>
      <ScrollView style={styles.flex} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
        {bundles === 'unavailable' ? (
          <Said>
            <Text style={[type.body, styles.secondary]}>연결되면 묶음을 보여 드릴게요.</Text>
          </Said>
        ) : bundles ? (
          <Said wide>
            {list.length ? (
              <>
                <Text style={[type.bodyStrong, styles.primary]}>{brief.main}</Text>
                {brief.rest ? <Text style={[type.caption, styles.secondary]}>{brief.rest}</Text> : null}
              </>
            ) : (
              <>
                <Text style={[type.bodyStrong, styles.primary]}>한 가지 일에 쓸 자료를 한 방에 모아요</Text>
                <Text style={[type.caption, styles.secondary]}>
                  여행·선물·이사처럼 목적마다 방을 만들면, 그 안에서 하나씩 챙기고 끝낼 수 있어요. 아래에 이름을 적어 주세요.
                </Text>
              </>
            )}
          </Said>
        ) : null}
        {questions.map((row) => (
          <Said key={row.key} wide>
            <Text style={[type.label, styles.info]}>방을 하나 만들까요?</Text>
            <Text style={[type.bodyStrong, styles.primary]}>{row.title}</Text>
            <Text style={[type.caption, styles.secondary]}>{row.detail}. 답하시기 전에는 만들지 않아요.</Text>
            <Replies>
              <Reply label="보고 정하기" onPress={row.onPress} />
            </Replies>
          </Said>
        ))}
        <AutoFileReport />
        {active.length > 0 && <Rooms rows={active} onOpen={open} />}
        {finished.length > 0 && (
          <View style={styles.block}>
            <Text style={[type.label, styles.muted]} accessibilityRole="header">
              끝낸 묶음 · {finished.length}
            </Text>
            <Rooms rows={finished} onOpen={open} />
          </View>
        )}
      </ScrollView>
      {bundles !== 'unavailable' && (
        <TalkDock
          placeholder="새 묶음 이름 (예: 제주 여행)"
          action="만들기"
          label="새 묶음 이름 적기"
          onSubmit={create}
          above={
            failed ? (
              <Text style={[type.caption, styles.danger]} accessibilityLiveRegion="polite">
                묶음을 만들지 못했어요. 적은 이름은 그대로 두었어요.
              </Text>
            ) : undefined
          }
        />
      )}
    </KeyboardAvoidingView>
  );
}

const TONE = { info: 'info', plain: 'secondary', muted: 'muted' } as const;

/** 방 목록: 그림 · 이름과 에이전트의 마지막 말 · 마지막으로 담은 때와 답을 기다리는 수 */
export function Rooms({ rows, onOpen, square }: { rows: RoomRow[]; onOpen: (id: string) => void; /** 그림을 폴더처럼 네모로 둔다 */ square?: boolean }) {
  return (
    <View style={styles.rooms}>
      {rows.map(({ bundle, line, unread, finishedAt }, i) => {
        const at = finishedAt ?? bundle.lastAddedAt ?? bundle.lastOpenedAt;
        return (
          <View key={bundle.id}>
            {i > 0 && <View style={styles.divider} />}
            <Pressable
              style={[styles.room, !!finishedAt && styles.held]}
              onPress={() => onOpen(bundle.id)}
              accessibilityRole="button"
              accessibilityLabel={`${bundle.name}, ${line.text}${unread ? `, 답을 기다리는 것 ${unread}개` : ''}`}
            >
              <View style={[styles.face, square && styles.square]}>
                <Text style={type.heading}>{bundleEmoji(bundle.name)}</Text>
              </View>
              <View style={styles.body}>
                <View style={styles.top}>
                  <Text style={[type.bodyStrong, styles.primary, styles.shrink]} numberOfLines={1}>
                    {bundle.name}
                  </Text>
                  <Text style={[type.caption, styles.muted]}>{bundle.materialCount}</Text>
                  <View style={styles.flex} />
                  {at ? <Text style={[type.caption, styles.muted]}>{relativeDay(at)}</Text> : null}
                </View>
                <View style={styles.top}>
                  <Text style={[type.caption, styles[TONE[line.tone]], styles.flex]} numberOfLines={1}>
                    {line.text}
                  </Text>
                  {unread > 0 && (
                    <View style={styles.unread}>
                      <Text style={[type.caption, styles.onAction]}>{unread}</Text>
                    </View>
                  )}
                </View>
              </View>
            </Pressable>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  onAction: { color: colors.textOnAction },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.s16, paddingBottom: space.s10 },
  thread: { paddingHorizontal: space.s16, paddingVertical: space.s12, gap: space.s14 },
  block: { gap: space.s8 },
  rooms: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  room: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  held: { opacity: heldOpacity },
  face: {
    width: size.optionIcon,
    height: size.optionIcon,
    borderRadius: radius.pill,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  square: { borderRadius: radius.control },
  body: { flex: 1, gap: space.s2 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  unread: {
    minWidth: size.check,
    height: size.check,
    borderRadius: radius.pill,
    backgroundColor: colors.actionPrimary,
    paddingHorizontal: space.s6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
