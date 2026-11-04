import createClient from 'openapi-fetch';
import type { paths } from '../api/schema';
import { type Files, type Sql, createStore } from './store';

// S2 경계: 파일 시스템은 메모리 구현, SQLite는 Node 내장 SQLite(22.13 이상), API는 생성된 클라이언트에 가짜 서버를 꽂는다.

// 앱 tsconfig에는 Node 타입이 없어 쓰는 부분만 적는다.
type DatabaseSync = {
  exec(source: string): void;
  prepare(source: string): {
    run(...params: unknown[]): unknown;
    get(...params: unknown[]): unknown;
    all(...params: unknown[]): unknown[];
  };
};
const { DatabaseSync } = require('node:sqlite') as { DatabaseSync: new (path: string) => DatabaseSync };

function memoryFiles() {
  const data = new Map<string, string>();
  const files: Files = {
    write: async (path, content) => void data.set(path, content),
    read: async (path) => {
      const value = data.get(path);
      if (value === undefined) throw new Error(`missing ${path}`);
      return value;
    },
    move: async (from, to) => {
      data.set(to, await files.read(from));
      data.delete(from);
    },
    remove: async (path) => void data.delete(path),
    list: async (dir) => [...data.keys()].filter((p) => p.startsWith(`${dir}/`)).map((p) => p.slice(dir.length + 1)),
  };
  return { files, data };
}

function nodeSql(db = new DatabaseSync(':memory:')): Sql & { db: DatabaseSync } {
  return {
    db,
    execAsync: async (source) => db.exec(source),
    runAsync: async (source, params) => db.prepare(source).run(...params),
    getAllAsync: async <T>(source: string, params: (string | number | null)[]) =>
      db.prepare(source).all(...params) as T[],
  };
}

function fakeServer() {
  const saved = new Map<string, { accountId: string; text: string; savedAt: string }>();
  const calls: string[] = [];
  const rejected = new Set<string>();
  const loseResponseFor = new Set<string>();
  let online = true;
  let wifi = true;
  let full = false;
  const fetch = async (req: Request) => {
    if (!online) throw new TypeError('Network request failed');
    const url = new URL(req.url);
    const accountId = req.headers.get('Authorization')?.replace('Bearer token-', '') ?? '';
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const id = url.pathname.match(/^\/api\/materials\/(.+)$/)?.[1];
    if (id && req.method === 'PUT') {
      calls.push(id);
      if (rejected.has(id)) return json(500, {});
      if (full && !saved.has(id)) return json(507, { error: 'server_storage_full' });
      const form = (await req.formData()) as unknown as { get(name: string): unknown };
      saved.set(id, { accountId, text: String(form.get('text')), savedAt: String(form.get('savedAt')) });
      if (loseResponseFor.delete(id)) throw new TypeError('Network request failed');
      return json(200, { id, transferState: 'server_saved' });
    }
    if (id) {
      const m = saved.get(id);
      return m ? json(200, { id, kind: 'text', inputPath: 'text_input', processing: 'organizing', ...m }) : json(404, {});
    }
    if (url.pathname === '/api/materials') {
      const materials = [...saved.entries()]
        .filter(([, m]) => m.accountId === accountId)
        .map(([mid, m]) => ({ id: mid, kind: 'text', savedAt: m.savedAt, preview: m.text, processing: 'organizing' }));
      return json(200, { materials });
    }
    return json(404, {});
  };
  return {
    api: createClient<paths>({ baseUrl: 'http://repick.test', fetch }),
    network: { state: async () => ({ online, wifi }) },
    saved,
    calls,
    setOnline: (value: boolean) => (online = value),
    setWifi: (value: boolean) => (wifi = value),
    setFull: (value: boolean) => (full = value),
    reject: (id: string) => rejected.add(id),
    loseResponse: (id: string) => loseResponseFor.add(id),
  };
}

function setup({
  files = memoryFiles(),
  sql = nodeSql(),
  server = fakeServer(),
  accountId = 'a1',
  recentLimitBytes = undefined as number | undefined,
} = {}) {
  let n = 0;
  let clock = Date.parse('2026-11-03T00:00:00Z');
  const store = createStore({
    files: files.files,
    sql,
    api: server.api,
    auth: { current: async () => ({ token: `token-${accountId}`, accountId }) },
    network: server.network,
    recentLimitBytes,
    newId: () => `${accountId}-id-${++n}`,
    now: () => new Date((clock += 1000)),
  });
  return { store, files, sql, server };
}

test('saving writes the file, then commits the row, then reports saved', async () => {
  const { store, files, sql, server } = setup();
  server.setOnline(false);
  await store.init();

  const { id } = await store.saveText('제주 카페 메모');

  expect(files.data.get(`originals/${id}`)).toBe('제주 카페 메모');
  expect([...files.data.keys()].some((p) => p.startsWith('tmp/'))).toBe(false);
  expect(sql.db.prepare('select transfer_state from materials where id = ?').get(id)).toEqual({
    transfer_state: 'device_saved',
  });
});

