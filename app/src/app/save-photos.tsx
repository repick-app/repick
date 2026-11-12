import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FlatList, Image, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { SaveError } from '../core/store';
import { type PickedPhoto, lastPicked, toNewMaterial } from '../photos';
import { DeviceFullSheet, type Failure, RetryBar, failureOf } from '../saving';
import { colors } from '../ui';

type Item = PickedPhoto & { key: string; useLocation: boolean; refused?: string };

const refusal = (e: unknown) =>
  e instanceof SaveError && e.reason === 'unsupported'
    ? '사진만 저장할 수 있어요(동영상·파일 제외)'
    : e instanceof SaveError && e.reason === 'too_large'
      ? '사진이 너무 커서 저장할 수 없어요'
      : undefined;

/** supplementFor(항목 ID)가 있으면 단서 보완 사진이다: 장마다 별도 자료로 저장하고 원래 자료 상세로 돌아간다. */
export default function SavePhotos() {
  const { supplementFor, label } = useLocalSearchParams<{ supplementFor?: string; label?: string }>();
  const [items, setItems] = useState<Item[]>(() =>
    lastPicked().map((photo, i) => ({ ...photo, key: `${i}:${photo.uri}`, useLocation: false })),
  );
  const [failure, setFailure] = useState<Failure>(null);
  const [busy, setBusy] = useState(false);
  const savable = items.filter((item) => !item.refused);

  // 장마다 따로 저장한다. 저장된 사진은 목록에서 빼서, 다시 저장할 때 남은 것만 저장한다.
  async function save() {
    setBusy(true);
    setFailure(null);
    let left = items;
    for (const item of savable) {
      try {
        await store.save(toNewMaterial(item, 'photo_import', item.useLocation, supplementFor));
        left = left.filter((x) => x.key !== item.key);
      } catch (e) {
        const reason = refusal(e);
        if (reason) {
          left = left.map((x) => (x.key === item.key ? { ...x, refused: reason } : x));
          continue;
        }
        setFailure(failureOf(e));
        break;
      }
    }
    setItems(left);
    setBusy(false);
    if (!left.length) router.back();
  }

  return (
    <SafeAreaView style={styles.screen}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.key}
        contentContainerStyle={styles.content}
        ListHeaderComponent={
          <View style={styles.header}>
            <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>취소</Text>
            </Pressable>
            <Text style={styles.title}>{supplementFor ? `‘${label}’ 보완 사진` : '사진 가져오기'}</Text>
            <View style={styles.spacer} />
          </View>
        }
        ListEmptyComponent={<Text style={styles.muted}>고른 사진이 없어요.</Text>}
        renderItem={({ item }) => (
          <View style={styles.card}>
            <Image source={{ uri: item.uri }} style={styles.thumb} accessibilityIgnoresInvertColors />
            <View style={styles.cardBody}>
              {item.refused ? (
                <Text style={styles.refused}>{item.refused}</Text>
              ) : item.location ? (
                <View style={styles.locationRow}>
                  <Text style={styles.locationText}>이 사진의 촬영 위치를 단서로 쓰기</Text>
                  <Switch
                    value={item.useLocation}
                    disabled={busy}
                    onValueChange={(value) =>
                      setItems((current) => current.map((x) => (x.key === item.key ? { ...x, useLocation: value } : x)))
                    }
                    accessibilityLabel="이 사진의 촬영 위치를 단서로 쓰기"
                  />
                </View>
              ) : null}
            </View>
          </View>
        )}
        ListFooterComponent={
          <View style={styles.footer}>
            {failure === 'retry' && <RetryBar onRetry={save} onCancel={() => router.back()} />}
            {failure !== 'retry' && savable.length > 0 && (
              <Pressable
                style={[styles.primary, busy && styles.disabled]}
                disabled={busy}
                onPress={save}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>
                  {savable.length}장 {supplementFor ? '저장하고 알아보기' : '저장'}
                </Text>
              </Pressable>
            )}
          </View>
        }
      />
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 },
  spacer: { width: 30 },
  link: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  muted: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 60 },
  card: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 10,
    alignItems: 'center',
  },
  thumb: { width: 72, height: 72, borderRadius: 8, backgroundColor: colors.borderSubtle },
  cardBody: { flex: 1 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  locationText: { flex: 1, fontSize: 14, color: colors.textPrimary },
  refused: { fontSize: 14, color: colors.statusDangerText },
  footer: { marginTop: 8, gap: 10 },
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
