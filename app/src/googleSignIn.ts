import type { ProviderOutcome } from './core/socialSignIn';

// 클라이언트 ID는 저장소에 넣지 않는다. 빌드·Metro를 띄울 때 환경 변수로 준다(README ‘Google 로그인 설정’).
// Android는 웹 클라이언트 ID로 ID 토큰을 받고(aud = 웹 클라이언트 ID), iOS는 iOS 클라이언트 ID도 필요하다.
const webClientId = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID;
const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;

let configured = false;

/** react-native-nitro-google-signin(Android Credential Manager, iOS Google Sign-In SDK)으로 Google ID 토큰을 받는다. */
export async function obtainGoogleIdToken(): Promise<ProviderOutcome> {
  if (!webClientId) return { type: 'unavailable' };
  // 이 모듈이 없는 예전 개발 빌드에서도 로그인 화면이 열리도록 누를 때 불러온다.
  let sdk: typeof import('react-native-nitro-google-signin');
  try {
    sdk = require('react-native-nitro-google-signin');
  } catch {
    return { type: 'unavailable' };
  }
  const { GoogleOneTapSignIn, isCancelledResponse, isErrorWithCode, isSuccessResponse, statusCodes } = sdk;
  try {
    if (!configured) {
      GoogleOneTapSignIn.configure({ webClientId, iosClientId });
      configured = true;
    }
    await GoogleOneTapSignIn.checkPlayServices();
    // 버튼을 눌렀으니 계정 선택을 바로 보인다. 기기에 Google 계정이 없으면 계정을 더하는 화면으로 간다.
    let response = await GoogleOneTapSignIn.createAccount();
    if (!isSuccessResponse(response) && !isCancelledResponse(response)) {
      response = await GoogleOneTapSignIn.presentExplicitSignIn();
    }
    if (isCancelledResponse(response)) return { type: 'cancelled' };
    if (isSuccessResponse(response) && response.data.idToken) return { type: 'token', idToken: response.data.idToken };
    return { type: 'failed' };
  } catch (error) {
    if (isErrorWithCode(error)) {
      return error.code === statusCodes.SIGN_IN_CANCELLED ? { type: 'cancelled' } : { type: 'failed', code: error.code };
    }
    return { type: 'failed' };
  }
}
