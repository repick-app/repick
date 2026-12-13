import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BundleBoard } from '../../bundleBoard';
import { BundleShowcase } from '../../bundleShowcase';
import { BundleRow, NameForm, freshSuggestions, useBundles, useSuggestions } from '../../bundles';
import { store } from '../../core/expo';
import { objectParticle } from '../../core/korean';
import type { SuggestionList } from '../../core/store';
import { features } from '../../features';
import { useFixture } from '../../fixture';
import { BackToHome } from '../../homeShelves';
import { LibrarySwitch } from '../../librarySwitch';
import { TalkBundles } from '../../talkBundles';
import { MemoFolders } from '../../memoFolders';
import { TodoBoard } from '../../todoBoard';
import { colors, radius, screenTop, space, type } from '../../ui';

/** 제안 상자의 한 줄씩(Figma M1 52:534·52:535): 새 목적 질문, 추가 후보가 있는 묶음 */
function suggestionLines(list: SuggestionList) {
  return [
    ...list.questions
      .filter((q) => q.status === 'shown')
      .map(
        (q) =>
          `· ${q.clues.map((c) => c.name).join(' ')} 자료가 ${q.materialCount}개 모였어요. ${q.purpose}${objectParticle(q.purpose)} 준비하고 있나요?`,
      ),
    ...list.additions.map((a) => `· ‘${a.bundleName}’에 넣을 만한 새 자료 ${a.count}개`),
  ];
}

/**
 * 묶음 방 목록(features.talkBundles): 묶음 탭은 묶음마다 방이 있는 대화방 목록이다(talkBundles.tsx).
 * 디자인 확인 화면·한 화면에서는 원래 묶음 탭을 그린다.
 */
export default function Collections() {
  const fixture = useFixture();
  if (features.talkBundles && !fixture && !features.oneScreen) return <TalkBundles />;
  // 할 일(features.todoTab): 묶음 탭은 맡긴 메모로 저절로 만들어지는 챙길 것 목록이다(todoBoard.tsx). 묶음은 그 안의 ‘묶음’ 칩에 있다.
  if (features.todoTab && !fixture && !features.oneScreen) return <TodoBoard />;
  // 묶음 보드(features.bundleBoard): 묶음 탭은 남은 일 요약 → 지금 챙길 것 → 표지가 있는 묶음 카드다(bundleBoard.tsx).
  if (features.bundleBoard && !fixture && !features.oneScreen) return <BundleBoard />;
  // 묶음 폴더(features.memoFolders): 묶음 탭은 메모 앱의 폴더 목록이다(memoFolders.tsx).
  if (features.memoFolders && !fixture && !features.oneScreen) return <MemoFolders />;
  return <ClassicCollections />;
}

/** 묶음 탭(Figma M1): 빈 묶음을 포함한 묶음 목록(마지막 열람순), 이름만으로 새 묶음, 제안 모음 진입 */
function ClassicCollections() {
  const insets = useSafeAreaInsets();
  const bundles = useBundles();
  const suggestions = useSuggestions();
  const ready = suggestions && suggestions !== 'unavailable' ? suggestions : null;
  const fresh = ready ? freshSuggestions(ready) : { count: 0, line: '' };
  const lines = ready ? suggestionLines(ready) : [];
  const deferred = ready?.questions.filter((q) => q.status !== 'shown').length ?? 0;
  const [creating, setCreating] = useState(false);
  const open = (id: string) => router.push({ pathname: '/bundle/[id]', params: { id } });

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
      keyboardShouldPersistTaps="handled"
    >
      {features.oneScreen && <BackToHome />}
      <View style={styles.row}>
        <Text style={[features.unifiedHeads ? type.title : type.heading, styles.title]} accessibilityRole="header">
          묶음
        </Text>
        {!creating && (
          <Pressable onPress={() => setCreating(true)} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.link]}>＋ 새 묶음</Text>
          </Pressable>
        )}
      </View>
      <LibrarySwitch current="collections" />
      {creating && (
        <NameForm
          label="새 묶음"
          submit="만들기"
          failedText="묶음을 만들지 못했어요. 입력한 이름은 그대로 두었어요."
          onSubmit={async (name) => {
            await store.createBundle(name);
            setCreating(false);
          }}
          onCancel={() => setCreating(false)}
        />
      )}
      {/* 겹치는 기능 줄이기(features.lean): 묶음 제안은 홈의 AI 제안 카드 한 곳에서 본다. */}
      {!(features.lean && features.aiCard && !features.separate) && !features.bundleShowcase && (
      <Pressable
        style={styles.suggestions}
        onPress={() => router.push('/suggestions')}
        accessibilityRole="button"
        // 접근성 이름은 시안 문구 이전(dev) 그대로: 제목·보류 수·첫 제안 한 줄
        accessibilityLabel={`묶음 제안${fresh.count ? ` ${fresh.count}` : ''}${deferred ? ` · 보류·검토 중 ${deferred}` : ''}, ${fresh.line || '비슷한 자료가 모이면 여기에서 묶음을 제안해 드릴게요.'}`}
      >
        <View style={styles.row}>
          <Text style={[type.label, styles.suggestionsTitle]}>묶음 제안{fresh.count ? ` ${fresh.count}` : ''}</Text>
          <Text style={[type.label, styles.link]}>모두 보기</Text>
        </View>
        {(lines.length ? lines : ['비슷한 자료가 모이면 여기에서 묶음을 제안해 드릴게요.']).map((line) => (
          <Text key={line} style={[type.body, styles.text]}>
            {line}
          </Text>
        ))}
      </Pressable>
      )}
      {bundles === 'unavailable' ? (
        <Text style={[type.body, styles.empty]}>연결되면 묶음을 볼 수 있어요.</Text>
      ) : features.bundleShowcase && bundles ? (
        // 묶음 쇼케이스: 타일로 보인다. 묶음 제안은 기능을 나눴을 때(separate) 또는 홈에 제안 카드가 없을 때 이 탭에서 보인다.
        <BundleShowcase
          bundles={bundles}
          suggestions={features.separate || !features.aiCard ? ready : null}
          onOpen={open}
          onCreate={() => setCreating(true)}
        />
      ) : bundles?.length === 0 ? (
        <Text style={[type.body, styles.empty]}>{'아직 묶음이 없어요.\n‘＋ 새 묶음’으로 이름만 정해 만들어 보세요.'}</Text>
      ) : (
        <View style={styles.list}>
          {bundles?.map((b) => <BundleRow key={b.id} bundle={b} onPress={() => open(b.id)} />)}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 160, gap: space.s16 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  link: { color: colors.actionPrimary },
  text: { color: colors.textPrimary },
  suggestions: {
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    gap: space.s8,
  },
  suggestionsTitle: { flex: 1, color: colors.statusInfoText },
  list: { gap: space.s10 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 80 },
});
