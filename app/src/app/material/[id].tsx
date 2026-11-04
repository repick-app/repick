import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import { colors } from '../../ui';

export default function MaterialDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [text, setText] = useState<string | null | undefined>(undefined);

  useEffect(() => {
    store.readOriginalText(id).then(setText, () => setText(null));
  }, [id]);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>뒤로</Text>
        </Pressable>
        <Text style={styles.section}>원본 텍스트</Text>
        <Text style={styles.body} selectable>
          {text === undefined ? '불러오는 중…' : (text ?? '원본을 불러오지 못했어요.')}
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14 },
  link: { fontSize: 16, fontWeight: '600', color: colors.primary },
  section: { fontSize: 15, fontWeight: '700', color: colors.muted, marginTop: 8 },
  body: {
    fontSize: 16,
    lineHeight: 26,
    color: colors.text,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
});
