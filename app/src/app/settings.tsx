import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { colors } from '../ui';

// 계정·로그아웃·계정 삭제는 인증 마무리 티켓(#68·#72)에서 붙인다.
export default function Settings() {
  const [cellular, setCellular] = useState(true);
  const [pendingCount, setPendingCount] = useState(0);

  useFocusEffect(
    useCallback(() => {
      const load = () => {
        store.cellularUpload().then(setCellular);
        store.pending().then((list) => setPendingCount(list.length));
      };
      load();
      return store.subscribe(load);
    }, []),
  );

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.content}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>뒤로</Text>
        </Pressable>
        <Text style={styles.title}>설정</Text>
        <Text style={styles.section}>전송</Text>
        <View style={styles.row}>
          <View style={styles.rowText}>
            <Text style={styles.label}>모바일 데이터로도 원본 보내기</Text>
            <Text style={styles.hint}>끄면 Wi-Fi에 연결됐을 때만 보내요.</Text>
          </View>
          <Switch
            value={cellular}
            onValueChange={(value) => {
              setCellular(value);
              void store.setCellularUpload(value);
            }}
            accessibilityLabel="모바일 데이터로도 원본 보내기"
          />
        </View>
        <Pressable style={styles.row} onPress={() => router.push('/pending')} accessibilityRole="button">
          <Text style={styles.label}>보내지 못한 자료</Text>
          <Text style={styles.count}>{pendingCount}개</Text>
        </Pressable>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12 },
  link: { fontSize: 16, fontWeight: '600', color: colors.primary },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 8 },
  section: { fontSize: 14, fontWeight: '700', color: colors.muted, marginTop: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  rowText: { flex: 1, gap: 4 },
  label: { fontSize: 16, color: colors.text },
  hint: { fontSize: 13, color: colors.muted },
  count: { fontSize: 15, color: colors.muted },
});
