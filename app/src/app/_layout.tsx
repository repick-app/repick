import { addNetworkStateListener } from 'expo-network';
import { Stack, router } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { isOnline, session, store } from '../core/expo';
import type { SessionState } from '../core/session';
import { colors } from '../ui';

const NOTICE_MS = 3000;

const SignedIn = createContext<() => void>(() => {});
export const useOnSignedIn = () => useContext(SignedIn);

export default function RootLayout() {
  return (
    // 공유 수신은 앱 본체와 같은 기기 보관 코어를 쓴다. Provider는 가장 바깥에 둔다.
    <ShareIntentProvider>
      <App />
    </ShareIntentProvider>
  );
}

function App() {
  const [state, setState] = useState<SessionState | 'loading'>('loading');
  const { hasShareIntent } = useShareIntentContext();

  // Android는 공유가 딥링크 없이 들어오므로 받은 것이 있으면 수신 화면으로 보낸다(iOS는 +native-intent가 보낸다).
  useEffect(() => {
    if (Platform.OS === 'android' && state === 'signed_in' && hasShareIntent) router.push('/share');
  }, [state, hasShareIntent]);

  useEffect(() => {
    store
      .init()
      .then(() => session.restore())
      .then(setState);
  }, []);

  const [notice, setNotice] = useState<string | null>(null);

  // 재전송 시점: 앱 시작(로그인 확인 뒤)·포그라운드 복귀·연결 복구. ‘지금 다시 보내기’는 보내지 못한 자료 화면에 있다.
  useEffect(() => {
    if (state !== 'signed_in') return;
    void store.sendPending();
    const foreground = AppState.addEventListener('change', (next) => {
      if (next === 'active') void store.sendPending();
    });
    const connectivity = addNetworkStateListener((event) => {
      if (isOnline(event)) void store.sendPending();
    });
    let timer: ReturnType<typeof setTimeout> | undefined;
    const unsubscribe = store.onResume((count) => {
      clearTimeout(timer);
      // 앱 시작·포그라운드·설정 변경에서도 불리므로 ‘연결됐어요’라고 단정하지 않는다.
      setNotice(`보내지 못한 자료 ${count}개를 다시 보내요.`);
      timer = setTimeout(() => setNotice(null), NOTICE_MS);
    });
    // 삭제 완료(Figma C7): 짧은 알림만, 되돌리기는 없다. 알림 자리는 하나라 새 알림이 이전 알림을 바꾼다.
    const unsubscribeDeleted = store.onDeleted((count) => {
      clearTimeout(timer);
      setNotice(count === 1 ? '자료를 삭제했어요' : `자료 ${count}개를 삭제했어요`);
      timer = setTimeout(() => setNotice(null), NOTICE_MS);
    });
    return () => {
      clearTimeout(timer);
      foreground.remove();
      connectivity.remove();
      unsubscribe();
      unsubscribeDeleted();
    };
  }, [state]);

  if (state === 'loading') return null;

  return (
    <SignedIn.Provider value={() => setState('signed_in')}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={state === 'signed_in'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="share" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save" options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="save-text" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save-link" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save-photos" options={{ presentation: 'modal' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal' }} />
          <Stack.Screen name="material/[id]" />
          <Stack.Screen name="edit/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="review" />
          <Stack.Screen name="target/[id]" />
          <Stack.Screen name="map/[id]" options={{ presentation: 'modal' }} />
          <Stack.Screen name="bundle/[id]" />
          <Stack.Screen name="bundle-candidates/[id]" />
          <Stack.Screen name="suggestions" />
          <Stack.Screen name="suggestion/[id]" />
          <Stack.Screen name="link/[item]" />
          <Stack.Screen name="target-share/[id]" />
          <Stack.Screen name="search" />
          <Stack.Screen name="settings" />
          <Stack.Screen name="pending" />
        </Stack.Protected>
        <Stack.Protected guard={state === 'signed_out'}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
      {notice && (
        <SafeAreaView style={styles.notice} edges={['top']} pointerEvents="none">
          <Text style={styles.noticeText} accessibilityLiveRegion="polite">
            {notice}
          </Text>
        </SafeAreaView>
      )}
    </SignedIn.Provider>
  );
}

const styles = StyleSheet.create({
  notice: { position: 'absolute', top: 0, left: 16, right: 16 },
  noticeText: {
    backgroundColor: colors.text,
    color: '#fff',
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 14,
    overflow: 'hidden',
  },
});
