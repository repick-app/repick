import type { Client } from 'openapi-fetch';
import type { components, paths } from '../api/schema';

/** 보안 저장소(SecureStore) 포트. 테스트는 memoryKeyValue를 쓴다. */
export interface KeyValue {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  delete(key: string): Promise<void>;
}

/** 인증 상태가 바뀔 때 기기 보관 코어가 할 정리. 세션 코어는 무엇을 언제 지울지만 정한다. */
export interface DeviceCleanup {
  /** 로그아웃·다른 계정 로그인: 그 계정의 최근 본 사본(마지막 서버 목록 포함)을 지운다. 보내지 못한 자료는 남긴다. */
  clearRecent(accountId: string): Promise<void>;
  /** 계정 삭제: 이 기기에 남은 그 계정의 모든 것(보내지 못한 자료·최근 본 사본)을 지운다. 다른 계정 자료는 남긴다. */
  forgetAccount(accountId: string): Promise<void>;
}

export type Api = Client<paths>;
export type ErrorCode = components['schemas']['Error']['error'];
export type Result = { ok: true } | { ok: false; error: ErrorCode; retryAfterSeconds?: number };
/**
 * - signed_in: 토큰이 있다.
 * - reauth_required: 서버가 세션을 더 받지 않는다(`session_invalid`). 새 저장은 원래 계정에 귀속되고 보내지 않는다.
 * - signed_out: 로그아웃했거나 계정이 삭제됐다. 새 저장을 받지 않는다.
 */
export type SessionState = 'signed_in' | 'reauth_required' | 'signed_out';
export type SocialProvider = components['schemas']['SocialProvider'];
/** 이 기기에서 로그인했던 계정의 표시 정보. 로그아웃 뒤에도 남겨 ‘그 계정으로 로그인하면 이어서 보내요’에 쓴다. */
export type AccountInfo = { label: string | null; provider: Provider };
/** 계정의 로그인 수단(서버 `Me.provider`) */
export type Provider = components['schemas']['Me']['provider'];

const TOKEN = 'session_token';
const DEVICE_INSTALL_ID = 'device_install_id';
/** 새 저장을 귀속할 계정. 재인증 필요 상태에서도 남는다. */
const ACCOUNT_ID = 'account_id';
const ACCOUNTS = 'accounts';
/** 오프라인 로그아웃으로 아직 서버에서 폐기하지 못한 토큰 */
const PENDING_REVOKE = 'pending_revoke';

export function memoryKeyValue(): KeyValue {
  const values = new Map<string, string>();
  return {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value) => void values.set(key, value),
    delete: async (key) => void values.delete(key),
  };
}

