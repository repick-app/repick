import type { Client } from 'openapi-fetch';
import type { components, paths } from '../api/schema';

/** 보안 저장소(SecureStore) 포트. 테스트는 memoryKeyValue를 쓴다. */
export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
}

export type Api = Client<paths>;
export type ErrorCode = components['schemas']['Error']['error'];
export type Result = { ok: true } | { ok: false; error: ErrorCode; retryAfterSeconds?: number };
export type SessionState = 'signed_in' | 'signed_out';
export type SocialProvider = components['schemas']['SocialProvider'];

const TOKEN = 'session_token';
const DEVICE_INSTALL_ID = 'device_install_id';
const ACCOUNT_ID = 'account_id';

export function memoryKeyValue(): KeyValue {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
  };
}

export function createSessionCore({
  kv,
  api,
  newId = () => crypto.randomUUID(),
}: {
  kv: KeyValue;
  api: Api;
  newId?: () => string;
}) {
  async function deviceInstallId() {
    let id = await kv.get(DEVICE_INSTALL_ID);
    if (!id) {
      id = newId();
      await kv.set(DEVICE_INSTALL_ID, id);
    }
    return id;
  }

  async function signedIn(data: components['schemas']['Session']): Promise<Result> {
    await kv.set(ACCOUNT_ID, data.accountId);
    await kv.set(TOKEN, data.token);
    return { ok: true };
  }

  return {
    async restore(): Promise<SessionState> {
      const token = await kv.get(TOKEN);
      if (!token) return 'signed_out';
      try {
        const { data, response } = await api.GET('/api/me', { headers: { Authorization: `Bearer ${token}` } });
        if (data) await kv.set(ACCOUNT_ID, data.accountId);
        // shortcut: 401이면 바로 로그인 화면으로 보낸다. 재인증 필요 상태는 인증 마무리 단계(#43 8단계)에서 나눈다.
        return response.status === 401 ? 'signed_out' : 'signed_in';
      } catch {
        return 'signed_in'; // 네트워크 오류는 인증 상태를 바꾸지 않는다.
      }
    },

    async requestCode(email: string): Promise<Result> {
      const { error } = await api.POST('/api/auth/email/code', { body: { email } });
      return error ? { ok: false, ...error } : { ok: true };
    },

    async verifyCode(email: string, code: string): Promise<Result> {
      const { data, error } = await api.POST('/api/auth/email/session', {
        body: { email, code, deviceInstallId: await deviceInstallId() },
      });
      return error ? { ok: false, ...error } : signedIn(data);
    },

    /** 소셜 로그인 한 번에 쓸 서버의 일회용 nonce. 공급자 SDK에 넘겨 ID 토큰에 담는다. */
    async loginNonce(): Promise<string> {
      const { data } = await api.POST('/api/auth/nonce');
      if (!data) throw new Error('nonce unavailable');
      return data.nonce;
    },

    /** 공급자 SDK가 준 ID 토큰으로 로그인한다. 서버가 검증하고 (공급자, 주체 ID)의 계정을 찾거나 만든다. */
    async signInWithIdToken(provider: SocialProvider, idToken: string, nonce: string): Promise<Result> {
      const { data, error } = await api.POST('/api/auth/{provider}/session', {
        params: { path: { provider } },
        body: { idToken, nonce, deviceInstallId: await deviceInstallId() },
      });
      return error ? { ok: false, ...error } : signedIn(data);
    },

    /** 현재 로그인한 계정의 토큰과 ID. 로그인 전이면 null이다. */
    async current(): Promise<{ token: string; accountId: string } | null> {
      const [token, accountId] = await Promise.all([kv.get(TOKEN), kv.get(ACCOUNT_ID)]);
      return token && accountId ? { token, accountId } : null;
    },
  };
}

export type SessionCore = ReturnType<typeof createSessionCore>;
