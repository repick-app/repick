import createClient from 'openapi-fetch';
import type { paths } from '../api/schema';
import { createSessionCore as create, memoryKeyValue } from './session';
import { continueWith } from './socialSignIn';

// 기기 정리는 store.test.ts의 인증 상태 전이 시험에서 본다.
const device = { clearRecent: async () => {}, forgetAccount: async () => {} };
const createSessionCore = (deps: Omit<Parameters<typeof create>[0], 'device'>) => create({ ...deps, device });

// S2 경계: 공급자 SDK는 결과를 정해 둔 가짜, 서버는 생성된 클라이언트에 꽂은 가짜 fetch다.
function fakeServer() {
  const bodies: unknown[] = [];
  let issued = 0;
  const fetch = async (req: Request) => {
    const url = new URL(req.url);
    const json = (status: number, body?: unknown) =>
      new Response(JSON.stringify(body ?? null), { status, headers: { 'Content-Type': 'application/json' } });
    if (url.pathname === '/api/auth/nonce') return json(201, { nonce: `nonce-${++issued}` });
    const provider = url.pathname.match(/^\/api\/auth\/(google|kakao)\/session$/)?.[1];
    if (provider) {
      const body = await req.json();
      bodies.push({ provider, ...body });
      if (body.idToken !== `good-token-for-${body.nonce}`) return json(401, { error: 'identity_invalid' });
      return json(201, { token: 'session-1', accountId: '00000000-0000-0000-0000-000000000009' });
    }
    if (url.pathname === '/api/me') {
      return req.headers.get('Authorization') === 'Bearer session-1'
        ? json(200, { accountId: '00000000-0000-0000-0000-000000000009', provider: 'google' })
        : json(401, { error: 'session_invalid' });
    }
    return json(404);
  };
  return { api: createClient<paths>({ baseUrl: 'http://repick.test', fetch }), bodies };
}

function setup() {
  const kv = memoryKeyValue();
  const server = fakeServer();
  const session = createSessionCore({ kv, api: server.api, newId: () => 'install-1' });
  return { kv, server, session };
}

// 공급자가 서버 nonce를 담아 발급한 토큰
const issued = async (nonce: string) => ({ type: 'token' as const, idToken: `good-token-for-${nonce}` });

test('a Google ID token carrying the server nonce signs in and the session survives reopening', async () => {
  const { kv, server, session } = setup();

  const outcome = await continueWith('google', issued, session);

  expect(outcome).toEqual({ ok: true });
  expect(server.bodies).toEqual([
    { provider: 'google', idToken: 'good-token-for-nonce-1', nonce: 'nonce-1', deviceInstallId: 'install-1' },
  ]);
  expect(await createSessionCore({ kv, api: server.api }).restore()).toBe('signed_in');
  expect(await session.current()).toEqual({ token: 'session-1', accountId: '00000000-0000-0000-0000-000000000009' });
});

test('cancelling the Google sheet stays signed out and says so', async () => {
  const { session } = setup();

  const outcome = await continueWith('google', async () => ({ type: 'cancelled' }), session);

  expect(outcome).toEqual({ ok: false, message: 'Google 로그인을 취소했어요.' });
  expect(await session.restore()).toBe('signed_out');
});

test('Google sign-in not set up on this build gives the reason', async () => {
  const { session } = setup();

  const outcome = await continueWith('google', async () => ({ type: 'unavailable' }), session);

  expect(outcome).toEqual({ ok: false, message: '이 앱에는 아직 Google 로그인이 설정되지 않았어요.' });
  expect(await session.restore()).toBe('signed_out');
});

test('an SDK failure gives the reason with its code', async () => {
  const { session } = setup();

  const outcome = await continueWith('google', async () => ({ type: 'failed', code: 'DEVELOPER_ERROR' }), session);

  expect(outcome).toEqual({ ok: false, message: 'Google 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요. (DEVELOPER_ERROR)' });
});

test('an SDK that throws is a failure, not a crash', async () => {
  const { session } = setup();

  const outcome = await continueWith(
    'google',
    async () => {
      throw new Error('native module missing');
    },
    session,
  );

  expect(outcome).toEqual({ ok: false, message: 'Google 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요.' });
});

test('each attempt asks the server for a fresh nonce', async () => {
  const { server, session } = setup();
  await continueWith('google', async () => ({ type: 'cancelled' }), session);

  await continueWith('google', issued, session);

  expect(server.bodies).toEqual([expect.objectContaining({ nonce: 'nonce-2' })]);
});

test('a token the server rejects stays signed out', async () => {
  const { session } = setup();

  const outcome = await continueWith('google', async () => ({ type: 'token', idToken: 'forged' }), session);

  expect(outcome).toEqual({ ok: false, message: 'Google 계정을 확인하지 못했어요. 다시 시도해 주세요.' });
  expect(await session.restore()).toBe('signed_out');
});

test('the server being unreachable stays signed out with a reason', async () => {
  const session = createSessionCore({
    kv: memoryKeyValue(),
    api: createClient<paths>({
      baseUrl: 'http://repick.test',
      fetch: async () => {
        throw new TypeError('Network request failed');
      },
    }),
  });

  const outcome = await continueWith('google', issued, session);

  expect(outcome).toEqual({ ok: false, message: '연결할 수 없어요. 잠시 후 다시 시도해 주세요.' });
});

// 카카오: 같은 nonce·세션 경로를 쓰고 이유 문구만 카카오로 바뀐다.
test('a Kakao ID token carrying the server nonce signs in through the Kakao session endpoint', async () => {
  const { kv, server, session } = setup();

  const outcome = await continueWith('kakao', issued, session);

  expect(outcome).toEqual({ ok: true });
  expect(server.bodies).toEqual([
    { provider: 'kakao', idToken: 'good-token-for-nonce-1', nonce: 'nonce-1', deviceInstallId: 'install-1' },
  ]);
  expect(await createSessionCore({ kv, api: server.api }).restore()).toBe('signed_in');
});

test('cancelling Kakao login stays signed out and says so', async () => {
  const { session } = setup();

  const outcome = await continueWith('kakao', async () => ({ type: 'cancelled' }), session);

  expect(outcome).toEqual({ ok: false, message: '카카오 로그인을 취소했어요.' });
  expect(await session.restore()).toBe('signed_out');
});

test('Kakao login not set up on this build gives the reason', async () => {
  const { session } = setup();

  const outcome = await continueWith('kakao', async () => ({ type: 'unavailable' }), session);

  expect(outcome).toEqual({ ok: false, message: '이 앱에는 아직 카카오 로그인이 설정되지 않았어요.' });
});

test('a Kakao SDK failure gives the reason with its code', async () => {
  const { session } = setup();

  const outcome = await continueWith('kakao', async () => ({ type: 'failed', code: 'KOE101' }), session);

  expect(outcome).toEqual({ ok: false, message: '카카오 로그인을 마치지 못했어요. 잠시 후 다시 시도해 주세요. (KOE101)' });
});
