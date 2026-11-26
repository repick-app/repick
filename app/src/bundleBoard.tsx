import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { Cover, Meter } from './boardParts';
import { planOf } from './bundlePlan';
import { NameForm } from './bundles';
import { bundleHeadline } from './core/bundleBoard';
import { checkKey, doneLabel } from './core/bundlePlan';
import { bundleEmoji } from './core/categories';
import { relativeDay } from './core/days';
import { store } from './core/expo';
import { Icon } from './icons';
import { type Card, cardTitle } from './materials';
import { Rooms, useBundleRows } from './talkBundles';
import { colors, radius, screenTop, size, space, type } from './ui';

/** ‘지금 챙길 것’에 놓는 줄 수(묶음마다 하나씩) */
const NEXT = 3;
const TONE = { info: 'info', plain: 'secondary', muted: 'muted' } as const;
const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/**
 * 기능 ‘묶음 보드’(features.bundleBoard): 묶음 탭을 남은 일 요약 → 지금 챙길 것 → 표지가 있는 묶음 카드의 보드로 바꾼다.
 * 토스 앱의 화면 구성(먼저 할 일을 맨 위에, 수에는 뜻을 붙이고, 무엇을 하는 버튼인지 드러나는 말)과
 * mymind의 스페이스(안에 든 것의 사진이 표지)를 따랐다.
 * - 요약: 챙길 것이 몇 개 남았는지 먼저 말하고, 묶음과 메모 수를 그 아래에 적는다.
 * - 지금 챙길 것: 쓰고 있는 묶음마다 다음에 챙길 것 하나씩. 앞의 ○를 누르면 챙긴 것으로 표시하고 그 묶음의 다음 것이 올라온다.
 * - 묶음 카드: 표지(담긴 메모의 사진) · 이름과 담긴 수 · 진행 막대 · 지금 상태 한 줄. 넣을 만한 새 자료가 있으면 수가 붙는다.
 * - ‘＋ 새 묶음’으로 이름만 정해 만든다. 새 묶음 제안은 한 줄로 알린다. 끝낸 묶음은 아래에 작게 모인다.
 * 챙긴 표시와 끝낸 시각은 이 기기에 저장된 값이다(묶음 쓰기·묶음 끝내기와 같다).
 */
