import { Inter_800ExtraBold } from '@expo-google-fonts/inter';
import { NotoSansKR_400Regular, NotoSansKR_500Medium, NotoSansKR_700Bold } from '@expo-google-fonts/noto-sans-kr';
import { useFonts } from 'expo-font';
import { addNetworkStateListener } from 'expo-network';
import { Stack, router, useSegments } from 'expo-router';
import { ShareIntentProvider, useShareIntentContext } from 'expo-share-intent';
import { StatusBar } from 'expo-status-bar';
import { createContext, useContext, useEffect, useState } from 'react';
import { AppState, Platform, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { isOnline, session, store } from '../core/expo';
import type { SessionState } from '../core/session';
import { features } from '../features';
import { useFixture } from '../fixture';
import { colors, radius, size, space, type } from '../ui';

const NOTICE_MS = 3000;

const AuthState = createContext<SessionState>('signed_out');
/** 지금 인증 상태. 재인증 필요 상태에서도 앱 본체(저장 포함)를 쓴다. */
export function useAuthState() {
  const state = useContext(AuthState);
  return useFixture()?.auth ?? state;
}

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
  const segments = useSegments();
  // 글꼴은 번들에 들어 있다. 불러오기 전에는 그리지 않고, 실패하면 시스템 글꼴로라도 연다.
  const [fontsLoaded, fontError] = useFonts({
    NotoSansKR_400Regular,
    NotoSansKR_500Medium,
    NotoSansKR_700Bold,
    Inter_800ExtraBold,
  });

  // Android는 공유가 딥링크 없이 들어오므로 받은 것이 있으면 수신 화면으로 보낸다(iOS는 +native-intent가 보낸다).
  // 로그아웃 상태에서는 로그인 화면이 ‘저장하지 않았어요’ 시트를 띄운다(iOS의 /share도 가드가 로그인 화면으로 보낸다).
  useEffect(() => {
    if (Platform.OS === 'android' && (state === 'signed_in' || state === 'reauth_required') && hasShareIntent) {
      router.push('/share');
    }
  }, [state, hasShareIntent]);

  useEffect(() => {
    store
      .init()
      .then(() => session.restore())
      .then(setState);
    // 재인증 필요·로그아웃·계정 삭제·로그인은 세션 코어가 알린다(어느 요청의 401이든).
    const unsubscribe = session.subscribe(() => void session.state().then(setState));
    // 오프라인에서 한 로그아웃은 연결되면 서버 세션을 폐기한다.
    const connectivity = addNetworkStateListener((event) => {
      if (isOnline(event)) void session.flushRevoke();
    });
    return () => {
      unsubscribe();
      connectivity.remove();
    };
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

  if (state === 'loading' || (!fontsLoaded && !fontError)) return null;

  return (
    <AuthState.Provider value={state}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={state !== 'signed_out'}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen name="share" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save" options={{ presentation: 'formSheet', sheetAllowedDetents: 'fitToContents' }} />
          <Stack.Screen name="save-text" options={{ presentation: 'modal' }} />
          {/* 메모 쓰기(features.memoCompose): 메모 탭의 ‘＋ 새 메모’가 연다. */}
          <Stack.Screen name="note" options={{ presentation: 'modal' }} />
          <Stack.Screen name="revisit" options={{ presentation: 'modal' }} />
          <Stack.Screen name="peek" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save-link" options={{ presentation: 'modal' }} />
          <Stack.Screen name="save-photos" options={{ presentation: 'modal' }} />
          <Stack.Screen name="camera" options={{ presentation: 'fullScreenModal' }} />
          {/* 모달(꺼내 보기·다시 보기) 위에서 열면 over=1을 받아 모달로, 그 밖에서는 보통 화면으로 연다. */}
          <Stack.Screen
            name="material/[id]"
            options={({ route }) => ({ presentation: (route.params as { over?: string } | undefined)?.over ? 'modal' : 'card' })}
          />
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
          <Stack.Screen name="account-delete" />
        </Stack.Protected>
        {/* 재인증 필요 상태에서는 홈의 ‘다시 로그인’이 연다. */}
        <Stack.Protected guard={state !== 'signed_in'}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
        {/* 디자인 확인 화면(개발 빌드 전용, 인증 상태와 상관없이 연다) */}
        {/* 같은 id라 새 링크는 화면을 쌓지 않고 이 화면의 프레임만 바꾼다(이전 프레임의 열린 시트가 남지 않게). */}
        <Stack.Screen name="design/[frame]" dangerouslySingular={() => 'design'} />
      </Stack>
      {notice && <NoticeToast text={notice} aboveTabs={segments[0] === '(tabs)' && !features.oneScreen} />}
    </AuthState.Provider>
  );
}

/**
 * 짧은 알림(B9 121:1155 ‘알림’). 탭 화면에서는 시안대로 하단 탭 위 18에 뜬다.
 * 탭이 없는 화면은 아래 고정 버튼을 덮지 않게 예전처럼 위쪽 안전 영역 아래에 뜬다.
 */
export function NoticeToast({ text, aboveTabs }: { text: string; aboveTabs: boolean }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.notice, aboveTabs ? styles.aboveTabs : { top: insets.top }]} pointerEvents="none">
      <Text style={[type.label, styles.noticeText]} accessibilityLiveRegion="polite">
        {text}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  notice: {
    position: 'absolute',
    left: space.s16,
    right: space.s16,
    minHeight: size.button,
    justifyContent: 'center',
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    backgroundColor: colors.textPrimary,
    borderRadius: radius.card,
  },
  aboveTabs: { bottom: size.tabBar + space.s18 },
  noticeText: { color: colors.bgPage },
});
