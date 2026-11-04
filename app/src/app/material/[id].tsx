import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { Detail } from '../../core/store';
import { colors } from '../../ui';

export default function MaterialDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);

  useEffect(() => {
    let current = true;
    store.detail(id).then(
      (value) => current && setDetail(value),
      () => current && setDetail({ source: 'unavailable' }),
    );
    return () => {
      current = false;
    };
  }, [id]);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>뒤로</Text>
        </Pressable>
        {!detail ? (
          <Text style={styles.muted}>불러오는 중…</Text>
        ) : detail.source === 'unavailable' ? (
          <Text style={styles.muted}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            {detail.source === 'recent' && <Text style={styles.notice}>최근 본 사본이에요 · 읽기 전용</Text>}
            <Text style={styles.title}>{detail.snapshot.title}</Text>
            <Text style={styles.section}>원본 텍스트</Text>
            <Text style={styles.body} selectable>
              {detail.snapshot.text}
            </Text>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14 },
  link: { fontSize: 16, fontWeight: '600', color: colors.primary },
  muted: { fontSize: 15, color: colors.muted, marginTop: 40, textAlign: 'center' },
  notice: { fontSize: 13, color: colors.muted },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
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
