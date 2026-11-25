import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { NameForm } from './bundles';
import { bundleBriefText } from './core/bundleBrief';
import { store } from './core/expo';
import { Icon } from './icons';
import { Rooms, useBundleRows } from './talkBundles';
import { colors, radius, screenTop, size, space, type } from './ui';

/**
 * 기능 ‘묶음 폴더’(features.memoFolders): 묶음 탭을 메모 앱의 폴더 목록으로 바꾼다(애플 메모의 폴더 목록, Raindrop의 컬렉션을 따랐다).
 * - 묶음 하나가 폴더 한 줄이다: 그림 · 이름과 담긴 수 · 지금 상태 한 줄(어디까지 챙겼는지, 넣을 만한 새 자료가 있는지) · 마지막으로 담은 때.
 *   넣을 만한 새 자료가 있는 폴더에는 수가 붙는다. 끝낸 묶음은 아래에 흐리게 모인다.
 * - ‘＋ 새 묶음’으로 이름만 정해 만든다. 새 묶음 제안은 목록 위 한 줄로 알린다(답해야만 만들어진다).
 * - 폴더를 열면 묶음 상세(챙길 것 목록)다.
 * 스마트 폴더(보관함)는 조건으로 저절로 모이고, 묶음은 내가 목적을 정해 담는 폴더다.
 */
export function MemoFolders() {
  const insets = useSafeAreaInsets();
  const { bundles, ready, active, finished, states } = useBundleRows();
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
  const brief = bundleBriefText(states);
  const count = active.length + finished.length;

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
      {brief ? <Text style={[type.caption, styles.secondary]}>{brief}</Text> : null}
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
      {bundles === 'unavailable' ? (
        <Text style={[type.body, styles.muted, styles.empty]}>연결되면 묶음을 볼 수 있어요.</Text>
      ) : bundles && !count ? (
        !creating && (
          <View style={styles.none}>
            <Text style={[type.heading, styles.primary]}>목적별로 모아 두는 폴더예요</Text>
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
          {active.length > 0 && <Rooms rows={active} onOpen={open} square />}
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
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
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
  none: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s24, gap: space.s8, alignItems: 'center' },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
