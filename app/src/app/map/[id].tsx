import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import { colors } from '../../ui';

/** 지도 정보 직접 추가·수정: 네이버 지도 공유 링크나 주소 하나로 저장한다. */
export default function MapEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [name, setName] = useState<string | null>(null);
  const [link, setLink] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let live = true;
    void store.target(id).then((t) => live && t !== 'unavailable' && setName(t.name ?? null));
    // 내가 넣은 값만 채워 둔다(자동 값을 사용자 값으로 굳히지 않게).
    void store.targetMap(id).then((m) => {
      if (!live || m === 'unavailable' || m.current?.origin !== 'user') return;
      setLink(m.current.url ?? '');
      setAddress(m.current.address ?? '');
    });
    return () => {
      live = false;
    };
  }, [id]);

  async function save() {
    if (!link.trim() && !address.trim()) {
      setError('링크나 주소 중 하나를 넣어 주세요.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const saved = await store.saveTargetMap(id, { link: link.trim() || null, address: address.trim() || null });
      if (saved === 'invalid') {
        setError('네이버 지도 공유 링크(https://map.naver.com, https://naver.me)만 저장할 수 있어요.');
        return;
      }
      router.back();
    } catch {
      setError('저장하지 못했어요. 지금 위치 정보는 그대로예요. 연결을 확인하고 다시 저장해 주세요.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.cancel}>취소</Text>
          </Pressable>
          <Text style={styles.title}>지도 정보</Text>
          <Pressable onPress={save} disabled={saving} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.save}>저장</Text>
          </Pressable>
        </View>
        <Text style={styles.subtitle}>{name ? `${name} · ` : ''}이 대상의 위치</Text>
        <View style={styles.card}>
          <Text style={styles.label}>네이버 지도 공유 링크</Text>
          <View style={styles.inputRow}>
            <Ionicons name="link-outline" size={18} color={colors.textMuted} />
            <TextInput
              style={styles.input}
              value={link}
              onChangeText={setLink}
              placeholder="지도 앱의 공유 버튼으로 복사한 링크 붙여넣기"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="네이버 지도 공유 링크"
            />
          </View>
          <Text style={styles.label}>주소</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={styles.input}
              value={address}
              onChangeText={setAddress}
              placeholder="예: 제주 제주시 애월읍 애월해안로 1"
              accessibilityLabel="주소"
            />
          </View>
          <Text style={styles.hint}>둘 중 하나만 있어도 돼요. 링크가 있으면 링크로 먼저 열어요.</Text>
          {error && <Text style={styles.error}>{error}</Text>}
        </View>
        <View style={styles.info}>
          <Text style={styles.infoText}>· 직접 넣은 지도 정보는 다시 분석해도 바뀌지 않아요. 다른 근거가 나오면 확인을 요청해요.</Text>
          <Text style={styles.infoText}>· 공유 중이면 공유 페이지에는 갱신해야 반영돼요.</Text>
          <Text style={styles.infoText}>· 지도 정보를 고쳐도 같은 대상 연결은 바뀌지 않아요.</Text>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cancel: { fontSize: 15, color: colors.textPrimary },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  save: { fontSize: 15, fontWeight: '700', color: colors.actionPrimary },
  subtitle: { fontSize: 13, fontWeight: '500', color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 16, padding: 16, gap: 8 },
  label: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 12,
  },
  input: { flex: 1, fontSize: 15, color: colors.textPrimary, paddingVertical: 12 },
  hint: { fontSize: 12, color: colors.textMuted },
  error: { fontSize: 12, color: colors.statusDangerText },
  info: { backgroundColor: colors.statusInfoBg, borderRadius: 12, padding: 14, gap: 6 },
  infoText: { fontSize: 12, color: colors.actionPrimary },
});
