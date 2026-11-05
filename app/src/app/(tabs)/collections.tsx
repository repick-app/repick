import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BundleRow, NameForm, useBundles } from '../../bundles';
import { store } from '../../core/expo';
import { colors } from '../../ui';

/** 묶음 탭(Figma M1): 빈 묶음을 포함한 묶음 목록(마지막 열람순), 이름만으로 새 묶음, 제안 모음 자리 */
export default function Collections() {
  const bundles = useBundles();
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
        {/* 제안 모음 진입 자리. 제안은 #62에서 채운다. */}
        <View style={styles.suggestions}>
          <Text style={styles.suggestionsTitle}>묶음 제안</Text>
          <Text style={styles.suggestionsBody}>비슷한 자료가 모이면 여기에서 묶음을 제안해 드릴게요.</Text>
        </View>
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
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 6 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  action: { fontSize: 13, fontWeight: '500', color: colors.primary },
  suggestions: { backgroundColor: colors.primarySoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  suggestionsTitle: { fontSize: 13, fontWeight: '500', color: colors.primary },
  suggestionsBody: { fontSize: 13, color: colors.text, lineHeight: 19 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22, marginTop: 80 },
});
