import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BundleRow, NameForm, freshSuggestions, useBundles, useSuggestions } from '../../bundles';
import { store } from '../../core/expo';
import { colors } from '../../ui';

/** 묶음 탭(Figma M1): 빈 묶음을 포함한 묶음 목록(마지막 열람순), 이름만으로 새 묶음, 제안 모음 진입 */
export default function Collections() {
  const bundles = useBundles();
  const suggestions = useSuggestions();
  const ready = suggestions && suggestions !== 'unavailable' ? suggestions : null;
  const fresh = ready ? freshSuggestions(ready) : { count: 0, line: '' };
  const deferred = ready?.questions.filter((q) => q.status !== 'shown').length ?? 0;
  const [creating, setCreating] = useState(false);
  const open = (id: string) => router.push({ pathname: '/bundle/[id]', params: { id } });

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Text style={styles.title}>묶음</Text>
          {!creating && (
            <Pressable onPress={() => setCreating(true)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.action}>＋ 새 묶음</Text>
            </Pressable>
          )}
        </View>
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
        <Pressable style={styles.suggestions} onPress={() => router.push('/suggestions')} accessibilityRole="button">
          <Text style={styles.suggestionsTitle}>
            묶음 제안{fresh.count ? ` ${fresh.count}` : ''}
            {deferred ? ` · 보류·검토 중 ${deferred}` : ''}
          </Text>
          <Text style={styles.suggestionsBody}>
            {fresh.line || '비슷한 자료가 모이면 여기에서 묶음을 제안해 드릴게요.'}
          </Text>
        </Pressable>
        {bundles === 'unavailable' ? (
          <Text style={styles.empty}>연결되면 묶음을 볼 수 있어요.</Text>
        ) : bundles?.length === 0 ? (
          <Text style={styles.empty}>{'아직 묶음이 없어요.\n‘＋ 새 묶음’으로 이름만 정해 만들어 보세요.'}</Text>
        ) : (
          bundles?.map((b) => <BundleRow key={b.id} bundle={b} onPress={() => open(b.id)} />)
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 6 },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  action: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  suggestions: { backgroundColor: colors.statusInfoBg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  suggestionsTitle: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  suggestionsBody: { fontSize: 13, color: colors.textPrimary, lineHeight: 19 },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginTop: 80 },
});
