import { router } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { planShare } from '../core/share';
import { SaveError } from '../core/store';
import { useOnline } from '../materials';
import { colors } from '../ui';
import { useAuthState } from './_layout';

const CLOSE_AFTER_MS = 1500;

/**
 * 다른 앱의 공유로 받은 것을 짧게 보여 주고 저장한다.
 * Android는 저장 뒤 원래 앱으로 돌아가고, iOS는 앱 본체가 열린 채 완료를 보여 준다(#48 결정: 1안).
 */
export default function Share() {
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  const plan = useMemo(() => planShare(shareIntent), [shareIntent]);
  const online = useOnline();
  const auth = useAuthState();
  const [state, setState] = useState<'ready' | 'saving' | 'saved' | 'failed'>('ready');
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 다시 시도할 때 이미 처리한 자료를 또 저장하지 않도록 처리한 수를 기억한다.
  const doneCount = useRef(0);
  const [tooLarge, setTooLarge] = useState(0);

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // 새 공유가 들어오면 처음부터 다시 받는다.
  useEffect(() => {
    doneCount.current = 0;
    setTooLarge(0);
    setState('ready');
  }, [plan]);

  // Android 뒤로 가기도 '닫기'와 같이 받은 공유를 비우고 원래 앱으로 돌아간다.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  });

  function close() {
    resetShareIntent();
    if (Platform.OS === 'android') BackHandler.exitApp();
    else router.replace('/');
  }

  function openApp() {
    clearTimeout(closeTimer.current);
    resetShareIntent();
    router.replace(auth === 'signed_out' ? '/sign-in' : '/');
  }

  async function save() {
    setState('saving');
    try {
      for (const material of plan.materials.slice(doneCount.current)) {
        try {
          await store.save(material);
        } catch (e) {
          // 너무 큰 사진은 다시 시도해도 안 되니 빼고 다음 것을 저장한다.
          if (!(e instanceof SaveError && e.reason === 'too_large')) throw e;
          setTooLarge((n) => n + 1);
        }
        doneCount.current += 1;
      }
      setState('saved');
      // 저장이 끝나면 원래 앱으로 돌아간다(Android). iOS는 이전 앱으로 돌아갈 방법이 없어 완료를 보여 준다.
      if (Platform.OS === 'android') closeTimer.current = setTimeout(close, CLOSE_AFTER_MS);
    } catch {
      setState('failed');
    }
  }

  const images = plan.materials.filter((m) => m.kind === 'image');
  const other = plan.materials.find((m) => m.kind !== 'image');

  // A5: 로그아웃 상태에서는 받은 것을 저장하지 않는다(이전 계정에 몰래 들어가지 않게). 안내와 열기·닫기만 보인다.
  if (auth === 'signed_out') {
    const what = images.length
      ? `받은 사진 ${images.length}장은`
      : other?.kind === 'link'
        ? '받은 링크는'
        : other?.kind === 'text'
          ? '받은 글은'
          : '받은 자료는';
    return (
      <SafeAreaView style={[styles.screen, styles.signedOut]}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.sheetTitle}>repick에 저장하려면 로그인이 필요해요</Text>
          <Text style={styles.sheetBody}>
            {what} 저장하지 않았어요. repick을 열어 로그인한 뒤 다시 공유해 주세요.
          </Text>
          <Pressable style={styles.primary} onPress={openApp} accessibilityRole="button">
            <Text style={styles.primaryText}>repick 열기</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={close} accessibilityRole="button">
            <Text style={styles.secondaryText}>닫기</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.title}>repick에 저장</Text>
        {plan.materials.length === 0 ? (
          <Text style={styles.body}>저장할 수 있는 자료가 없어요. 사진·링크·글만 저장할 수 있어요.</Text>
        ) : (
          <>
            {images.length > 0 && (
              <View style={styles.thumbs}>
                {images.map((m) => (
                  <Image key={m.uri} source={{ uri: m.uri }} style={styles.thumb} accessibilityLabel="받은 사진" />
                ))}
              </View>
            )}
            {images[0]?.sharedUrl && <Text style={styles.muted}>함께 받은 링크 · {images[0].sharedUrl}</Text>}
            {other?.kind === 'link' && <Text style={styles.body}>{other.url}</Text>}
            {other?.kind === 'text' && (
              <Text style={styles.body} numberOfLines={6}>
                {other.text}
              </Text>
            )}
            {plan.refused > 0 && (
              <Text style={styles.notice}>저장할 수 없는 형식 {plan.refused}개는 빼고 저장해요(동영상·파일).</Text>
            )}
          </>
        )}

        {state === 'saved' ? (
          <View style={styles.done} accessibilityLiveRegion="polite">
            <Text style={styles.doneText}>{tooLarge > 0 && tooLarge === plan.materials.length ? '저장하지 못했어요' : '저장했어요'}</Text>
            {tooLarge > 0 && <Text style={styles.muted}>너무 큰 사진 {tooLarge}장은 저장하지 않았어요.</Text>}
            {auth === 'reauth_required' ? (
              <Text style={styles.muted}>기기에 보관했어요. 다시 로그인하면 보내요.</Text>
            ) : (
              !online && <Text style={styles.muted}>다음에 repick을 열었을 때 연결되어 있으면 보내요.</Text>
            )}
            <Pressable onPress={openApp} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>repick 열기</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.actions}>
            {state === 'failed' && (
              <Text style={styles.error} accessibilityLiveRegion="polite">
                기기에 저장하지 못했어요. 다시 시도해 주세요.
              </Text>
            )}
            {plan.materials.length > 0 && (
              <Pressable
                style={[styles.primary, state === 'saving' && styles.disabled]}
                disabled={state === 'saving'}
                onPress={save}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>
                  {state === 'failed' ? '다시 시도' : images.length > 1 ? `${images.length}장 저장` : '저장'}
                </Text>
              </Pressable>
            )}
            <Pressable onPress={close} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.link}>닫기</Text>
            </Pressable>
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 20, gap: 14 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  muted: { fontSize: 13, color: colors.muted },
  notice: { fontSize: 13, color: colors.text, backgroundColor: colors.notice, borderRadius: 10, padding: 10 },
  thumbs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  thumb: { width: 88, height: 88, borderRadius: 8, backgroundColor: colors.border },
  actions: { gap: 12, marginTop: 8 },
  primary: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
  error: { color: colors.danger, fontSize: 14 },
  link: { fontSize: 15, fontWeight: '600', color: colors.primary, textAlign: 'center' },
  done: { gap: 8, alignItems: 'center', marginTop: 8 },
  signedOut: { justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 10,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  sheetBody: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  doneText: { fontSize: 17, fontWeight: '700', color: colors.text },
});
