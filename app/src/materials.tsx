import Ionicons from '@expo/vector-icons/Ionicons';
import { useNetworkState } from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { isOnline, store } from './core/expo';
import type { ImageRef, Kind, LocalMaterial, ServerMaterial } from './core/store';
import { colors } from './ui';

export type Card = { id: string; kind: Kind; savedAt: string; preview: string; badge: string; image?: ImageRef };

/** 기기에만 있는 자료의 배지. 전송 상태와 대기 사유로 정한다. */
export function badgeFor(m: LocalMaterial) {
  if (m.originalLost) return '원본 손실';
  if (m.transferState === 'sending') return '보내는 중';
  switch (m.waitReason) {
    case 'waiting_network':
      return '기기에 보관 · 연결되면 보내요';
    case 'waiting_wifi':
      return 'Wi-Fi 연결을 기다려요';
    case 'waiting_server_space':
      return '서버 공간을 기다려요';
    case 'failed_retryable':
      return '보내지 못했어요 · 다시 시도';
    default:
      return '기기에 저장됨';
  }
}

export const useOnline = () => isOnline(useNetworkState());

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
          .map((m) => ({ id: m.id, kind: m.kind, savedAt: m.savedAt, preview: m.preview, badge: badgeFor(m), image: m.image })),
        ...server.map((m) => ({
          id: m.id,
          kind: m.kind,
          savedAt: m.savedAt,
          preview: m.preview ?? '',
          badge: '저장됨 · 정리 중',
          image: m.thumbnail,
        })),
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

/** 홈·보관함 상단 오프라인 띠 */
export function OfflineBanner() {
  if (useOnline()) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={16} color={colors.text} />
      <Text style={styles.bannerText}>오프라인이에요. 저장한 자료는 연결되면 보내요.</Text>
    </View>
  );
}

/** 검색 자리. 오프라인에서는 흐리게 두고 이유를 보여 준다. */
export function SearchBar() {
  const online = useOnline();
  return (
    <View style={!online && styles.dimmed} accessibilityState={{ disabled: true }}>
      {/* 검색 동작은 #54에서 붙인다. */}
      <View style={styles.search}>
        <Ionicons name="search-outline" size={18} color={colors.muted} />
        <Text style={styles.searchText}>기억나는 단어로 찾기</Text>
      </View>
      {!online && <Text style={styles.searchHint}>연결되면 쓸 수 있어요</Text>}
    </View>
  );
}

const FALLBACK_TITLE: Record<Kind, string> = { text: '텍스트 메모', link: '링크', image: '사진' };

export function MaterialCard({ card }: { card: Card }) {
  const title = card.preview.split('\n')[0] || FALLBACK_TITLE[card.kind];
  return (
    <Pressable
      style={styles.card}
      onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
      accessibilityRole="button"
    >
      {card.image && <Image source={card.image} style={styles.thumb} accessibilityIgnoresInvertColors />}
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
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.notice,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  bannerText: { fontSize: 13, color: colors.text, flex: 1 },
  dimmed: { opacity: 0.45 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  searchText: { fontSize: 15, color: colors.muted },
  searchHint: { fontSize: 13, color: colors.muted, marginTop: 6 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { fontSize: 16, fontWeight: '600', color: colors.text, lineHeight: 22 },
  thumb: { width: '100%', aspectRatio: 4 / 3, borderRadius: 8, backgroundColor: colors.border },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badge: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.primary,
    backgroundColor: '#E8ECFC',
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
    flexShrink: 1,
  },
  meta: { fontSize: 12, color: colors.muted },
});
