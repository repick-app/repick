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

const TOKEN = 'session_token';
const DEVICE_INSTALL_ID = 'device_install_id';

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
  return {
    async restore(): Promise<SessionState> {
      const token = await kv.get(TOKEN);
      if (!token) return 'signed_out';
      try {
        const { response } = await api.GET('/api/me', { headers: { Authorization: `Bearer ${token}` } });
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
      let deviceInstallId = await kv.get(DEVICE_INSTALL_ID);
      if (!deviceInstallId) {
        deviceInstallId = newId();
        await kv.set(DEVICE_INSTALL_ID, deviceInstallId);
      }
      const { data, error } = await api.POST('/api/auth/email/session', {
        body: { email, code, deviceInstallId },
      });
      if (error) return { ok: false, ...error };
      await kv.set(TOKEN, data.token);
      return { ok: true };
    },
  };
}

export type SessionCore = ReturnType<typeof createSessionCore>;
