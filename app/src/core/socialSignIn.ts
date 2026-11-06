import type { SessionCore, SocialProvider } from './session';

/** 공급자 SDK에서 받은 결과. 네이티브 SDK 어댑터(googleSignIn.ts·kakaoSignIn.ts)가 이 모양으로 바꿔 준다. */
export type ProviderOutcome =
  | { type: 'token'; idToken: string }
  | { type: 'cancelled' }
  | { type: 'unavailable' } // 이 빌드에 SDK나 클라이언트 ID가 없다
  | { type: 'failed'; code?: string };

export type SignInOutcome = { ok: true } | { ok: false; message: string };

/** 로그인 수단 표시 이름 */
export const PROVIDER_NAMES: Record<SocialProvider, string> = { google: 'Google', kakao: '카카오' };

const UNREACHABLE = { ok: false as const, message: '연결할 수 없어요. 잠시 후 다시 시도해 주세요.' };

/**
 * ‘○○로 계속하기’: 서버의 일회용 nonce를 담아 공급자 SDK로 ID 토큰을 받고 서버 세션을 연다.
 * 실패하면 로그인 화면에 보일 이유를 돌려준다.
 */
export async function continueWith(
  provider: SocialProvider,
  obtain: (nonce: string) => Promise<ProviderOutcome>,
  session: Pick<SessionCore, 'loginNonce' | 'signInWithIdToken'>,
): Promise<SignInOutcome> {
  const name = PROVIDER_NAMES[provider];
  const failed = (code?: string) => ({
    ok: false as const,
    message: `${name} 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요.${code ? ` (${code})` : ''}`,
  });

  let nonce: string;
  try {
    nonce = await session.loginNonce();
  } catch {
    return UNREACHABLE;
  }

  let outcome: ProviderOutcome;
  try {
    outcome = await obtain(nonce);
  } catch {
    return failed();
  }
  switch (outcome.type) {
    case 'cancelled':
      return { ok: false, message: `${name} 로그인을 취소했어요.` };
    case 'unavailable':
      return { ok: false, message: `이 앱에는 아직 ${name} 로그인이 설정되지 않았어요.` };
    case 'failed':
      return failed(outcome.code);
  }

  try {
    const result = await session.signInWithIdToken(provider, outcome.idToken, nonce);
    if (result.ok) return { ok: true };
    return result.error === 'identity_invalid'
      ? { ok: false, message: `${name} 계정을 확인하지 못했어요. 다시 시도해 주세요.` }
      : failed();
  } catch {
    return UNREACHABLE;
  }
}
