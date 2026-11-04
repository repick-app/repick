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
  let online = true;
  const fetch = async (req: Request) => {
    if (!online) throw new TypeError('Network request failed');
    const url = new URL(req.url);
    const accountId = req.headers.get('Authorization')?.replace('Bearer token-', '') ?? '';
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    const id = url.pathname.match(/^\/api\/materials\/(.+)$/)?.[1];
    if (id && req.method === 'PUT') {
      calls.push(id);
      if (rejected.has(id)) return json(409, { error: 'material_id_taken' });
      const form = (await req.formData()) as unknown as { get(name: string): unknown };
      saved.set(id, { accountId, text: String(form.get('text')), savedAt: String(form.get('savedAt')) });
      return json(200, { id, transferState: 'server_saved' });
    }
    if (id) return json(200, { id, kind: 'text', inputPath: 'text_input', processing: 'organizing', ...saved.get(id) });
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
    saved,
    calls,
    setOnline: (value: boolean) => (online = value),
    reject: (id: string) => rejected.add(id),
  };
}

function setup({ files = memoryFiles(), sql = nodeSql(), server = fakeServer(), accountId = 'a1' } = {}) {
  let n = 0;
  let clock = Date.parse('2026-11-03T00:00:00Z');
  const store = createStore({
    files: files.files,
    sql,
    api: server.api,
    auth: { current: async () => ({ token: `token-${accountId}`, accountId }) },
    newId: () => `id-${++n}`,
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

test('reading text uses the device copy before it is sent and the server after', async () => {
  const { store, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.saveText('원본 글');
  expect(await store.readOriginalText(id)).toBe('원본 글');

  server.setOnline(true);
  await store.sendPending();

  expect(await store.readOriginalText(id)).toBe('원본 글');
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
  expect(await store.pending()).toMatchObject([{ id: rejected.id, transferState: 'device_saved' }]);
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