test('a failed file write leaves no row and no files', async () => {
  const { store, files, sql } = setup();
  await store.init();
  files.files.move = async () => {
    throw new Error('disk full');
  };

  await expect(store.saveText('사라지면 안 되는 메모')).rejects.toThrow('disk full');

  expect(sql.db.prepare('select count(*) as n from materials').get()).toEqual({ n: 0 });
  expect(files.data.size).toBe(0);
});

test('a failed row commit removes the confirmed file', async () => {
  const { store, files, sql } = setup();
  await store.init();
  sql.db.exec('drop table materials');

  await expect(store.saveText('메모')).rejects.toThrow();

  expect(files.data.size).toBe(0);
});

test('the device copy is removed only after the server confirms server_saved', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('메모');
  await store.sendPending();
  expect(files.data.has(`originals/${id}`)).toBe(true);
  expect(await store.pending()).toMatchObject([{ id, transferState: 'device_saved' }]);

  server.setOnline(true);
  await store.sendPending();

  expect(server.saved.get(id)).toMatchObject({ text: '메모', accountId: 'a1' });
  expect(files.data.has(`originals/${id}`)).toBe(false);
  expect(await store.pending()).toEqual([]);
  expect(await store.serverList()).toMatchObject([{ id, processing: 'organizing' }]);
});

test('saving while online sends right away and the same id is never sent twice', async () => {
  const { store, server } = setup();
  await store.init();

  const { id } = await store.saveText('바로 보내기');
  await store.sendPending();
  await store.sendPending();

  expect(server.calls).toEqual([id]);
});

test('detail uses the device copy before it is sent and the server after', async () => {
  const { store, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('원본 글');
  expect(await store.detail(id)).toEqual({ source: 'device', snapshot: { title: '원본 글', text: '원본 글' } });

  server.setOnline(true);
  await store.sendPending();

  expect(await store.detail(id)).toEqual({ source: 'server', snapshot: { title: '원본 글', text: '원본 글' } });
});

test('startup removes files without rows, marks rows without files as lost, and resumes interrupted sends', async () => {
  const files = memoryFiles();
  const sql = nodeSql();
  const server = fakeServer();
  server.setOnline(false);
  const first = setup({ files, sql, server });
  await first.store.init();
  const kept = await first.store.saveText('남은 메모');
  const lost = await first.store.saveText('파일이 사라진 메모');
  files.data.delete(`originals/${lost.id}`);
  files.data.set('originals/orphan', '행 없는 파일');
  files.data.set('tmp/half-written', '쓰다 만 파일');
  sql.db.prepare(`update materials set transfer_state = 'sending' where id = ?`).run(kept.id);

  await setup({ files, sql, server }).store.init();

  expect([...files.data.keys()]).toEqual([`originals/${kept.id}`]);
  const pending = await first.store.pending();
  expect(pending.find((m) => m.id === lost.id)).toMatchObject({ originalLost: true });
  expect(pending.find((m) => m.id === kept.id)).toMatchObject({ transferState: 'device_saved', originalLost: false });
});

test('only the current account sees and sends its pending materials', async () => {
  const files = memoryFiles();
  const sql = nodeSql();
  const server = fakeServer();
  server.setOnline(false);
  const a = setup({ files, sql, server, accountId: 'a1' });
  await a.store.init();
  await a.store.saveText('a1의 메모');
  const b = setup({ files, sql, server, accountId: 'b2' });

  expect(await b.store.pending()).toEqual([]);
  server.setOnline(true);
  await b.store.sendPending();
  expect(server.calls).toEqual([]);
});

test('a material the server rejects does not hold back the ones saved after it', async () => {
  const { store, server } = setup();
  server.setOnline(false);
  await store.init();
  const rejected = await store.saveText('거절될 메모');
  const next = await store.saveText('다음 메모');
  server.reject(rejected.id);
  server.setOnline(true);

  await store.sendPending();

  expect(server.saved.has(next.id)).toBe(true);
  expect(await store.pending()).toMatchObject([
    { id: rejected.id, transferState: 'device_saved', waitReason: 'failed_retryable' },
  ]);
});

test('a pending material whose file vanished is marked lost and does not stop the rest', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const lost = await store.saveText('사라질 메모');
  const next = await store.saveText('다음 메모');
  files.data.delete(`originals/${lost.id}`);
  server.setOnline(true);

  await store.sendPending();

  expect(server.saved.has(next.id)).toBe(true);
  expect(await store.pending()).toMatchObject([{ id: lost.id, originalLost: true }]);
});

test('saving offline waits for the network, then sends on recovery and removes the copy', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('오프라인 메모');
  await store.sendPending();
  expect(await store.pending()).toMatchObject([{ id, waitReason: 'waiting_network' }]);

  server.setOnline(true);
  await store.sendPending();

  expect(server.saved.get(id)).toMatchObject({ text: '오프라인 메모' });
  expect(files.data.has(`originals/${id}`)).toBe(false);
  expect(await store.pending()).toEqual([]);
});