export function BundleBoard() {
  const insets = useSafeAreaInsets();
  const { bundles, ready, active, finished, states, members, checks } = useBundleRows();
  const [creating, setCreating] = useState(false);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );
  const questions = suggestionRows(null, ready).filter((row) => row.key.startsWith('q:'));
  const open = (id: string) => router.push({ pathname: '/bundle/[id]', params: { id } });
  const head = bundleHeadline(states);
  const count = active.length + finished.length;

  const boards = active.map((row) => {
    const inside = members.get(row.bundle.id) ?? [];
    return { ...row, inside, plan: planOf(inside, checks.isDone) };
  });
  // 지금 챙길 것: 묶음마다 아직 챙기지 않은 것 가운데 맨 앞의 하나
  const nexts = boards.flatMap((board) => (board.plan.order.left[0] ? [{ card: board.plan.order.left[0], bundle: board.bundle }] : [])).slice(0, NEXT);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]} keyboardShouldPersistTaps="handled">
      <View style={styles.header}>
        <Text style={[type.title, styles.primary, styles.flex]} accessibilityRole="header">
          묶음
        </Text>
        {bundles !== 'unavailable' && !creating && (
          <Pressable onPress={() => setCreating(true)} accessibilityRole="button" accessibilityLabel="새 묶음 만들기" hitSlop={8}>
            <Text style={[type.label, styles.action]}>＋ 새 묶음</Text>
          </Pressable>
        )}
      </View>
      {creating && (
        <NameForm
          label="새 묶음"
          submit="만들기"
          failedText="묶음을 만들지 못했어요. 입력한 이름은 그대로 두었어요."
          onSubmit={async (name) => {
            const id = await store.createBundle(name);
            setCreating(false);
            open(id);
          }}
          onCancel={() => setCreating(false)}
        />
      )}
      {bundles === 'unavailable' ? (
        <Text style={[type.body, styles.muted, styles.empty]}>연결되면 묶음을 볼 수 있어요.</Text>
      ) : bundles && !count ? (
        !creating && (
          <View style={styles.none}>
            <Text style={[type.heading, styles.primary]}>목적별로 모아 두는 곳이에요</Text>
            <Text style={[type.body, styles.secondary, styles.center]}>
              여행·선물·이사처럼 한 가지 일에 쓸 메모를 한 묶음에 담아요. 이름만 정하면 바로 만들 수 있어요.
            </Text>
            <Pressable onPress={() => setCreating(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={[type.label, styles.action]}>＋ 새 묶음 만들기</Text>
            </Pressable>
          </View>
        )
      ) : (
        <>
          {head.title ? (
            <View style={styles.summary} accessibilityLiveRegion="polite">
              <Text style={[type.title, styles.primary]}>{head.title}</Text>
              {head.line ? <Text style={[type.body, styles.secondary]}>{head.line}</Text> : null}
            </View>
          ) : null}
          {questions.map((row) => (
            <Pressable key={row.key} style={styles.asked} onPress={row.onPress} accessibilityRole="button" accessibilityLabel={`${row.title}, 보고 정하기`}>
              <Text style={[type.label, styles.info, styles.flex]} numberOfLines={2}>
                {row.title}
              </Text>
              <Text style={[type.label, styles.info]}>보고 정하기</Text>
              <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
            </Pressable>
          ))}
          <AutoFileReport />
          {nexts.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.heading, styles.primary]} accessibilityRole="header">
                지금 챙길 것
              </Text>
              <View style={styles.rows}>
                {nexts.map(({ card, bundle }, i) => (
                  <View key={card.id}>
                    {i > 0 && <View style={styles.divider} />}
                    <View style={styles.next}>
                      <Pressable
                        style={styles.check}
                        onPress={() => checks.toggle(checkKey(card))}
                        hitSlop={10}
                        accessibilityRole="checkbox"
                        accessibilityState={{ checked: false }}
                        accessibilityLabel={`${nameOf(card)} ${doneLabel(card.targetType)}`}
                      />
                      <Pressable
                        style={styles.nextBody}
                        onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
                        accessibilityRole="button"
                        accessibilityLabel={`${nameOf(card)}, ${bundle.name} 묶음`}
                      >
                        <View style={styles.flex}>
                          <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                            {nameOf(card)}
                          </Text>
                          <Text style={[type.caption, styles.muted]} numberOfLines={1}>
                            {[bundle.name, card.targetKind, card.region].filter(Boolean).join(' · ')}
                          </Text>
                        </View>
                        <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
              <Text style={[type.caption, styles.muted]}>묶음마다 다음 것 하나씩이에요. ○를 누르면 표시하고 그다음 것이 올라와요.</Text>
            </View>
          )}
          {boards.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.heading, styles.primary]} accessibilityRole="header">
                쓰고 있는 묶음 · {boards.length}
              </Text>
              {boards.map(({ bundle, line, unread, inside, plan }) => {
                const at = bundle.lastAddedAt ?? bundle.lastOpenedAt;
                const { done, total } = plan.counts;
                return (
                  <Pressable
                    key={bundle.id}
                    style={styles.board}
                    onPress={() => open(bundle.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${bundle.name}, 메모 ${bundle.materialCount}개, ${line.text}${unread ? `, 넣을 만한 새 자료 ${unread}개` : ''}`}
                  >
                    <Cover cards={inside} empty={<Text style={type.title}>{bundleEmoji(bundle.name)}</Text>} />
                    <View style={styles.boardBody}>
                      <View style={styles.top}>
                        <Text style={[type.heading, styles.primary, styles.shrink]} numberOfLines={1}>
                          {bundleEmoji(bundle.name)} {bundle.name}
                        </Text>
                        <Text style={[type.caption, styles.muted]}>메모 {bundle.materialCount}개</Text>
                        <View style={styles.flex} />
                        {unread > 0 && (
                          <View style={styles.unread}>
                            <Text style={[type.caption, styles.info]}>새 자료 {unread}</Text>
                          </View>
                        )}
                      </View>
                      {total > 0 && (
                        <View style={styles.top}>
                          <View style={styles.flex}>
                            <Meter done={done} total={total} />
                          </View>
                          <Text style={[type.label, styles.secondary]}>
                            {done} / {total}
                          </Text>
                        </View>
                      )}
                      <View style={styles.top}>
                        <Text style={[type.caption, styles[TONE[line.tone]], styles.flex]} numberOfLines={2}>
                          {line.text}
                        </Text>
                        {at ? <Text style={[type.caption, styles.muted]}>{relativeDay(at)}</Text> : null}
                      </View>
                    </View>
                  </Pressable>
                );
              })}
            </View>
          )}
          {finished.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.label, styles.muted]} accessibilityRole="header">
                끝낸 묶음 · {finished.length}
              </Text>
              <Rooms rows={finished} onOpen={open} square />
            </View>
          )}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  center: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  summary: { gap: space.s4, paddingVertical: space.s4 },
  asked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  block: { gap: space.s8 },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s16, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  next: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s14 },
  nextBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  check: {
    width: size.check,
    height: size.check,
    borderRadius: radius.radio,
    backgroundColor: colors.bgPage,
    borderWidth: size.checkBorder,
    borderColor: colors.borderSubtle,
  },
  board: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, overflow: 'hidden' },
  boardBody: { padding: space.s16, gap: space.s10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  unread: { backgroundColor: colors.statusInfoBg, borderRadius: radius.badge, paddingHorizontal: space.s6, paddingVertical: space.s2 },
  none: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s24, gap: space.s8, alignItems: 'center' },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
