import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import type { ServerMaterial } from './core/store';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import { colors } from './ui';

export type Card = { id: string; savedAt: string; preview: string; badge: string };

/** 아직 기기에만 있는 자료와 서버 보관함 자료를 합쳐 최근 저장순으로 돌려준다. */
export function useMaterials() {
  const [cards, setCards] = useState<Card[]>([]);
  // 서버 목록을 못 받으면(오프라인 등) 마지막으로 받은 목록을 그대로 보여 준다.
  const lastServerList = useRef<ServerMaterial[]>([]);
  const refresh = useCallback(async () => {
    const [pending, server] = await Promise.all([
      store.pending(),
      store.serverList().then(
        (list) => (lastServerList.current = list),
        () => lastServerList.current,
      ),
    ]);
    const onServer = new Set(server.map((m) => m.id));
    setCards(
      [
        ...pending
          .filter((m) => !onServer.has(m.id))
          .map((m) => ({
            id: m.id,
            savedAt: m.savedAt,
            preview: m.preview,
            badge: m.originalLost ? '원본 손실' : m.transferState === 'sending' ? '보내는 중' : '기기에 저장됨',
          })),
        ...server.map((m) => ({ id: m.id, savedAt: m.savedAt, preview: m.preview ?? '', badge: '저장됨 · 정리 중' })),
      ].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)),
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      void refresh();
      return store.subscribe(() => void refresh());
    }, [refresh]),
  );
  return cards;
}

export function MaterialCard({ card }: { card: Card }) {
  const title = card.preview.split('\n')[0] || '텍스트 메모';
  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
      accessibilityRole="button"
    >
      <Text style={styles.title} numberOfLines={2}>
        {title}
      </Text>
      <View style={styles.row}>
        <Text style={styles.badge}>{card.badge}</Text>
        <Text style={styles.meta}>{new Date(card.savedAt).toLocaleString()}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '600', color: colors.text, lineHeight: 22 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: '#E8ECFC',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  meta: { fontSize: 12, color: colors.muted },
});
