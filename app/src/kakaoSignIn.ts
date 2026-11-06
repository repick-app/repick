import type { ProviderOutcome } from './core/socialSignIn';

// 네이티브 앱 키는 저장소에 넣지 않는다. 빌드·Metro를 띄울 때 환경 변수로 준다(README ‘카카오 로그인 설정’).
// SDK 로그인의 ID 토큰 aud는 SDK를 초기화한 이 키이므로 서버 REPICK_AUTH_KAKAO_APP_KEYS에도 같은 값을 넣는다.
const nativeAppKey = process.env.EXPO_PUBLIC_KAKAO_NATIVE_APP_KEY;

let initialized: Promise<void> | null = null;

/**
 * @react-native-kakao/user(카카오 Android·iOS SDK 브리지)로 카카오 OIDC ID 토큰을 받는다.
 * 카카오톡이 있으면 카카오톡으로, 없거나 실패하면 카카오계정(브라우저)으로 로그인한다. 사용자 취소는 그대로 취소다.
 * nonce는 서버가 이 로그인에 준 값이며 SDK가 그대로 토큰의 nonce에 담는다.
 */
export async function obtainKakaoIdToken(nonce: string): Promise<ProviderOutcome> {
  if (!nativeAppKey) return { type: 'unavailable' };
  // 이 모듈이 없는 예전 개발 빌드에서도 로그인 화면이 열리도록 누를 때 불러온다.
  let core: typeof import('@react-native-kakao/core');
  let user: typeof import('@react-native-kakao/user');
  try {
    core = require('@react-native-kakao/core');
    user = require('@react-native-kakao/user');
  } catch {
    return { type: 'unavailable' };
  }
  try {
    initialized ??= core.initializeKakaoSDK(nativeAppKey).catch((error: unknown) => {
      initialized = null;
      throw error;
    });
    await initialized;
    const token = await user.login({ nonce });
    // OpenID Connect를 켜지 않은 앱이면 ID 토큰 없이 액세스 토큰만 온다(README 체크리스트).
    if (!token.idToken) return { type: 'failed', code: 'no_id_token' };
    return { type: 'token', idToken: token.idToken };
  } catch (error) {
    const code = (error as { code?: unknown } | null)?.code;
    // Android ClientErrorCause.Cancelled, iOS ClientFailedReason.Cancelled 모두 'Cancelled'로 온다.
    if (code === 'Cancelled') return { type: 'cancelled' };
    return { type: 'failed', code: typeof code === 'string' ? code : undefined };
  }
}
