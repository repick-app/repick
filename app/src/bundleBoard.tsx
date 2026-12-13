import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { Meter } from './boardParts';
import { planOf } from './bundlePlan';
import { NameForm } from './bundles';
import { bundleHeadline } from './core/bundleBoard';
import { progressText } from './core/bundlePlan';
import { bundleEmoji } from './core/categories';
import { store } from './core/expo';
import { features } from './features';
import { Icon } from './icons';
import { cardTitle } from './materials';
import { Rooms, useBundleRows } from './talkBundles';
import { colors, radius, screenTop, size, space, type } from './ui';

const TONE = { info: 'info', plain: 'secondary', muted: 'muted' } as const;
/** 묶음 카드에 적는 담긴 것 이름 수 */
const NAMES = 3;

/**
 * 기능 ‘묶음 보드’(features.bundleBoard): 묶음 탭을 남은 일 한 줄 → 묶음 카드로 줄여 보인다.
 * 토스 앱의 화면 구성(지금 남은 일을 한 문장으로 먼저 말하고, 카드에는 꼭 필요한 것만)을 따랐다.
 * - 요약: 챙길 것이 몇 개 남았는지 한 줄, 묶음과 메모 수 한 줄.
 * - 묶음 카드: 이름 · 챙긴 것 / 챙길 것 · 진행 막대 · 지금 상태 한 줄(다음에 챙길 것, 넣을 만한 새 자료, 끝내도 되는지).
 *   챙길 것이 없는 묶음은 담긴 수만 적는다. 카드를 누르면 묶음 상세다.
 * - ‘＋ 새 묶음’으로 이름만 정해 만든다. 새 묶음 제안은 한 줄로 알린다. 끝낸 묶음은 아래에 작게 모인다.
 * 챙긴 표시와 끝낸 시각은 이 기기에 저장된 값이다(묶음 쓰기·묶음 끝내기와 같다).
 *
 * 담긴 것이 보이는 묶음(features.bundlePlain): 요약 문장을 빼고 제목 아래 한 줄이 이 탭이 무엇인지 말한다.
 * 카드에는 이름 · 메모 수 · 담긴 것 이름 · 진행(챙길 것이 있을 때) · 넣을 만한 새 메모(있을 때)를 적는다.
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

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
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
        {/* 담긴 것이 보이는 묶음(features.bundlePlain): 이 탭이 무엇인지 한 줄로 말한다(묶음이 없으면 아래 빈 화면이 말한다). */}
        {features.bundlePlain && count > 0 && <Text style={[type.body, styles.secondary]}>여행·선물처럼 한 가지 일에 쓸 메모를 내가 묶어 둔 곳이에요.</Text>}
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
          {features.bundlePlain ? null : head.title ? (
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
          {active.length > 0 && (
            <View style={styles.block}>
              {active.map(({ bundle, line, unread }) => {
                const inside = members.get(bundle.id) ?? [];
                const plan = planOf(inside, checks.isDone);
                const { done, total } = plan.counts;
                if (features.bundlePlain) {
                  // 담긴 것 이름 몇 개. 같은 대상의 메모 여러 개는 이름 하나로 적는다.
                  const names = [...new Set(inside.map((c) => c.targets || cardTitle(c.preview, c.kind)))];
                  const progress = progressText(plan.counts, plan.kind);
                  return (
                    <Pressable
                      key={bundle.id}
                      style={styles.board}
                      onPress={() => open(bundle.id)}
                      accessibilityRole="button"
                      accessibilityLabel={`${bundle.name}, 메모 ${bundle.materialCount}개, ${line.text}`}
                    >
                      <View style={styles.top}>
                        <Text style={[type.heading, styles.primary, styles.flex]} numberOfLines={1}>
                          {bundleEmoji(bundle.name)} {bundle.name}
                        </Text>
                        <Text style={[type.label, styles.muted]}>메모 {bundle.materialCount}개</Text>
                      </View>
                      <Text style={[type.body, bundle.materialCount ? styles.secondary : styles.muted]} numberOfLines={1}>
                        {names.length
                          ? `${names.slice(0, NAMES).join(' · ')}${names.length > NAMES ? ` 외 ${names.length - NAMES}` : ''}`
                          : bundle.materialCount
                            ? `메모 ${bundle.materialCount}개가 담겨 있어요`
                            : '아직 담은 메모가 없어요'}
                      </Text>
                      {total > 0 && (
                        <View style={styles.progress}>
                          <Meter done={done} total={total} />
                          <Text style={[type.caption, styles.muted]}>
                            {progress}
                            {done >= total ? ' · 끝내셔도 돼요' : ''}
                          </Text>
                        </View>
                      )}
                      {unread > 0 && <Text style={[type.caption, styles.info]}>넣을 만한 새 메모 {unread}개가 있어요</Text>}
                    </Pressable>
                  );
                }
                return (
                  <Pressable
                    key={bundle.id}
                    style={styles.board}
                    onPress={() => open(bundle.id)}
                    accessibilityRole="button"
                    accessibilityLabel={`${bundle.name}, 메모 ${bundle.materialCount}개, ${line.text}`}
                  >
                    <View style={styles.top}>
                      <Text style={[type.heading, styles.primary, styles.flex]} numberOfLines={1}>
                        {bundleEmoji(bundle.name)} {bundle.name}
                      </Text>
                      <Text style={[type.label, styles.muted]}>{total > 0 ? `${done} / ${total}` : `메모 ${bundle.materialCount}개`}</Text>
                    </View>
                    {total > 0 && <Meter done={done} total={total} />}
                    <Text style={[type.caption, styles[TONE[line.tone]]]} numberOfLines={2}>
                      {line.text}
                    </Text>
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
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  center: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s20 },
  head: { gap: space.s4 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  summary: { gap: space.s4 },
  asked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  block: { gap: space.s10 },
  board: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s16, gap: space.s10 },
  top: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  progress: { gap: space.s6 },
  none: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s24, gap: space.s8, alignItems: 'center' },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
