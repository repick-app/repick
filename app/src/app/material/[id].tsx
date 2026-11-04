import { saveToLibraryAsync, requestPermissionsAsync } from 'expo-media-library';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Image, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { Detail } from '../../core/store';
import { WaitingBudgetBand } from '../../materials';
import { OrganizationView } from '../../organization';
import { colors } from '../../ui';

async function saveToPhotos(id: string) {
  try {
    const { granted } = await requestPermissionsAsync(true);
    if (!granted) throw new Error('permission');
    await saveToLibraryAsync(await store.exportOriginal(id));
    Alert.alert('사진첩에 저장했어요');
  } catch {
    Alert.alert('사진첩에 저장하지 못했어요', '권한과 연결을 확인해 주세요.', [
      { text: '닫기', style: 'cancel' },
      { text: '다시 시도', onPress: () => void saveToPhotos(id) },
    ]);
  }
}

const STAGE: Record<string, string> = { A: '자료 판독' };

const LINK_ERROR: Record<string, string> = {
  timeout: '시간 초과',
  access_denied: '접근할 수 없음',
  too_large: '페이지가 너무 큼',
  unsupported_format: '읽을 수 없는 형식',
};

export default function MaterialDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [reload, setReload] = useState(0);
  const [retryFailed, setRetryFailed] = useState(false);

  useEffect(() => {
    let current = true;
    store.detail(id).then(
      (value) => current && setDetail(value),
      () => current && setDetail({ source: 'unavailable' }),
    );
    return () => {
      current = false;
    };
  }, [id, reload]);

  async function retry() {
    setRetryFailed(false);
    try {
      await store.reorganize(id);
      setReload((n) => n + 1);
    } catch {
      setRetryFailed(true);
    }
  }

  // 최근 본 사본은 썸네일뿐이라 원본을 사진첩에 저장할 수 없다.
  const canSaveToPhotos = detail?.source === 'device' || (detail?.source === 'server' && detail.snapshot.kind === 'image');

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>뒤로</Text>
          </Pressable>
          {canSaveToPhotos && detail.snapshot.kind === 'image' && (
            <Pressable
              onPress={() =>
                Alert.alert('', undefined, [
                  { text: '사진첩에 저장', onPress: () => void saveToPhotos(id) },
                  { text: '취소', style: 'cancel' },
                ])
              }
              accessibilityRole="button"
              accessibilityLabel="더 보기"
              hitSlop={8}
            >
              <Text style={styles.more}>•••</Text>
            </Pressable>
          )}
        </View>
        {!detail ? (
          <Text style={styles.muted}>불러오는 중…</Text>
        ) : detail.source === 'unavailable' ? (
          <Text style={styles.muted}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            {detail.source === 'recent' && <Text style={styles.notice}>최근 본 사본이에요 · 읽기 전용</Text>}
            {detail.problem && (
              <View style={styles.problem} accessibilityLiveRegion="polite">
                <Text style={styles.problemText}>
                  정리하지 못했어요 · {STAGE[detail.problem.stage] ?? detail.problem.stage} 단계
                </Text>
                <Text style={styles.problemHint}>원본과 이전 정리 내용은 그대로예요.</Text>
                <Pressable style={styles.retry} onPress={retry} accessibilityRole="button">
                  <Text style={styles.retryText}>다시 시도</Text>
                </Pressable>
                {retryFailed && <Text style={styles.problemHint}>다시 시도하지 못했어요. 연결을 확인해 주세요.</Text>}
              </View>
            )}
            {detail.processing === 'processing' && <Text style={styles.notice}>저장됨 · 정리 중</Text>}
            {detail.processing === 'waiting_budget' && <WaitingBudgetBand />}
            {detail.image && (
              <Image source={detail.image} style={styles.image} resizeMode="contain" accessibilityLabel="저장한 사진" />
            )}
            {detail.snapshot.organization && <OrganizationView organization={detail.snapshot.organization} />}
            {detail.snapshot.kind !== 'image' && <Text style={styles.title}>{detail.snapshot.title}</Text>}
            {detail.snapshot.kind === 'text' && (
              <>
                <Text style={styles.section}>원본 텍스트</Text>
                <Text style={styles.body} selectable>
                  {detail.snapshot.text}
                </Text>
              </>
            )}
            {detail.snapshot.kind === 'link' && (
              <>
                <Pressable onPress={() => detail.snapshot.url && Linking.openURL(detail.snapshot.url)} accessibilityRole="link">
                  <Text style={styles.url}>{detail.snapshot.url}</Text>
                </Pressable>
                {detail.snapshot.link?.status === 'failed' && (
                  <Text style={styles.notice}>
                    내용을 읽지 못함 · {LINK_ERROR[detail.snapshot.link.error ?? ''] ?? '알 수 없는 이유'} — 링크 주소만으로 정리했어요
                  </Text>
                )}
                {detail.snapshot.link?.status === 'fetched' && detail.snapshot.link.title && (
                  <Text style={styles.notice}>페이지 제목: {detail.snapshot.link.title}</Text>
                )}
                {detail.snapshot.memo && (
                  <>
                    <Text style={styles.section}>메모</Text>
                    <Text style={styles.body}>{detail.snapshot.memo}</Text>
                  </>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  problem: { backgroundColor: colors.notice, borderRadius: 12, padding: 14, gap: 6 },
  problemText: { fontSize: 15, fontWeight: '600', color: colors.text },
  problemHint: { fontSize: 13, color: colors.muted },
  retry: { alignSelf: 'flex-start', backgroundColor: colors.primary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: '#fff', fontSize: 14, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { fontSize: 16, fontWeight: '600', color: colors.primary },
  more: { fontSize: 18, fontWeight: '700', color: colors.text },
  muted: { fontSize: 15, color: colors.muted, marginTop: 40, textAlign: 'center' },
  notice: { fontSize: 13, color: colors.muted },
  image: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.border },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  url: { fontSize: 15, color: colors.primary, textDecorationLine: 'underline' },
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
