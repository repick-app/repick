import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import { useFixture } from '../../fixture';
import { Icon } from '../../icons';
import { colors, radius, screenTop, size, space, type } from '../../ui';

/** 지도 정보 직접 추가·수정: 네이버 지도 공유 링크나 주소 하나로 저장한다. */
export default function MapEdit() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // 디자인 확인 화면은 고정 데이터로 채우고 저장소를 읽지 않는다.
  const fixture = useFixture();
  const mine = fixture?.targetMap?.current?.origin === 'user' ? fixture.targetMap.current : null;
  const [name, setName] = useState<string | null>(fixture?.target?.name ?? null);
  const [link, setLink] = useState(mine?.url ?? '');
  const [address, setAddress] = useState(mine?.address ?? '');
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (fixture) return;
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
  }, [id, fixture]);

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
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.body, styles.secondary]}>취소</Text>
          </Pressable>
          <Text style={[type.heading, styles.text, styles.title]}>지도 정보</Text>
          <Pressable onPress={save} disabled={saving} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.bodyStrong, styles.action]}>저장</Text>
          </Pressable>
        </View>
        <Text style={[type.label, styles.secondary]}>{name ? `${name} · ` : ''}이 대상의 위치</Text>
        <View style={styles.card}>
          <Text style={[type.label, styles.muted]}>네이버 지도 공유 링크</Text>
          <View style={styles.inputRow}>
            <Icon name="link" color={colors.textMuted} size={size.icon18} />
            <TextInput
              style={[type.body, styles.input]}
              value={link}
              onChangeText={setLink}
              placeholder="지도 앱의 공유 버튼으로 복사한 링크 붙여넣기"
              placeholderTextColor={colors.textMuted}
              // 시안처럼 안내 문구가 두 줄로 접히게 여러 줄로 두되, 줄바꿈 대신 한 줄 입력처럼 제출한다.
              multiline
              submitBehavior="blurAndSubmit"
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="url"
              accessibilityLabel="네이버 지도 공유 링크"
            />
          </View>
          <Text style={[type.label, styles.muted]}>주소</Text>
          <View style={styles.inputRow}>
            <TextInput
              style={[type.body, styles.input]}
              value={address}
              onChangeText={setAddress}
              placeholder="예: 제주 제주시 애월읍 애월해안로 1"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="주소"
            />
          </View>
          <Text style={[type.caption, styles.muted]}>둘 중 하나만 있어도 돼요. 링크가 있으면 링크로 먼저 열어요.</Text>
          {error && <Text style={[type.caption, { color: colors.statusDangerText }]}>{error}</Text>}
        </View>
        <View style={styles.info}>
          <Text style={[type.caption, styles.infoText]}>· 직접 넣은 지도 정보는 다시 분석해도 바뀌지 않아요. 다른 근거가 나오면 확인을 요청해요.</Text>
          <Text style={[type.caption, styles.infoText]}>· 공유 중이면 공유 페이지에는 갱신해야 반영돼요.</Text>
          <Text style={[type.caption, styles.infoText]}>· 지도 정보를 고쳐도 같은 대상 연결은 바뀌지 않아요.</Text>
        </View>
      </ScrollView>
    </View>
  );
}

// P4 77:1099
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgPage },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s24, gap: space.s12 },
  text: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, textAlign: 'center' },
  card: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.targetCard,
    paddingHorizontal: space.s16 - size.border,
    paddingVertical: space.s14 - size.border,
    gap: space.s10,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    padding: space.s12 - size.border,
  },
  input: { flex: 1, color: colors.textPrimary, padding: 0 },
  info: { backgroundColor: colors.statusInfoBg, borderRadius: radius.card, padding: space.s14, gap: space.s6 },
  infoText: { color: colors.statusInfoText },
});
