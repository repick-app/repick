import createClient from 'openapi-fetch';
import type { paths } from '../api/schema';
import { createSessionCore as create, memoryKeyValue } from './session';

// 기기 정리는 보관 코어와 함께 store.test.ts의 인증 상태 전이 시험에서 본다.
const device = { clearRecent: async () => {}, forgetAccount: async () => {} };
const createSessionCore = (deps: Omit<Parameters<typeof create>[0], 'device'>) => create({ ...deps, device });

// S2 경계: 보안 저장소는 메모리 구현, API는 생성된 클라이언트에 가짜 서버를 꽂는다.
function fakeServer() {
  const tokens = new Map<string, string>();
  let online = true;
  const fetch = async (req: Request) => {
    if (!online) throw new TypeError('Network request failed');
    const url = new URL(req.url);
    const json = (status: number, body?: unknown) =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      });
    if (url.pathname === '/api/auth/google/session') {
      const body = await req.json();
      if (body.idToken !== 'good-token') return json(401, { error: 'identity_invalid' });
      const token = `token-${tokens.size}`;
      tokens.set(token, 'a@gmail.com');
      return json(201, { token, accountId: '00000000-0000-0000-0000-000000000001' });
    }
    if (url.pathname === '/api/me') {
      const email = tokens.get(req.headers.get('Authorization')?.replace('Bearer ', '') ?? '');
      return email
        ? json(200, { accountId: '00000000-0000-0000-0000-000000000001', email, provider: 'google' })
        : json(401, { error: 'session_invalid' });
    }
    return json(404);
  };
  return {
    api: createClient<paths>({ baseUrl: 'http://repick.test', fetch }),
    setOnline: (value: boolean) => (online = value),
    forgetAllSessions: () => tokens.clear(),
  };
}

test('without a stored token the app starts signed out', async () => {
  const core = createSessionCore({ kv: memoryKeyValue(), api: fakeServer().api });

  expect(await core.restore()).toBe('signed_out');
});

test('signing in keeps the session after the app reopens', async () => {
  const kv = memoryKeyValue();
  const server = fakeServer();
  const first = createSessionCore({ kv, api: server.api });
  expect(await first.signInWithIdToken('google', 'good-token', 'nonce-1')).toEqual({ ok: true });

  const reopened = createSessionCore({ kv, api: server.api });
  expect(await reopened.restore()).toBe('signed_in');
});

test('a rejected ID token reports the reason and stays signed out', async () => {
  const core = createSessionCore({ kv: memoryKeyValue(), api: fakeServer().api });

  expect(await core.signInWithIdToken('google', 'forged', 'nonce-1')).toEqual({ ok: false, error: 'identity_invalid' });
  expect(await core.restore()).toBe('signed_out');
});

test('being offline does not sign the user out', async () => {
  const kv = memoryKeyValue();
  const server = fakeServer();
  await createSessionCore({ kv, api: server.api }).signInWithIdToken('google', 'good-token', 'nonce-1');
  server.setOnline(false);

  expect(await createSessionCore({ kv, api: server.api }).restore()).toBe('signed_in');
});

test('a session the server no longer accepts needs signing in again', async () => {
  const kv = memoryKeyValue();
  const server = fakeServer();
  await createSessionCore({ kv, api: server.api }).signInWithIdToken('google', 'good-token', 'nonce-1');
  server.forgetAllSessions();

  expect(await createSessionCore({ kv, api: server.api }).restore()).toBe('reauth_required');
});
