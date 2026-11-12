import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import type { LocalMaterial } from '../core/store';
import { badgeFor } from '../materials';
import { colors } from '../ui';

export default function Pending() {
  const [items, setItems] = useState<LocalMaterial[]>([]);

  useFocusEffect(
    useCallback(() => {
      const load = () => void store.pending().then(setItems);
      load();
      return store.subscribe(load);
    }, []),
  );

  const confirmDelete = (item: LocalMaterial) =>
    Alert.alert('이 자료를 지울까요?', '아직 서버에 보내지 않은 자료라 지우면 되찾을 수 없어요. 사진첩의 사진은 그대로 남아요.', [
      { text: '취소', style: 'cancel' },
      { text: '지우기', style: 'destructive', onPress: () => void store.deletePending(item.id) },
    ]);

  return (
    <SafeAreaView style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>뒤로</Text>
            </Pressable>
            <Text style={styles.title}>보내지 못한 자료</Text>
            {items.length > 0 && (
              <Pressable style={styles.primary} onPress={() => void store.sendPending()} accessibilityRole="button">
                <Text style={styles.primaryText}>지금 다시 보내기</Text>
              </Pressable>
            )}
          </View>
        }
        ListEmptyComponent={<Text style={styles.empty}>모든 자료를 보냈어요.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Text style={styles.cardTitle} numberOfLines={2}>
              {item.preview.split('\n')[0] || (item.kind === 'image' ? '사진' : '텍스트 메모')}
            </Text>
            <View style={styles.row}>
              {/* 카드 배지는 명세의 일곱 가지라 재시도 실패도 ‘기기에 보관’이다. 이 목록에서는 사유를 따로 보여 준다. */}
              <Text style={styles.badge}>
                {item.waitReason === 'failed_retryable' ? '보내지 못했어요 · 다시 보내 주세요' : badgeFor(item)}
              </Text>
              {item.transferState === 'device_saved' && (
                <Pressable onPress={() => confirmDelete(item)} accessibilityRole="button" hitSlop={8}>
                  <Text style={styles.delete}>지우기</Text>
                </Pressable>
              )}
            </View>
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 10 },
  header: { gap: 12, marginBottom: 6 },
  link: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '600' },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 80 },
  card: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  cardTitle: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  badge: { fontSize: 12, fontWeight: '600', color: colors.actionPrimary, flexShrink: 1 },
  delete: { fontSize: 14, fontWeight: '600', color: colors.statusDangerText },
});