test('a lost response keeps the copy and the resend with the same id does not duplicate', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('응답이 사라질 메모');
  await store.sendPending();
  server.setOnline(true);
  server.loseResponse(id);

  await store.sendPending();
  expect(files.data.has(`originals/${id}`)).toBe(true);
  expect(await store.pending()).toMatchObject([{ id, waitReason: 'waiting_network' }]);

  await store.sendPending();
  expect(server.calls).toEqual([id, id]);
  expect(server.saved.size).toBe(1);
  expect(files.data.has(`originals/${id}`)).toBe(false);
});

test('with mobile data upload off, materials wait for Wi-Fi', async () => {
  const { store, server } = setup();
  await store.init();
  expect(await store.cellularUpload()).toBe(true);
  await store.setCellularUpload(false);
  server.setWifi(false);

  const { id } = await store.saveText('Wi-Fi에서만');
  await store.sendPending();
  expect(server.calls).toEqual([]);
  expect(await store.pending()).toMatchObject([{ id, waitReason: 'waiting_wifi' }]);

  server.setWifi(true);
  await store.sendPending();
  expect(server.saved.has(id)).toBe(true);
});

test('when the server is full, new originals stay on the device waiting for space', async () => {
  const { store, files, server } = setup();
  await store.init();
  const before = await store.saveText('이미 보관된 메모');
  await store.sendPending();
  server.setFull(true);
  server.setOnline(false);
  const a = await store.saveText('공간을 기다릴 메모 1');
  const b = await store.saveText('공간을 기다릴 메모 2');
  server.setOnline(true);

  await store.sendPending();

  expect(server.saved.has(before.id)).toBe(true);
  expect(files.data.has(`originals/${a.id}`)).toBe(true);
  expect((await store.pending()).map((m) => [m.id, m.waitReason])).toEqual([
    [b.id, 'waiting_server_space'],
    [a.id, 'waiting_server_space'],
  ]);
});

test('the resume notice appears once per batch of waiting materials', async () => {
  const { store, server } = setup();
  const notices: number[] = [];
  store.onResume((count) => notices.push(count));
  await store.init();
  await store.saveText('바로 보내진 메모');
  await store.sendPending();
  expect(notices).toEqual([]);

  server.setOnline(false);
  await store.saveText('대기 1');
  await store.saveText('대기 2');
  await store.sendPending();
  server.setOnline(true);
  await Promise.all([store.sendPending(), store.sendPending()]);
  await store.sendPending();

  expect(notices).toEqual([2]);
});

test('pending materials can be deleted offline and are gone for good', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('지울 메모');

  await store.deletePending(id);

  expect(await store.pending()).toEqual([]);
  expect(files.data.size).toBe(0);
  server.setOnline(true);
  await store.sendPending();
  expect(server.calls).toEqual([]);
});

test('details opened online stay readable offline; others are unavailable', async () => {
  const { store, server } = setup();
  await store.init();
  const seen = await store.saveText('본 적 있는 메모');
  const unseen = await store.saveText('안 본 메모');
  await store.sendPending();
  await store.detail(seen.id);

  server.setOnline(false);

  expect(await store.detail(seen.id)).toEqual({
    source: 'recent',
    snapshot: { title: '본 적 있는 메모', text: '본 적 있는 메모' },
  });
  expect(await store.detail(unseen.id)).toEqual({ source: 'unavailable' });
});

test('recent copies over the limit are evicted oldest-viewed first, never unsent originals', async () => {
  const snapshotBytes = new TextEncoder().encode(JSON.stringify({ title: 'x1', text: 'x1' })).length;
  const { store, files, server } = setup({ recentLimitBytes: snapshotBytes * 2 });
  await store.init();
  const ids = [];
  for (const text of ['x1', 'x2', 'x3']) ids.push((await store.saveText(text)).id);
  await store.sendPending();
  server.setOnline(false);
  const unsent = await store.saveText('미전송');
  server.setOnline(true);
  server.reject(unsent.id);
  for (const id of ids) await store.detail(id);

  server.setOnline(false);

  expect(await store.detail(ids[0])).toEqual({ source: 'unavailable' });
  expect((await store.detail(ids[1])).source).toBe('recent');
  expect((await store.detail(ids[2])).source).toBe('recent');
  expect(files.data.get(`originals/${unsent.id}`)).toBe('미전송');
});

test('a database from the previous app version is upgraded and its pending rows still send', async () => {
  const sql = nodeSql();
  const files = memoryFiles();
  sql.db.exec(`
    create table materials (
      id text primary key not null, account_id text not null, kind text not null, input_path text not null,
      saved_at text not null, location_enabled integer not null default 0, original_path text not null,
      transfer_state text not null, original_lost integer not null default 0
    );
    insert into materials (id, account_id, kind, input_path, saved_at, original_path, transfer_state)
    values ('old-1', 'a1', 'text', 'text_input', '2026-11-02T00:00:00.000Z', 'originals/old-1', 'device_saved');
  `);
  files.data.set('originals/old-1', '이전 버전 메모');
  const { store, server } = setup({ sql, files });

  await store.init();
  await store.sendPending();

  expect(server.saved.get('old-1')).toMatchObject({ text: '이전 버전 메모' });
  expect(sql.db.prepare('pragma user_version').get()).toEqual({ user_version: 2 });
});