export function createSessionCore({
  kv,
  api,
  device,
  newId = () => crypto.randomUUID(),
  revokeTimeoutMs = 5000,
}: {
  kv: KeyValue;
  api: Api;
  device: DeviceCleanup;
  newId?: () => string;
  /** 로그아웃 때 서버 세션 폐기를 기다리는 시간. 넘으면 다음 연결 때 다시 보낸다. */
  revokeTimeoutMs?: number;
}) {
  const listeners = new Set<() => void>();
  const changed = () => listeners.forEach((listener) => listener());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function readJson<T>(key: string, fallback: T): Promise<T> {
    const value = await kv.get(key);
    return value ? (JSON.parse(value) as T) : fallback;
  }

  const accounts = () => readJson<Record<string, AccountInfo>>(ACCOUNTS, {});

  /** 계정 표시 정보를 남긴다. 새 이메일을 모르면 알던 이메일을 그대로 둔다. */
  async function remember(accountId: string, info: AccountInfo) {
    const known = await accounts();
    const label = info.label ?? known[accountId]?.label ?? null;
    await kv.set(ACCOUNTS, JSON.stringify({ ...known, [accountId]: { ...info, label } }));
  }

  /** 지금 토큰과 귀속 계정. 둘 다 있어야 로그인 상태다. */
  const stored = async () => {
    const [token, accountId] = await Promise.all([kv.get(TOKEN), kv.get(ACCOUNT_ID)]);
    return { token, accountId };
  };

  /** 이 기기에서 지금 계정을 내려놓는다(로그아웃·계정 삭제). 표시 정보는 로그아웃이면 남는다. */
  async function release() {
    await kv.delete(TOKEN);
    await kv.delete(ACCOUNT_ID);
    changed();
  }

  async function state(): Promise<SessionState> {
    const { token, accountId } = await stored();
    if (token && accountId) return 'signed_in';
    return accountId ? 'reauth_required' : 'signed_out';
  }

  /** 서버가 지금 토큰을 거절했거나(네트워크 오류·5xx·시간초과는 여기에 오지 않는다) 계정 삭제를 받아들였다. */
  async function rejected(token: string, error: unknown) {
    // 이전 토큰으로 보낸 늦은 요청이 지금 세션을 바꾸지 않게 한다.
    if ((await kv.get(TOKEN)) !== token) return;
    if (error === 'session_invalid') {
      await kv.delete(TOKEN);
      changed();
    } else if (error === 'account_deleted') {
      const accountId = await kv.get(ACCOUNT_ID);
      // 정리 뒤에 토큰을 지운다. 도중에 앱이 꺼지면 다음 시작에서 같은 응답을 받아 다시 정리한다.
      if (accountId) {
        await device.forgetAccount(accountId);
        const { [accountId]: _, ...rest } = await accounts();
        await kv.set(ACCOUNTS, JSON.stringify(rest));
      }
      await release();
    }
  }

  /** 로그인 성공. 다른 계정으로 들어오면 이전 계정의 숨겨 둔 최근 본 사본을 지운다(보내지 못한 자료는 남긴다). */
  async function signedIn(accountId: string, token: string, info: AccountInfo) {
    const previous = await kv.get(ACCOUNT_ID);
    if (previous && previous !== accountId) await device.clearRecent(previous);
    await remember(accountId, info);
    await kv.set(ACCOUNT_ID, accountId);
    await kv.set(TOKEN, token);
    changed();
  }

  // 모든 API 응답을 본다. 보관 코어의 어느 요청이 401을 받아도 같은 전이를 한다.
  api.use({
    async onResponse({ request, response }) {
      if (response.status !== 401) return undefined;
      const token = request.headers.get('Authorization')?.replace(/^Bearer /, '');
      if (!token) return undefined;
      const body = (await response.clone().json().catch(() => null)) as { error?: unknown } | null;
      await rejected(token, body?.error);
      return undefined;
    },
  });

  /** 서버 세션 폐기. 오프라인에서 연결 시도가 오래 걸려도 로그아웃을 붙잡지 않게 시간을 제한한다. */
  async function revoke(token: string) {
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), revokeTimeoutMs);
    try {
      const { response } = await api.DELETE('/api/auth/session', { headers: bearer(token), signal: abort.signal });
      return response.ok;
    } catch {
      return false;
    } finally {
      clearTimeout(timer);
    }
  }

  /** 오프라인 로그아웃에서 남은 토큰을 서버에서 폐기한다. 앱 시작·연결 복구 때 부른다. */
  async function flushRevoke() {
    const tokens = await readJson<string[]>(PENDING_REVOKE, []);
    if (!tokens.length) return;
    const left: string[] = [];
    for (const token of tokens) if (!(await revoke(token))) left.push(token);
    if (left.length) await kv.set(PENDING_REVOKE, JSON.stringify(left));
    else await kv.delete(PENDING_REVOKE);
  }

  async function deviceInstallId() {
    let id = await kv.get(DEVICE_INSTALL_ID);
    if (!id) {
      id = newId();
      await kv.set(DEVICE_INSTALL_ID, id);
    }
    return id;
  }

  /** 서버의 계정 표시 정보(이메일·로그인 수단)를 받아 둔다. 401은 응답 감시가 처리하고, 네트워크 오류는 상태를 바꾸지 않는다. */
  async function refreshProfile(token: string) {
    const { data } = await api.GET('/api/me', { headers: bearer(token) }).catch(() => ({ data: undefined }));
    // 기다리는 사이 로그아웃·다른 로그인이 있었으면 계정을 되살리지 않는다(확인 바로 뒤에 쓴다).
    if (!data || (await kv.get(TOKEN)) !== token) return;
    await kv.set(ACCOUNT_ID, data.accountId);
    await remember(data.accountId, { label: data.email ?? null, provider: data.provider });
  }

  return {
    state,

    /** 인증 상태가 바뀌면 부른다(재인증 필요·로그아웃·계정 삭제·로그인). */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    async restore(): Promise<SessionState> {
      await flushRevoke();
      const token = await kv.get(TOKEN);
      if (token) await refreshProfile(token);
      return state();
    },

    flushRevoke,

    async requestCode(email: string): Promise<Result> {
      const { error } = await api.POST('/api/auth/email/code', { body: { email } });
      return error ? { ok: false, ...error } : { ok: true };
    },

    async verifyCode(email: string, code: string): Promise<Result> {
      const { data, error } = await api.POST('/api/auth/email/session', {
        body: { email, code, deviceInstallId: await deviceInstallId() },
      });
      if (error) return { ok: false, ...error };
      await signedIn(data.accountId, data.token, { label: email.trim().toLowerCase(), provider: 'email' });
      return { ok: true };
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
      if (error) return { ok: false, ...error };
      // 표시 이메일은 공급자가 알려 준 값을 서버에서 받는다(못 받으면 다음 시작 때).
      await signedIn(data.accountId, data.token, { label: null, provider });
      await refreshProfile(data.token);
      return { ok: true };
    },

    /** 서버 요청에 쓸 세션. 로그인 상태에서만 있다. */
    async current(): Promise<{ token: string; accountId: string } | null> {
      const { token, accountId } = await stored();
      return token && accountId ? { token, accountId } : null;
    },

    /** 새 저장을 귀속할 계정. 로그인·재인증 필요 상태에서 있다. */
    owner: () => kv.get(ACCOUNT_ID),

    /** 이 기기에서 로그인했던 계정들의 표시 정보 */
    accounts,

    /**
     * 계정 삭제. 서버가 접근을 막았다고 답한 뒤에만 `account_deleted`와 같은 정리(이 계정의 기기 자료·토큰 삭제)를 한다.
     * 응답을 못 받은 삭제를 다시 보내면 서버가 `account_deleted`로 답하고, 응답 감시가 같은 정리를 한다.
     * 오프라인·서버 오류면 아무것도 바꾸지 않는다.
     */
    async deleteAccount(): Promise<'deleted' | 'offline' | 'failed'> {
      const { token } = await stored();
      if (!token) return 'failed';
      const response = await api
        .DELETE('/api/me', { headers: bearer(token) })
        .then((r) => r.response)
        .catch(() => null);
      if (!response) return 'offline';
      if (response.ok) await rejected(token, 'account_deleted');
      return (await state()) === 'signed_out' ? 'deleted' : 'failed';
    },

    /**
     * 로그아웃: 서버 세션 폐기 시도(오프라인이면 다음 연결 때) → 최근 본 사본 삭제 → 토큰 삭제.
     * 보내지 못한 자료는 이 계정에 남는다.
     */
    async logout() {
      const { token, accountId } = await stored();
      if (token && !(await revoke(token))) {
        await kv.set(PENDING_REVOKE, JSON.stringify([...(await readJson<string[]>(PENDING_REVOKE, [])), token]));
      }
      if (accountId) await device.clearRecent(accountId);
      await release();
    },
  };
}

export type SessionCore = ReturnType<typeof createSessionCore>;
