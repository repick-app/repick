import createClient from 'openapi-fetch';
import type { paths } from '../api/schema';
import { createSessionCore, memoryKeyValue } from './session';
import { type Files, type NewMaterial, SendingError, type Sql, createStore } from './store';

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

const text = (value: string) => ({ kind: 'text' as const, text: value });

function memoryFiles() {
  const data = new Map<string, string>();
  /** 앱 밖 파일(사진 선택 결과 등) */
  const outside = new Map<string, string>();
  const downloads = { fetch: async (_url: string, _headers: Record<string, string>): Promise<string> => '' };
  let free = 10 * 1024 * 1024 * 1024;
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
    copyIn: async (uri, to) => {
      const value = outside.get(uri);
      if (value === undefined) throw new Error(`missing ${uri}`);
      data.set(to, value);
    },
    copy: async (from, to) => void data.set(to, await files.read(from)),
    size: async (path) => (await files.read(path)).length,
    uri: (path) => `mem://${path}`,
    formPart: async (path, _name, type) => new Blob([await files.read(path)], { type }),
    jpegPreview: async (path) => new Blob([`preview:${await files.read(path)}`], { type: 'image/jpeg' }),
    download: async (url, headers, to) => void data.set(to, await downloads.fetch(url, headers)),
    freeBytes: async () => free,
  };
  return { files, data, outside, downloads, setFree: (bytes: number) => (free = bytes) };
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
  type Saved = { accountId: string; kind: string; inputPath: string; savedAt: string; fields: Record<string, string> };
  const saved = new Map<
    string,
    Saved & { text?: string; url?: string; memo?: string; file?: string; preview?: string }
  >();
  const calls: string[] = [];
  const rejected = new Set<string>();
  const loseResponseFor = new Set<string>();
  let online = true;
  let wifi = true;
  let full = false;
  let maxOriginalBytes = 30 * 1024 * 1024;
  const organized = new Map<string, unknown>();
  const reorganized: string[] = [];
  const reanalyzed: string[] = [];
  const clues: { id: string; item: string; body: unknown }[] = [];
  const locations: { id: string; body: unknown }[] = [];
  const targetRequests: string[] = [];
  const memos: { id: string; memo: unknown }[] = [];
  const edits: { id: string; body: unknown }[] = [];
  const decisions: { id: string; body: unknown }[] = [];
  const linkDecisions: { id: string; body: unknown }[] = [];
  const linkReads: string[] = [];
  const deletedTargets: string[] = [];
  const deleteRequests: string[][] = [];
  let failEdits = false;
  let failShare = false;
  let shareMemo: string | null = '첫 메모';
  let activeShare: unknown = null;
  const shareRequests: { path: string; body: unknown }[] = [];
  // 묶음: 이름과 담긴 자료(서버 쪽 규칙 — 중복 없음, 이 계정 자료만 — 은 서버 S1이 지킨다)
  const bundles = new Map<string, { name: string; materials: Set<string>; opened: number }>();
  const bundleRequests: string[] = [];
  let failBundles = false;
  // 인증: 토큰은 `token-<계정>`이다. 계정마다 거절 사유를 정해 둘 수 있다.
  const authFailures = new Map<string, 'session_invalid' | 'account_deleted'>();
  const revoked: string[] = [];
  const deletedAccounts: string[] = [];
  let failAll = false;
  let hangRevoke = false;
  // 서버가 처리를 끝냈지만 응답이 늦게 도착하는 요청(메서드 + 경로)
  const heldResponses: { method: string; path: RegExp; gate: Promise<void> }[] = [];
  const fetch = async (req: Request) => {
    const url = new URL(req.url);
    // 요청이 들어올 때 붙잡을 것을 꺼내 둔다(동시에 온 다음 요청은 붙잡지 않는다).
    const index = heldResponses.findIndex((h) => h.method === req.method && h.path.test(url.pathname));
    const held = index >= 0 ? heldResponses.splice(index, 1)[0] : undefined;
    const response = await handle(req);
    if (held) await held.gate;
    return response;
  };
  const handle = async (req: Request) => {
    if (!online) throw new TypeError('Network request failed');
    const url = new URL(req.url);
    const accountId = req.headers.get('Authorization')?.replace('Bearer token-', '') ?? '';
    const json = (status: number, body: unknown) =>
      new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
    if (failAll) return json(503, {});
    if (url.pathname === '/api/auth/email/session') {
      const body = (await req.json()) as { email: string; code: string };
      if (body.code !== '123456') return json(400, { error: 'code_invalid' });
      const account = body.email.split('@')[0];
      authFailures.delete(account);
      return json(201, { token: `token-${account}`, accountId: account });
    }
    if (url.pathname === '/api/auth/session' && req.method === 'DELETE') {
      // 오프라인에서 연결 시도가 끝나지 않는 경우: 요청을 거둘 때까지 답하지 않는다.
      if (hangRevoke) {
        return new Promise<Response>((_, reject) =>
          req.signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError'))),
        );
      }
      revoked.push(req.headers.get('Authorization') ?? '');
      if (!authFailures.has(accountId)) authFailures.set(accountId, 'session_invalid');
      return new Response(null, { status: 204 });
    }
    const failure = authFailures.get(accountId);
    if (failure) return json(401, { error: failure });
    if (url.pathname === '/api/me' && req.method === 'DELETE') {
      deletedAccounts.push(accountId);
      authFailures.set(accountId, 'account_deleted');
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/api/me') return json(200, { accountId, email: `${accountId}@example.com`, provider: 'email' });
    const id = url.pathname.match(/^\/api\/materials\/(.+)$/)?.[1];
    if (url.pathname.startsWith('/api/suggestions')) {
      // 목적 질문 하나(근거 자료는 보낸 자료 전부). 규칙·상태 전이는 서버 S1이 지킨다.
      if (failBundles) return json(500, { error: 'suggestion_apply_failed' });
      const evidence = [...saved].filter(([, m]) => m.accountId === accountId).map(([mid]) => mid);
      const question = { id: 's1', clues: [{ id: 'c1', axis: 'region', name: '제주시' }], purpose: '제주시', applyFailed: false };
      if (url.pathname === '/api/suggestions') {
        return json(200, {
          questions: [{ ...question, status: 'shown', materialCount: evidence.length, createdAt: '2026-11-05T00:00:00Z' }],
          additions: [],
          dismissed: 0,
        });
      }
      const body = req.method === 'POST' ? ((await req.json()) as Record<string, unknown>) : {};
      if (url.pathname.endsWith('/bundle')) {
        const bid = `b${bundles.size + 1}`;
        bundles.set(bid, { name: String(body.name), materials: new Set(body.materialIds as string[]), opened: 0 });
        return json(201, { id: bid });
      }
      return json(200, {
        ...question,
        status: body.answer === 'review' ? 'accepted' : 'shown',
        suggestedName: '제주시',
        materials: evidence.map((mid) => ({
          id: mid,
          kind: 'text',
          savedAt: saved.get(mid)!.savedAt,
          hasThumbnail: !!saved.get(mid)!.file,
          processing: 'done',
        })),
      });
    }
    if (url.pathname.startsWith('/api/bundles') || /^\/api\/materials\/[^/]+\/bundles$/.test(url.pathname)) {
      bundleRequests.push(`${req.method} ${url.pathname}`);
      if (failBundles) return json(500, {});
      const body = req.method === 'GET' || req.method === 'DELETE' ? {} : ((await req.json()) as Record<string, unknown>);
      const ids = (body.ids ?? body.materialIds ?? []) as string[];
      const mine = ids.filter((mid) => saved.get(mid)?.accountId === accountId);
      const owner = url.pathname.match(/^\/api\/materials\/([^/]+)\/bundles$/);
      if (owner) {
        return json(200, {
          bundles: [...bundles].filter(([, b]) => b.materials.has(owner[1])).map(([bid, b]) => ({ id: bid, name: b.name })),
        });
      }
      if (url.pathname === '/api/bundles' && req.method === 'GET') {
        return json(200, {
          bundles: [...bundles].map(([bid, b]) => ({
            id: bid,
            name: b.name,
            materialCount: b.materials.size,
            openCount: b.opened,
            thumbnailMaterialIds: [...b.materials].filter((mid) => saved.get(mid)?.file),
          })),
        });
      }
      if (url.pathname === '/api/bundles') {
        const bid = `b${bundles.size + 1}`;
        bundles.set(bid, { name: String(body.name).trim(), materials: new Set(mine), opened: 0 });
        return json(201, { id: bid });
      }
      if (url.pathname === '/api/bundles/choices') {
        return json(200, {
          count: mine.length,
          bundles: [...bundles].map(([bid, b]) => ({
            id: bid,
            name: b.name,
            materialCount: b.materials.size,
            alreadyIn: mine.filter((mid) => b.materials.has(mid)).length,
          })),
        });
      }
      const [, bid, rest] = url.pathname.match(/^\/api\/bundles\/([^/]+)(\/.*)?$/) ?? [];
      const bundle = bundles.get(bid);
      if (!bundle) return json(404, { error: 'bundle_not_found' });
      if (!rest && req.method === 'GET') {
        return json(200, {
          id: bid,
          name: bundle.name,
          origin: 'manual',
          materials: [...bundle.materials].map((mid) => ({
            id: mid,
            kind: 'text',
            savedAt: saved.get(mid)!.savedAt,
            hasThumbnail: !!saved.get(mid)!.file,
            processing: 'done',
          })),
        });
      }
      if (!rest && req.method === 'DELETE') bundles.delete(bid);
      if (rest === '/name') bundle.name = String(body.name);
      if (rest === '/opened') bundle.opened++;
      if (rest === '/materials/remove') ids.forEach((mid) => bundle.materials.delete(mid));
      if (rest === '/materials') {
        const fresh = mine.filter((mid) => !bundle.materials.has(mid));
        fresh.forEach((mid) => bundle.materials.add(mid));
        return json(200, { added: fresh.length });
      }
      return new Response(null, { status: 204 });
    }
    if (url.pathname === '/api/targets') {
      targetRequests.push(url.search);
      return json(200, {
        targets: [{ id: 't1', name: '오름결 카페', nameConflict: false, kind: '카페', materialCount: 2 }],
        empty: [],
        kinds: [{ id: 'k1', name: '카페' }],
      });
    }
    const materialMemo = url.pathname.match(/^\/api\/materials\/([^/]+)\/memo$/);
    if (materialMemo && req.method === 'PUT') {
      const m = saved.get(materialMemo[1]);
      if (!m || m.accountId !== accountId) return json(404, { error: 'material_not_found' });
      const body = (await req.json()) as { memo: string | null };
      m.memo = body.memo ?? undefined;
      return json(200, { id: materialMemo[1], memo: body.memo });
    }
    const share = url.pathname.match(/^\/api\/targets\/t1\/share(\/options|\/preview)?$/);
    if (share) {
      if (failShare) return json(500, {});
      const content = (memo: string | null) => ({
        targetName: '오름결 카페',
        kinds: [],
        includeAi: false,
        includeMemo: true,
        memo,
        entries: [{ id: 'e1', materialId: 'm1', kind: 'image', linkFailed: false, hasImage: true, camera: true }],
      });
      if (share[1] === '/options') {
        return json(200, {
          targetName: '오름결 카페',
          memo: null,
          materials: [
            {
              material: { id: 'm1', kind: 'image', savedAt: '2026-11-05T00:00:00Z', hasThumbnail: true, processing: 'done' },
              selectable: true,
              alsoShows: ['가방'],
            },
          ],
        });
      }
      if (share[1] === '/preview') {
        shareRequests.push({ path: 'preview', body: await req.json() });
        return json(200, { content: content(shareMemo), fingerprint: `fp-${shareMemo}`, warnings: [] });
      }
      if (req.method === 'POST') {
        const body = (await req.json()) as { fingerprint: string };
        shareRequests.push({ path: 'create', body });
        if (body.fingerprint !== `fp-${shareMemo}`) return json(409, { error: 'share_preview_stale' });
        activeShare = {
          url: 'http://repick.test/s/tok',
          createdAt: '2026-11-05T00:00:00Z',
          updatedAt: '2026-11-05T00:00:00Z',
          content: content(shareMemo),
          held: [],
          changes: [],
        };
        return json(201, activeShare);
      }
      if (req.method === 'PUT') {
        const body = (await req.json()) as { fingerprint: string };
        shareRequests.push({ path: 'refresh', body });
        if (body.fingerprint !== `fp-${shareMemo}`) return json(409, { error: 'share_preview_stale' });
        activeShare = { ...(activeShare as object), updatedAt: '2026-11-06T00:00:00Z', content: content(shareMemo) };
        return json(200, activeShare);
      }
      if (req.method === 'DELETE') {
        if (!activeShare) return json(404, { error: 'share_not_found' });
        activeShare = null;
        return new Response(null, { status: 204 });
      }
      return json(200, { page: activeShare });
    }
    const memo = url.pathname.match(/^\/api\/targets\/([^/]+)\/memo$/);
    if (memo && req.method === 'PUT') {
      const body = (await req.json()) as { memo: unknown };
      memos.push({ id: memo[1], memo: body.memo });
      return json(200, { id: memo[1], memo: body.memo });
    }
    const itemLink = url.pathname.match(/^\/api\/items\/([^/]+)\/link$/);
    if (itemLink) {
      const comparison = { itemId: itemLink[1], materialId: 'm1', name: '르메르 크루아상 백', clues: ['반달 모양'], otherItems: ['뉴발란스 530'], current: null, needsConfirmation: false, candidates: [], picked: null, deferred: false };
      if (req.method === 'GET') {
        linkReads.push(url.search);
        return json(200, comparison);
      }
      if (failEdits) return json(500, {});
      const body = (await req.json()) as { targetId?: string; confirmed?: boolean };
      if (body.targetId === 't-clash' && !body.confirmed) return json(409, { error: 'link_conflict' });
      linkDecisions.push({ id: itemLink[1], body });
      return json(200, comparison);
    }
    const target = url.pathname.match(/^\/api\/targets\/([^/]+)$/);
    if (target && req.method === 'DELETE') {
      if (failEdits) return json(500, {});
      deletedTargets.push(target[1]);
      return new Response(null, { status: 204 });
    }
    if (target) {
      return target[1] === 't1'
        ? json(200, { id: 't1', name: '오름결 카페', targetType: 'place', memo: null, materials: [] })
        : json(404, { error: 'target_not_found' });
    }
    const clue = url.pathname.match(/^\/api\/materials\/([^/]+)\/items\/([^/]+)\/clues$/);
    if (clue && req.method === 'POST') {
      if (failEdits) return json(500, {});
      clues.push({ id: clue[1], item: clue[2], body: await req.json() });
      return new Response(null, { status: 202 });
    }
    const location = url.pathname.match(/^\/api\/materials\/([^/]+)\/location$/);
    if (location && req.method === 'PUT') {
      if (failEdits) return json(500, {});
      locations.push({ id: location[1], body: await req.json() });
      return json(200, { id: location[1] });
    }
    const reorganize = url.pathname.match(/^\/api\/materials\/([^/]+)\/organize$/);
    if (reorganize && req.method === 'POST') {
      reorganized.push(reorganize[1]);
      return new Response(null, { status: 202 });
    }
    const action = url.pathname.match(/^\/api\/materials\/([^/]+)\/(organization|proposals|reanalyze)$/);
    if (action?.[2] === 'reanalyze') {
      reanalyzed.push(action[1]);
      return new Response(null, { status: 202 });
    }
    if (action) {
      if (failEdits) return json(500, {});
      (action[2] === 'organization' ? edits : decisions).push({ id: action[1], body: await req.json() });
      return json(200, { id: action[1] });
    }
    if (url.pathname === '/api/review') {
      return json(200, {
        badge: 1,
        materials: [
          {
            material: { id: 'm1', kind: 'text', savedAt: '2026-11-05T00:00:00Z', hasThumbnail: false, processing: 'done' },
            tasks: [{ category: 'confirm', kind: 'value_proposal', itemId: null, itemName: null, count: 1 }],
          },
        ],
      });
    }
    if (url.pathname === '/api/values') {
      return json(200, { values: url.searchParams.get('field') === 'keyword' ? ['제주'] : ['카페', '북카페'] });
    }
    if (url.pathname === '/api/materials/delete-preview' || url.pathname === '/api/materials/delete') {
      const { ids } = (await req.json()) as { ids: string[] };
      const mine = ids.filter((mid) => saved.get(mid)?.accountId === accountId);
      if (url.pathname.endsWith('preview')) {
        return json(200, {
          count: mine.length,
          impacts: mine.length ? [{ kind: 'last_material', id: 't1', name: '책방 무사', fields: [] }] : [],
        });
      }
      if (failEdits) return json(500, {});
      deleteRequests.push(ids);
      for (const mid of mine) saved.delete(mid);
      return new Response(null, { status: 204 });
    }
    if (id && req.method === 'PUT') {
      calls.push(id);
      if (rejected.has(id)) return json(500, {});
      if (full && !saved.has(id)) return json(507, { error: 'server_storage_full' });
      const form = (await req.formData()) as unknown as {
        get(name: string): unknown;
        entries(): IterableIterator<[string, unknown]>;
      };
      const fields: Record<string, string> = {};
      let file: string | undefined;
      let preview: string | undefined;
      for (const [key, value] of form.entries()) {
        if (typeof value === 'string') fields[key] = value;
        else if (key === 'preview') preview = await (value as Blob).text();
        else file = await (value as Blob).text();
      }
      saved.set(id, {
        accountId,
        kind: fields.kind,
        inputPath: fields.inputPath,
        savedAt: fields.savedAt,
        text: fields.text,
        url: fields.url,
        memo: fields.memo,
        file,
        preview,
        fields,
      });
      if (loseResponseFor.delete(id)) throw new TypeError('Network request failed');
      return json(200, { id, transferState: 'server_saved' });
    }
    const download = url.pathname.match(/^\/api\/materials\/([^/]+)\/(original|thumbnail)$/);
    if (download) {
      const m = saved.get(download[1]);
      if (!m?.file || m.accountId !== accountId) return json(404, { error: 'material_not_found' });
      return new Response(download[2] === 'original' ? m.file : `thumb:${m.file}`);
    }
    if (id) {
      const m = saved.get(id);
      return m && m.accountId === accountId
        ? json(200, {
            id,
            kind: m.kind,
            inputPath: m.inputPath,
            savedAt: m.savedAt,
            text: m.text,
            url: m.url,
            memo: m.memo,
            contentType: m.file ? (m.file.startsWith('HEIC') ? 'image/heic' : 'image/png') : undefined,
            hasThumbnail: !!m.file,
            locationEnabled: m.fields.locationEnabled === 'true',
            processing: organized.has(id) ? 'done' : 'problem',
            problem: organized.has(id) ? null : { stage: 'A', errorClass: 'transient' },
            organization: organized.get(id) ?? null,
            link: m.kind === 'link' ? { status: 'failed', error: 'timeout', title: null } : null,
          })
        : json(404, {});
    }
    if (url.pathname === '/api/storage/limits') return json(200, { maxOriginalBytes });
    if (url.pathname === '/api/search') {
      const q = url.searchParams.get('q') ?? '';
      const materials = [...saved.entries()]
        .filter(([, m]) => m.accountId === accountId && (m.text ?? '').includes(q))
        .map(([mid, m]) => ({
          id: mid,
          kind: m.kind,
          savedAt: m.savedAt,
          preview: m.text,
          hasThumbnail: !!m.file,
          processing: 'done',
          match: { field: 'text', value: m.text },
        }));
      return json(200, { query: q, materials, scope: ['text', 'memo'] });
    }
    if (url.pathname === '/api/search/quick-terms') return json(200, { terms: ['제주', '카페'] });
    if (url.pathname === '/api/search/conditions') {
      return json(200, {
        classes: [{ id: 'c1', axis: 'region', name: '제주특별자치도', parentId: null, materials: 2 }],
        attributes: [{ name: '대표 메뉴', value: '한라봉 에이드', materials: 1 }],
      });
    }
    if (url.pathname === '/api/search/narrow' && req.method === 'POST') {
      const body = (await req.json()) as { conditions?: unknown[] };
      const mine = [...saved.entries()].filter(([, m]) => m.accountId === accountId);
      const card = ([mid, m]: (typeof mine)[number]) => ({
        id: mid,
        kind: m.kind,
        savedAt: m.savedAt,
        preview: m.text,
        hasThumbnail: !!m.file,
        processing: 'done',
      });
      return json(200, {
        materials: mine.slice(0, 1).map((e) => ({ ...card(e), conditionMatch: { item: '카페', values: ['제주특별자치도'] } })),
        excluded: body.conditions?.length ? mine.slice(1).map(card) : [],
      });
    }
    if (url.pathname === '/api/materials') {
      const materials = [...saved.entries()]
        .filter(([, m]) => m.accountId === accountId)
        .map(([mid, m]) => ({
          id: mid,
          kind: m.kind,
          savedAt: m.savedAt,
          preview: m.text ?? m.url,
          hasThumbnail: !!m.file,
          processing: 'processing',
        }));
      return json(200, { materials });
    }
    return json(404, {});
  };
  return {
    api: createClient<paths>({ baseUrl: 'http://repick.test', fetch }),
    fetch,
    network: { state: async () => ({ online, wifi }) },
    saved,
    calls,
    setOnline: (value: boolean) => (online = value),
    setWifi: (value: boolean) => (wifi = value),
    setFull: (value: boolean) => (full = value),
    reject: (id: string) => rejected.add(id),
    loseResponse: (id: string) => loseResponseFor.add(id),
    setMaxOriginalBytes: (bytes: number) => (maxOriginalBytes = bytes),
    organize: (id: string, organization: unknown) => organized.set(id, organization),
    reorganized,
    reanalyzed,
    clues,
    locations,
    targetRequests,
    memos,
    edits,
    decisions,
    linkDecisions,
    linkReads,
    deletedTargets,
    deleteRequests,
    setFailEdits: (value: boolean) => (failEdits = value),
    setFailShare: (value: boolean) => (failShare = value),
    setShareMemo: (value: string | null) => (shareMemo = value),
    shareRequests,
    bundles,
    bundleRequests,
    setFailBundles: (value: boolean) => (failBundles = value),
    /** 이 계정의 세션을 서버가 더 받지 않는다(재인증 필요 또는 계정 삭제). */
    rejectSessions: (account: string, reason: 'session_invalid' | 'account_deleted') => authFailures.set(account, reason),
    revoked,
    deletedAccounts,
    setFailAll: (value: boolean) => (failAll = value),
    setHangRevoke: (value: boolean) => (hangRevoke = value),
    /** 다음 한 요청은 서버에서 처리하되 응답을 붙잡아 둔다. 돌려준 함수를 부르면 응답한다. */
    holdResponse: (method: string, path: RegExp) => {
      let release = () => {};
      heldResponses.push({ method, path, gate: new Promise((resolve) => (release = resolve)) });
      return release;
    },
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
  files.downloads.fetch = async (url, headers) => (await server.fetch(new Request(url, { headers }))).text();
  const store = createStore({
    baseUrl: 'http://repick.test',
    files: files.files,
    sql,
    api: server.api,
    auth: { current: async () => ({ token: `token-${accountId}`, accountId }), owner: async () => accountId },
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

  const { id } = await store.save(text('제주 카페 메모'));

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

  await expect(store.save(text('사라지면 안 되는 메모'))).rejects.toThrow('disk full');

  expect(sql.db.prepare('select count(*) as n from materials').get()).toEqual({ n: 0 });
  expect(files.data.size).toBe(0);
});

test('a failed row commit removes the confirmed file', async () => {
  const { store, files, sql } = setup();
  await store.init();
  sql.db.exec('drop table materials');

  await expect(store.save(text('메모'))).rejects.toThrow();

  expect(files.data.size).toBe(0);
});

test('the device copy is removed only after the server confirms server_saved', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.save(text('메모'));
  await store.sendPending();
  expect(files.data.has(`originals/${id}`)).toBe(true);
  expect(await store.pending()).toMatchObject([{ id, transferState: 'device_saved' }]);

  server.setOnline(true);
  await store.sendPending();

  expect(server.saved.get(id)).toMatchObject({ text: '메모', accountId: 'a1' });
  expect(files.data.has(`originals/${id}`)).toBe(false);
  expect(await store.pending()).toEqual([]);
  expect(await store.serverList()).toMatchObject([{ id, processing: 'processing' }]);
});

test('saving while online sends right away and the same id is never sent twice', async () => {
  const { store, server } = setup();
  await store.init();

  const { id } = await store.save(text('바로 보내기'));
  await store.sendPending();
  await store.sendPending();

  expect(server.calls).toEqual([id]);
});

test('detail uses the device copy before it is sent and the server after', async () => {
  const { store, server } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.save(text('원본 글'));
  expect(await store.detail(id)).toEqual({ source: 'device', snapshot: { kind: 'text', title: '원본 글', text: '원본 글' } });

  server.setOnline(true);
  await store.sendPending();

  expect(await store.detail(id)).toMatchObject({ source: 'server', snapshot: { kind: 'text', title: '원본 글', text: '원본 글' } });
});

test('startup removes files without rows, marks rows without files as lost, and resumes interrupted sends', async () => {
  const files = memoryFiles();
  const sql = nodeSql();
  const server = fakeServer();
  server.setOnline(false);
  const first = setup({ files, sql, server });
  await first.store.init();
  const kept = await first.store.save(text('남은 메모'));
  const lost = await first.store.save(text('파일이 사라진 메모'));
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
  await a.store.save(text('a1의 메모'));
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
  const rejected = await store.save(text('거절될 메모'));
  const next = await store.save(text('다음 메모'));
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
  const lost = await store.save(text('사라질 메모'));
  const next = await store.save(text('다음 메모'));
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
  const { id } = await store.save(text('오프라인 메모'));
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
  const { id } = await store.save(text('응답이 사라질 메모'));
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

  const { id } = await store.save(text('Wi-Fi에서만'));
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
  const before = await store.save(text('이미 보관된 메모'));
  await store.sendPending();
  server.setFull(true);
  server.setOnline(false);
  const a = await store.save(text('공간을 기다릴 메모 1'));
  const b = await store.save(text('공간을 기다릴 메모 2'));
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
  await store.save(text('바로 보내진 메모'));
  await store.sendPending();
  expect(notices).toEqual([]);

  server.setOnline(false);
  await store.save(text('대기 1'));
  await store.save(text('대기 2'));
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
  const { id } = await store.save(text('지울 메모'));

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
  const seen = await store.save(text('본 적 있는 메모'));
  const unseen = await store.save(text('안 본 메모'));
  await store.sendPending();
  await store.detail(seen.id);

  server.setOnline(false);

  expect(await store.detail(seen.id)).toEqual({
    source: 'recent',
    snapshot: { kind: 'text', title: '본 적 있는 메모', text: '본 적 있는 메모' },
  });
  expect(await store.detail(unseen.id)).toEqual({ source: 'unavailable' });
});

test('recent copies over the limit are evicted oldest-viewed first, never unsent originals', async () => {
  const snapshotBytes = new TextEncoder().encode(JSON.stringify({ kind: 'text', title: 'x1', text: 'x1' })).length;
  const { store, files, server } = setup({ recentLimitBytes: snapshotBytes * 2 });
  await store.init();
  const ids = [];
  for (const value of ['x1', 'x2', 'x3']) ids.push((await store.save(text(value))).id);
  await store.sendPending();
  server.setOnline(false);
  const unsent = await store.save(text('미전송'));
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
  expect(sql.db.prepare('pragma user_version').get()).toEqual({ user_version: 5 });
});

const photo = (uri: string, extra: Partial<Extract<NewMaterial, { kind: 'image' }>> = {}) => ({
  kind: 'image' as const,
  inputPath: 'photo_import' as const,
  uri,
  mimeType: 'image/png',
  fileSize: 100,
  locationEnabled: false,
  ...extra,
});

test('each selected photo becomes its own material and is uploaded as received with capture info', async () => {
  const { store, files, server } = setup();
  await store.init();
  files.outside.set('picker://1', 'PNG-1');
  files.outside.set('picker://2', 'PNG-2');

  const a = await store.save(
    photo('picker://1', {
      capturedAt: '2026-11-02T09:30:00.000Z',
      location: { lat: 33.46, lng: 126.31 },
      locationEnabled: true,
    }),
  );
  const b = await store.save(photo('picker://2', { inputPath: 'camera', location: { lat: 1, lng: 2 } }));
  await store.sendPending();

  expect(server.saved.get(a.id)).toMatchObject({ kind: 'image', inputPath: 'photo_import', file: 'PNG-1' });
  expect(server.saved.get(a.id)?.fields).toMatchObject({
    capturedAt: '2026-11-02T09:30:00.000Z',
    captureLat: '33.46',
    captureLng: '126.31',
    locationEnabled: 'true',
  });
  expect(server.saved.get(b.id)).toMatchObject({ inputPath: 'camera', file: 'PNG-2' });
  expect(server.saved.get(b.id)?.fields.locationEnabled).toBe('false');
  expect(files.data.size).toBe(0);
});

test('a supplement photo is sent with the item it enriches; until it arrives the original shows it pending', async () => {
  const { store, files, server } = setup();
  await store.init();
  const original = await store.save(text('와인 라벨'));
  await store.sendPending();
  server.organize(original.id, { items: [{ id: 'i1' }], keywords: [], classifications: [], proposals: [] });
  await store.setCellularUpload(false);
  server.setWifi(false);
  files.outside.set('camera://1', 'PNG-1');

  const supplement = await store.save(photo('camera://1', { inputPath: 'camera', supplementForItemId: 'i1' }));
  await store.sendPending();

  expect(await store.detail(original.id)).toMatchObject({ source: 'server', pendingSupplements: ['i1'] });
  server.setWifi(true);
  await store.sendPending();
  expect(server.saved.get(supplement.id)?.fields).toMatchObject({ supplementForItemId: 'i1' });
  expect(await store.detail(original.id)).toMatchObject({ pendingSupplements: [] });
});

test('a written clue and the photo location switch go to the server, and fail loudly', async () => {
  const { store, server } = setup();
  await store.init();

  await store.addClue('m1', 'i1', '샤토 벨몽 2015');
  await store.setLocation('m1', false, true);

  expect(server.clues).toEqual([{ id: 'm1', item: 'i1', body: { text: '샤토 벨몽 2015' } }]);
  expect(server.locations).toEqual([{ id: 'm1', body: { enabled: false, reanalyze: true } }]);
  server.setFailEdits(true);
  await expect(store.addClue('m1', 'i1', '보르도')).rejects.toThrow();
  await expect(store.setLocation('m1', true, false)).rejects.toThrow();
});

test('videos, arbitrary files and oversized photos are refused before anything is written', async () => {
  const { store, files, sql } = setup();
  await store.init();
  files.outside.set('picker://video', 'MP4');

  await expect(store.save(photo('picker://video', { mimeType: 'video/mp4' }))).rejects.toMatchObject({
    reason: 'unsupported',
  });
  await expect(store.save(photo('picker://video', { mimeType: 'application/pdf' }))).rejects.toMatchObject({
    reason: 'unsupported',
  });
  await expect(store.save(photo('picker://video', { fileSize: 31 * 1024 * 1024 }))).rejects.toMatchObject({
    reason: 'too_large',
  });

  expect(files.data.size).toBe(0);
  expect(sql.db.prepare('select count(*) as n from materials').get()).toEqual({ n: 0 });
});

test('a full phone refuses the save without writing anything', async () => {
  const { store, files, sql } = setup();
  await store.init();
  files.outside.set('picker://1', 'PNG');
  files.setFree(1024);

  await expect(store.save(photo('picker://1'))).rejects.toMatchObject({ reason: 'device_full' });

  expect(files.data.size).toBe(0);
  expect(sql.db.prepare('select count(*) as n from materials').get()).toEqual({ n: 0 });
});

test('a failed photo copy leaves no row and no files', async () => {
  const { store, files, sql } = setup();
  await store.init();

  await expect(store.save(photo('picker://gone'))).rejects.toThrow('missing');

  expect(files.data.size).toBe(0);
  expect(sql.db.prepare('select count(*) as n from materials').get()).toEqual({ n: 0 });
});

test('links are saved with an optional memo and must be web addresses', async () => {
  const { store, server } = setup();
  await store.init();

  const { id } = await store.save({ kind: 'link', url: ' https://example.com/cafe ', memo: '주말에 가 보기' });
  await store.sendPending();

  expect(server.saved.get(id)).toMatchObject({
    kind: 'link',
    inputPath: 'link_input',
    url: 'https://example.com/cafe',
    memo: '주말에 가 보기',
  });
  await expect(store.save({ kind: 'link', url: 'javascript:alert(1)' })).rejects.toMatchObject({ reason: 'invalid' });

  const long = `https://example.com/${'a'.repeat(300)}`;
  const longLink = await store.save({ kind: 'link', url: long });
  await store.sendPending();
  server.setOnline(false);
  expect((await store.serverList()).find((m) => m.id === longLink.id)?.preview).toBe(long.slice(0, 200));
});

test('photo cards and details use the device copy, then the server thumbnail with the session', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  files.outside.set('picker://1', 'PNG-1');
  const { id } = await store.save(photo('picker://1'));
  expect((await store.pending())[0].image).toEqual({ uri: `mem://originals/${id}` });
  expect(await store.detail(id)).toMatchObject({ source: 'device', image: { uri: `mem://originals/${id}` } });

  server.setOnline(true);
  await store.sendPending();

  const auth = { Authorization: 'Bearer token-a1' };
  expect((await store.serverList())[0].thumbnail).toEqual({
    uri: `http://repick.test/api/materials/${id}/thumbnail`,
    headers: auth,
  });
  expect(await store.detail(id)).toMatchObject({
    source: 'server',
    image: { uri: `http://repick.test/api/materials/${id}/thumbnail`, headers: auth },
  });
  server.setOnline(false);
  expect(await store.detail(id)).toMatchObject({ source: 'recent', image: { uri: `mem://recent/${id}.jpg` } });
  expect(files.data.get(`recent/${id}.jpg`)).toBe('thumb:PNG-1');
});

test('evicting a recent photo copy removes its thumbnail file', async () => {
  const { store, files } = setup({ recentLimitBytes: 120 });
  await store.init();
  files.outside.set('picker://1', 'PNG-1');
  files.outside.set('picker://2', 'PNG-2');
  const a = await store.save(photo('picker://1'));
  const b = await store.save(photo('picker://2'));
  await store.sendPending();

  await store.detail(a.id);
  await store.detail(b.id);

  expect(files.data.has(`recent/${a.id}.jpg`)).toBe(false);
  expect(files.data.has(`recent/${b.id}.jpg`)).toBe(true);
});

test('exporting a photo for the photo library gives a file with the right extension, removed on next start', async () => {
  const { store, files, server } = setup();
  server.setOnline(false);
  await store.init();
  files.outside.set('picker://1', 'PNG-1');
  files.outside.set('picker://2', 'PNG-2');
  const local = await store.save(photo('picker://1'));
  expect(await store.exportOriginal(local.id)).toBe(`mem://exports/${local.id}.png`);
  expect(files.data.get(`exports/${local.id}.png`)).toBe('PNG-1');

  server.setOnline(true);
  const sent = await store.save(photo('picker://2'));
  await store.sendPending();
  expect(await store.exportOriginal(sent.id)).toBe(`mem://exports/${sent.id}.png`);
  expect(files.data.get(`exports/${sent.id}.png`)).toBe('PNG-2');

  await store.init();
  expect([...files.data.keys()].filter((p) => p.startsWith('exports/'))).toEqual([]);
});

test('HEIC photos are uploaded as received together with a JPEG preview for the thumbnail', async () => {
  const { store, files, server } = setup();
  await store.init();
  files.outside.set('picker://heic', 'HEIC-1');
  files.outside.set('picker://png', 'PNG-1');

  const heic = await store.save(photo('picker://heic', { mimeType: 'image/heic' }));
  const png = await store.save(photo('picker://png'));
  await store.sendPending();

  expect(server.saved.get(heic.id)).toMatchObject({ file: 'HEIC-1', preview: 'preview:HEIC-1' });
  expect(server.saved.get(png.id)?.preview).toBeUndefined();
  expect(await store.detail(heic.id)).toMatchObject({
    image: { uri: `http://repick.test/api/materials/${heic.id}/thumbnail` },
  });
  // 썸네일이 있으면 형식과 관계없이 상세도 썸네일을 쓴다(#47 “썸네일을 만들고 카드·상세에 쓴다”).
  expect(await store.detail(png.id)).toMatchObject({
    image: { uri: `http://repick.test/api/materials/${png.id}/thumbnail` },
  });
});

test('the size limit follows the server setting once it is known', async () => {
  const { store, files, server } = setup();
  await store.init();
  files.outside.set('picker://1', 'PNG-1');
  server.setMaxOriginalBytes(1000);
  await store.save(text('상한을 받아 오는 첫 전송'));
  await store.sendPending();

  await expect(store.save(photo('picker://1', { fileSize: 1001 }))).rejects.toMatchObject({ reason: 'too_large' });
  await expect(store.save(photo('picker://1', { fileSize: 1000 }))).resolves.toHaveProperty('id');
});

test('a shared photo with unknown size is still checked against the limit by its copied size', async () => {
  const { store, files, server } = setup();
  await store.init();
  files.outside.set('share://big', 'X'.repeat(1001));
  server.setMaxOriginalBytes(1000);
  await store.save(text('상한을 받아 오는 첫 전송'));
  await store.sendPending();

  await expect(store.save(photo('share://big', { fileSize: 0, inputPath: 'share_in' }))).rejects.toMatchObject({
    reason: 'too_large',
  });
  expect(await store.pending()).toHaveLength(0);
});

test('links with non-ASCII paths are accepted like the server does', async () => {
  const { store } = setup();
  await store.init();

  await expect(store.save({ kind: 'link', url: 'https://ko.wikipedia.org/wiki/제주' })).resolves.toHaveProperty('id');
  await expect(store.save({ kind: 'link', url: 'https://example.com/a b' })).rejects.toMatchObject({ reason: 'invalid' });
});

test('a material that just reached the server stays listed when the next list fetch fails', async () => {
  const { store, server } = setup();
  await store.init();
  const before = await store.save(text('먼저 보낸 메모'));
  await store.sendPending();
  expect((await store.serverList()).map((m) => m.id)).toEqual([before.id]);

  const { id } = await store.save(text('방금 보낸 메모'));
  await store.sendPending();
  server.setOnline(false);

  expect(await store.pending()).toEqual([]);
  expect(await store.serverList()).toMatchObject([
    { id, kind: 'text', preview: '방금 보낸 메모', processing: 'processing' },
    { id: before.id },
  ]);
});

test('the fallback list never shows a previous account\'s materials', async () => {
  const server = fakeServer();
  const files = memoryFiles();
  let accountId = 'a1';
  const store = createStore({
    files: files.files,
    sql: nodeSql(),
    api: server.api,
    auth: { current: async () => ({ token: `token-${accountId}`, accountId }), owner: async () => accountId },
    network: server.network,
    baseUrl: 'http://repick.test',
  });
  await store.init();
  await store.save(text('a1의 메모'));
  await store.sendPending();
  expect(await store.serverList()).toHaveLength(1);

  accountId = 'b2';
  server.setOnline(false);

  expect(await store.serverList()).toEqual([]);
});

test('a list fetched before an upload finished does not drop the newly sent material', async () => {
  const { store, server } = setup();
  await store.init();
  server.setOnline(false);
  const { id } = await store.save(text('조회 도중 보낸 메모'));
  await store.sendPending();
  server.setOnline(true);

  const release = server.holdResponse('GET', /^\/api\/materials$/);
  const listing = store.serverList(); // 보내기 전 상태의 목록
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.sendPending();
  release();
  await listing;
  server.setOnline(false);

  const list = await store.serverList();
  expect(list.map((m) => m.id)).toEqual([id]);
  expect(list[0].preview).toBe('조회 도중 보낸 메모');
  list.pop();
  expect(await store.serverList()).toHaveLength(1);
});

test('a stale list response that arrives late does not overwrite a newer one', async () => {
  const { store, server } = setup();
  await store.init();
  server.setOnline(false);
  const { id } = await store.save(text('나중 목록에만 있는 메모'));
  await store.sendPending();
  server.setOnline(true);

  const releaseOlder = server.holdResponse('GET', /^\/api\/materials$/);
  const older = store.serverList(); // 보내기 전 상태로 계산되고 응답이 늦는다
  await new Promise((resolve) => setTimeout(resolve, 0));
  await store.sendPending();
  expect((await store.serverList()).map((m) => m.id)).toEqual([id]); // 더 새 목록이 먼저 도착
  releaseOlder();
  await older;
  server.setOnline(false);

  expect((await store.serverList()).map((m) => m.id)).toEqual([id]);
});

test('after an offline cold start the last server list is still shown so recent copies can be opened', async () => {
  const sql = nodeSql();
  const files = memoryFiles();
  const server = fakeServer();
  const first = setup({ sql, files, server });
  await first.store.init();
  const { id } = await first.store.save(text('어제 본 메모'));
  await first.store.sendPending();
  await first.store.serverList();
  await first.store.detail(id);
  server.setOnline(false);

  const reopened = setup({ sql, files, server });
  await reopened.store.init();

  expect((await reopened.store.serverList()).map((m) => m.id)).toEqual([id]);
  expect((await reopened.store.detail(id)).source).toBe('recent');
  expect(JSON.stringify(sql.db.prepare('select value from settings').all())).not.toContain('token-');
});

test('a just-viewed copy larger than the whole limit is kept and older copies are evicted', async () => {
  const { store, server } = setup({ recentLimitBytes: 50 });
  await store.init();
  const older = await store.save(text('작은 메모'));
  const big = await store.save(text('큰 메모 '.repeat(40)));
  await store.sendPending();
  await store.detail(older.id);
  await store.detail(big.id);
  server.setOnline(false);

  expect((await store.detail(big.id)).source).toBe('recent');
  expect((await store.detail(older.id)).source).toBe('unavailable');
});

test('a migration that fails halfway is rolled back so the next start can finish it', async () => {
  const sql = nodeSql();
  sql.db.exec(`
    create table materials (
      id text primary key not null, account_id text not null, kind text not null, input_path text not null,
      saved_at text not null, location_enabled integer not null default 0, original_path text not null,
      transfer_state text not null, original_lost integer not null default 0
    );
    create table recent_views (stray integer);
  `);
  await expect(setup({ sql }).store.init()).rejects.toThrow();

  sql.db.exec('drop table recent_views');
  await setup({ sql }).store.init();

  expect(sql.db.prepare('pragma user_version').get()).toEqual({ user_version: 5 });
});

const ORGANIZATION = {
  descriptiveTitle: { key: '', value: '제주 애월 카페 소개', basis: 'inferred' },
  summary: { key: '', value: '바다가 보이는 카페', basis: 'inferred' },
  keywords: [{ key: '', value: '카페', basis: 'inferred' }],
  items: [],
};

test('detail carries the organized content and keeps it in the recent copy for offline reading', async () => {
  const { store, server } = setup();
  await store.init();
  const { id } = await store.save(text('애월 카페'));
  await store.sendPending();
  server.organize(id, ORGANIZATION);

  expect(await store.detail(id)).toMatchObject({
    source: 'server',
    processing: 'done',
    snapshot: { organization: ORGANIZATION },
  });
  server.setOnline(false);

  expect(await store.detail(id)).toMatchObject({ source: 'recent', snapshot: { organization: ORGANIZATION } });
});

test('a problem shows its stage and retrying asks the server to organize again', async () => {
  const { store, server } = setup();
  await store.init();
  const { id } = await store.save(text('정리 실패할 메모'));
  await store.sendPending();
  expect(await store.detail(id)).toMatchObject({ processing: 'problem', problem: { stage: 'A' } });
  let changed = 0;
  store.subscribe(() => changed++);

  await store.reorganize(id);

  expect(server.reorganized).toEqual([id]);
  expect(changed).toBeGreaterThan(0);
});

test('a link whose page could not be read says so in detail, also offline', async () => {
  const { store, server } = setup();
  await store.init();
  const { id } = await store.save({ kind: 'link', url: 'https://example.com/slow' });
  await store.sendPending();

  expect(await store.detail(id)).toMatchObject({
    source: 'server',
    snapshot: { url: 'https://example.com/slow', link: { status: 'failed', error: 'timeout' } },
  });
  server.setOnline(false);
  expect(await store.detail(id)).toMatchObject({ source: 'recent', snapshot: { link: { status: 'failed' } } });
});

test('shared materials are uploaded through share_in with the link that came with an image', async () => {
  const { store, files, server } = setup();
  await store.init();
  files.outside.set('share://a', 'PNG-1');

  const image = await store.save({
    kind: 'image',
    inputPath: 'share_in',
    uri: 'share://a',
    mimeType: 'image/png',
    fileSize: 10,
    locationEnabled: false,
    sharedUrl: 'https://cafe.example/bomnal',
    sharedText: '애월 카페',
  });
  const text = await store.save({ kind: 'text', text: '공유한 글', inputPath: 'share_in' });
  await store.sendPending();

  expect(server.saved.get(image.id)).toMatchObject({ inputPath: 'share_in', file: 'PNG-1' });
  expect(server.saved.get(image.id)?.fields).toMatchObject({
    sharedUrl: 'https://cafe.example/bomnal',
    sharedText: '애월 카페',
  });
  expect(server.saved.get(text.id)).toMatchObject({ kind: 'text', inputPath: 'share_in' });
});

test('search returns matching server materials with where they matched, and is unavailable offline', async () => {
  const { store, server } = setup();
  await store.init();
  await store.save(text('애월 카페 메모'));
  await store.save(text('오름 메모'));
  await store.sendPending();

  const result = await store.search('카페');
  expect(result).toMatchObject({
    scope: ['text', 'memo'],
    hits: [{ preview: '애월 카페 메모', match: { field: 'text', value: '애월 카페 메모' } }],
  });
  expect(await store.quickTerms()).toEqual(['제주', '카페']);

  server.setOnline(false);
  expect(await store.search('카페')).toBe('unavailable');
  expect(await store.quickTerms()).toEqual([]);
});

test('narrowing returns condition matches and set-aside materials, and candidates come from the library', async () => {
  const { store, server } = setup();
  await store.init();
  await store.save(text('애월 카페'));
  await store.save(text('여행 메모'));
  await store.sendPending();

  expect(await store.conditions()).toMatchObject({ classes: [{ name: '제주특별자치도', materials: 2 }] });
  const result = await store.narrow({ conditions: [{ type: 'class', id: 'c1' }] });
  expect(result).toMatchObject({
    hits: [{ conditionMatch: { item: '카페', values: ['제주특별자치도'] } }],
    excluded: [{ kind: 'text' }],
  });

  server.setOnline(false);
  expect(await store.narrow({ conditions: [] })).toBe('unavailable');
  expect(await store.conditions()).toBeNull();
});

test('editing organization sends the whole scope, and a failed save throws so the screen keeps the input', async () => {
  const { store, server } = setup();
  await store.init();
  let changed = 0;
  store.subscribe(() => changed++);
  const edit = { itemId: 'i1', name: '오름결 카페', classifications: [{ axis: 'kind' as const, value: '카페' }], attributes: [] };

  await store.editOrganization('m1', edit);
  expect(server.edits).toEqual([{ id: 'm1', body: edit }]);
  expect(changed).toBeGreaterThan(0);

  server.setFailEdits(true);
  await expect(store.editOrganization('m1', edit)).rejects.toThrow();
  server.setFailEdits(false);
  server.setOnline(false);
  await expect(store.editOrganization('m1', edit)).rejects.toThrow();
});

test('proposals are kept or applied per scope, and reanalysis can be requested', async () => {
  const { store, server } = setup();
  await store.init();

  await store.decideProposals('m1', null, 'keep');
  await store.decideProposals('m1', 'i1', 'apply');
  await store.reanalyze('m1');

  expect(server.decisions).toEqual([
    { id: 'm1', body: { itemId: null, decision: 'keep' } },
    { id: 'm1', body: { itemId: 'i1', decision: 'apply' } },
  ]);
  expect(server.reanalyzed).toEqual(['m1']);
  server.setFailEdits(true);
  await expect(store.decideProposals('m1', null, 'apply')).rejects.toThrow();
});

test('review lists what to check with the badge, and existing values are suggested; both are empty offline', async () => {
  const { store, server } = setup();
  await store.init();

  expect(await store.review()).toMatchObject({ badge: 1, materials: [{ material: { id: 'm1' } }] });
  expect(await store.existingValues('classification', 'kind', '카')).toEqual(['카페', '북카페']);

  server.setOnline(false);
  expect(await store.review()).toBe('unavailable');
  expect(await store.existingValues('keyword', '', '')).toEqual([]);
});

test('targets are listed with sort, kind and search, detail is read, and memo is saved; offline is unavailable', async () => {
  const { store, server } = setup();
  await store.init();

  expect(await store.targets({ sort: 'name', kind: 'k1', q: '카페' })).toMatchObject({
    targets: [{ id: 't1', kind: '카페', materialCount: 2 }],
    kinds: [{ name: '카페' }],
  });
  expect(server.targetRequests).toEqual(['?sort=name&kind=k1&q=%EC%B9%B4%ED%8E%98']);
  expect(await store.target('t1')).toMatchObject({ id: 't1', name: '오름결 카페' });
  expect(await store.target('missing')).toBe('unavailable');
  await store.saveTargetMemo('t1', '다음 달 다시 보기');
  expect(server.memos).toEqual([{ id: 't1', memo: '다음 달 다시 보기' }]);

  server.setOnline(false);
  expect(await store.targets({})).toBe('unavailable');
  await expect(store.saveTargetMemo('t1', 'x')).rejects.toThrow();
});

test('a memo can be added to the material itself, shows for every kind, and a failed save throws', async () => {
  const { store, server } = setup();
  await store.init();
  const { id } = await store.save(text('카페 메뉴판'));
  await store.sendPending();
  let changed = 0;
  store.subscribe(() => changed++);

  await store.saveMaterialMemo(id, '엄마 생일 선물 후보');

  expect(server.saved.get(id)?.memo).toBe('엄마 생일 선물 후보');
  expect(changed).toBeGreaterThan(0);
  expect(await store.detail(id)).toMatchObject({ source: 'server', snapshot: { kind: 'text', memo: '엄마 생일 선물 후보' } });
  server.setOnline(false);
  await expect(store.saveMaterialMemo(id, 'x')).rejects.toThrow();
});

test('a link comparison is read, decisions are sent, a clashing pick asks for confirmation, and failures throw', async () => {
  const { store, server } = setup();
  await store.init();

  expect(await store.itemLink('i1')).toMatchObject({ itemId: 'i1', otherItems: ['뉴발란스 530'] });
  await store.itemLink('i1', 't2');
  expect(server.linkReads).toEqual(['', '?target=t2']);

  expect(await store.decideLink('i1', { decision: 'link', targetId: 't1' })).toBe('applied');
  expect(await store.decideLink('i1', { decision: 'link', targetId: 't-clash' })).toBe('conflict');
  expect(await store.decideLink('i1', { decision: 'link', targetId: 't-clash', confirmed: true })).toBe('applied');
  await store.decideLink('i1', { decision: 'defer' });
  expect(server.linkDecisions.map((d) => d.body)).toEqual([
    { decision: 'link', targetId: 't1' },
    { decision: 'link', targetId: 't-clash', confirmed: true },
    { decision: 'defer' },
  ]);

  server.setFailEdits(true);
  await expect(store.decideLink('i1', { decision: 'unlink' })).rejects.toThrow();
  server.setOnline(false);
  expect(await store.itemLink('i1')).toBe('unavailable');
});

test('a target is deleted, and a failed delete throws', async () => {
  const { store, server } = setup();
  await store.init();
  let changed = 0;
  store.subscribe(() => changed++);

  await store.deleteTarget('t1');

  expect(server.deletedTargets).toEqual(['t1']);
  expect(changed).toBeGreaterThan(0);
  server.setFailEdits(true);
  await expect(store.deleteTarget('t1')).rejects.toThrow();
});

test('a link decision in flight and a failed one are kept per item until retried or cancelled', async () => {
  const { store, server } = setup();
  await store.init();

  const applying = store.decideLink('i1', { decision: 'unlink' });
  expect(store.linkState('i1')).toEqual({ state: 'applying', decision: { decision: 'unlink' } });
  await applying;
  expect(store.linkState('i1')).toBeUndefined();

  server.setFailEdits(true);
  await expect(store.decideLink('i1', { decision: 'link', targetId: 't1' })).rejects.toThrow();
  expect(store.linkState('i1')).toEqual({ state: 'failed', decision: { decision: 'link', targetId: 't1' } });
  server.setFailEdits(false);
  expect(await store.retryLink('i1')).toBe('applied');
  expect(store.linkState('i1')).toBeUndefined();

  server.setFailEdits(true);
  await expect(store.decideLink('i1', { decision: 'defer' })).rejects.toThrow();
  store.cancelLink('i1');
  expect(store.linkState('i1')).toBeUndefined();
});

test('a share page is previewed, created with the preview fingerprint, re-previewed when stale, and ended', async () => {
  const { store, server } = setup();
  await store.init();

  expect(await store.shareStatus('t1')).toEqual({ page: null });
  const options = await store.shareOptions('t1');
  expect(options).toMatchObject({ materials: [{ selectable: true, alsoShows: ['가방'] }] });
  expect(options !== 'unavailable' && options.materials[0].material.thumbnail?.uri).toBe(
    'http://repick.test/api/materials/m1/thumbnail',
  );

  const selection = { materialIds: ['m1'], includeAi: false, includeMemo: true, includeMap: false };
  const preview = await store.previewShare('t1', selection);
  expect(preview.content.entries[0].image).toEqual({
    uri: 'http://repick.test/api/materials/m1/original',
    headers: { Authorization: 'Bearer token-a1' },
  });

  // 미리보기 뒤 내용이 바뀌면 만들지 않고 다시 미리보게 한다.
  server.setShareMemo('바뀐 메모');
  expect(await store.createShare('t1', selection, preview.fingerprint)).toBe('stale');
  const again = await store.previewShare('t1', selection);
  expect(again.content.memo).toBe('바뀐 메모');
  expect(await store.createShare('t1', selection, again.fingerprint)).toMatchObject({ url: 'http://repick.test/s/tok' });
  expect(server.shareRequests.filter((r) => r.path === 'create').map((r) => r.body)).toEqual([
    { ...selection, fingerprint: 'fp-첫 메모' },
    { ...selection, fingerprint: 'fp-바뀐 메모' },
  ]);
  expect(await store.shareStatus('t1')).toMatchObject({ page: { url: 'http://repick.test/s/tok' } });

  await store.endShare('t1');
  expect(await store.shareStatus('t1')).toEqual({ page: null });
  // 이미 다른 곳에서 종료됐으면(404) 종료 실패가 아니다. ‘링크가 아직 열려 있어요’라고 하지 않는다.
  await expect(store.endShare('t1')).resolves.toBeUndefined();

  // 실패는 성공으로 보이지 않는다.
  server.setFailShare(true);
  await expect(store.previewShare('t1', selection)).rejects.toThrow();
  await expect(store.createShare('t1', selection, 'x')).rejects.toThrow();
  await expect(store.endShare('t1')).rejects.toThrow();
  expect(await store.shareStatus('t1')).toBe('unavailable');
});

test('a refresh puts the previewed version on the same link, and a stale or failed refresh changes nothing', async () => {
  const { store, server } = setup();
  await store.init();
  const selection = { materialIds: ['m1'], includeAi: false, includeMemo: true, includeMap: false };
  const created = await store.createShare('t1', selection, (await store.previewShare('t1', selection)).fingerprint);
  expect(created).toMatchObject({ content: { memo: '첫 메모' } });

  server.setShareMemo('고친 메모');
  // 갱신 미리보기 뒤에 또 바뀌면 갱신하지 않고 다시 미리보게 한다.
  const preview = await store.previewShare('t1', selection);
  server.setShareMemo('또 고친 메모');
  expect(await store.refreshShare('t1', selection, preview.fingerprint)).toBe('stale');
  expect(await store.shareStatus('t1')).toMatchObject({ page: { content: { memo: '첫 메모' } } });

  const again = await store.previewShare('t1', selection);
  const page = await store.refreshShare('t1', selection, again.fingerprint);
  expect(page).toMatchObject({ url: 'http://repick.test/s/tok', updatedAt: '2026-11-06T00:00:00Z' });
  expect(page !== 'stale' && page.content.entries[0].image?.uri).toBe('http://repick.test/api/materials/m1/original');
  expect(server.shareRequests.filter((r) => r.path === 'refresh').map((r) => r.body)).toEqual([
    { ...selection, fingerprint: 'fp-고친 메모' },
    { ...selection, fingerprint: 'fp-또 고친 메모' },
  ]);

  server.setFailShare(true);
  await expect(store.refreshShare('t1', selection, again.fingerprint)).rejects.toThrow();
});

test('deleting server and unsent materials previews both, then removes them everywhere', async () => {
  const { store, server, sql, files } = setup();
  await store.init();
  const sent = await store.save(text('보낸 메모'));
  await store.sendPending();
  await store.detail(sent.id);
  server.setOnline(false);
  const unsent = await store.save(text('못 보낸 메모'));
  await store.sendPending();
  server.setOnline(true);
  let deletedNotice = 0;
  store.onDeleted((count) => (deletedNotice = count));

  expect(await store.deletePreview([sent.id, unsent.id])).toEqual({
    count: 1,
    unsent: 1,
    impacts: [{ kind: 'last_material', id: 't1', name: '책방 무사', fields: [] }],
  });
  await store.deleteMaterials([sent.id, unsent.id]);

  expect(server.saved.has(sent.id)).toBe(false);
  expect(await store.pending()).toEqual([]);
  expect(files.data.has(`originals/${unsent.id}`)).toBe(false);
  // 지운 자료는 마지막 목록·최근 본 사본에도 남지 않는다(오프라인에서 다시 보이지 않게).
  server.setOnline(false);
  expect(await store.serverList()).toEqual([]);
  expect(sql.db.prepare('select count(*) as n from recent_views').get()).toEqual({ n: 0 });
  expect(deletedNotice).toBe(2);
});

test('a failed server delete deletes nothing, and offline only unsent materials can be deleted', async () => {
  const { store, server } = setup();
  await store.init();
  const sent = await store.save(text('보낸 메모'));
  await store.sendPending();
  server.setOnline(false);
  const unsent = await store.save(text('못 보낸 메모'));

  expect(await store.deletePreview([sent.id, unsent.id])).toBe('unavailable');
  await expect(store.deleteMaterials([sent.id, unsent.id])).rejects.toThrow();
  expect((await store.pending()).map((m) => m.id)).toEqual([unsent.id]);

  server.setOnline(true);
  server.setFailEdits(true);
  await expect(store.deleteMaterials([sent.id, unsent.id])).rejects.toThrow();
  expect(server.saved.has(sent.id)).toBe(true);
  expect((await store.pending()).map((m) => m.id)).toEqual([unsent.id]);

  server.setOnline(false);
  expect(await store.deletePreview([unsent.id])).toEqual({ count: 0, unsent: 1, impacts: [] });
  await store.deleteMaterials([unsent.id]);
  expect(await store.pending()).toEqual([]);
});

test('a material that is being sent cannot be deleted until it arrives', async () => {
  const { store, server, sql } = setup();
  server.setOnline(false);
  await store.init();
  const { id } = await store.save(text('보내는 중'));
  sql.db.prepare(`update materials set transfer_state = 'sending' where id = ?`).run(id);
  server.setOnline(true);

  expect(await store.deletePreview([id])).toBe('sending');
  await expect(store.deleteMaterials([id])).rejects.toBeInstanceOf(SendingError);
  expect((await store.pending()).map((m) => m.id)).toEqual([id]);
  expect(server.deleteRequests).toEqual([]);
});

test('bundles are made by name, take only sent materials without duplicates, and report how many are already in', async () => {
  const { store, server } = setup();
  await store.init();
  const a = await store.save(text('제주 서점'));
  const b = await store.save(text('제주 카페'));
  await store.sendPending();
  server.setOnline(false);
  const unsent = await store.save(text('못 보낸 메모'));
  await store.sendPending();
  server.setOnline(true);

  const trip = await store.createBundle('제주 여행', [a.id]);
  await store.createBundle('선물 후보');
  expect(await store.bundleChoices([a.id, b.id, unsent.id])).toEqual({
    count: 2,
    unsent: 1,
    bundles: [
      { id: trip, name: '제주 여행', materialCount: 1, alreadyIn: 1 },
      { id: 'b2', name: '선물 후보', materialCount: 0, alreadyIn: 0 },
    ],
  });
  expect(await store.addToBundle(trip, [a.id, b.id, unsent.id])).toBe(1);
  expect(await store.bundles()).toMatchObject([
    { id: trip, name: '제주 여행', materialCount: 2 },
    { id: 'b2', name: '선물 후보', materialCount: 0 },
  ]);
  expect(await store.bundle(trip)).toMatchObject({ name: '제주 여행', materials: [{ id: a.id }, { id: b.id }] });

  server.setOnline(false);
  expect(await store.bundles()).toBe('unavailable');
  expect(await store.bundle(trip)).toBe('unavailable');
});

test('renaming, removing and deleting a bundle throw when they fail so the screen can keep the input and retry', async () => {
  const { store, server } = setup();
  await store.init();
  const a = await store.save(text('제주 서점'));
  await store.sendPending();
  const trip = await store.createBundle('제주 여행', [a.id]);

  server.setFailBundles(true);
  await expect(store.renameBundle(trip, '제주 여행 (11월)')).rejects.toThrow();
  await expect(store.removeFromBundle(trip, [a.id])).rejects.toThrow();
  await expect(store.deleteBundle(trip)).rejects.toThrow();
  await expect(store.createBundle('새 묶음')).rejects.toThrow();
  expect(server.bundles.get(trip)).toMatchObject({ name: '제주 여행', materials: new Set([a.id]) });

  server.setFailBundles(false);
  await store.renameBundle(trip, '제주 여행 (11월)');
  await store.removeFromBundle(trip, [a.id]);
  expect(server.bundles.get(trip)).toMatchObject({ name: '제주 여행 (11월)', materials: new Set() });
  await store.deleteBundle(trip);
  expect(server.bundles.has(trip)).toBe(false);
});

test('after editing a material that is in bundles, the bundles are offered once', async () => {
  const { store, server } = setup();
  await store.init();
  const a = await store.save(text('제주 서점'));
  await store.sendPending();
  const trip = await store.createBundle('제주 여행', [a.id]);
  const edit = { itemId: null, keywords: ['서점'], classifications: [] };

  expect(await store.bundleNotice(a.id)).toEqual([]);
  expect(server.bundleRequests.filter((r) => r.endsWith('/bundles') && r.startsWith('GET /api/materials'))).toEqual([]);

  await store.editOrganization(a.id, edit);
  // 못 읽으면 다음에 다시 묻는다.
  server.setFailBundles(true);
  expect(await store.bundleNotice(a.id)).toEqual([]);
  server.setFailBundles(false);
  expect(await store.bundleNotice(a.id)).toEqual([{ id: trip, name: '제주 여행' }]);
  expect(await store.bundleNotice(a.id)).toEqual([]);
});

test('a reviewed suggestion becomes a bundle only when made, and a failed make throws so the review can retry', async () => {
  const { store, server } = setup();
  await store.init();
  const a = await store.save(text('제주 서점'));
  const b = await store.save(text('제주 카페'));
  await store.sendPending();

  expect(await store.suggestions()).toMatchObject({ questions: [{ id: 's1', status: 'shown', materialCount: 2 }] });
  const review = await store.answerSuggestion('s1', 'review');
  expect(review).toMatchObject({ status: 'accepted', suggestedName: '제주시', materials: [{ id: a.id }, { id: b.id }] });
  expect(server.bundles.size).toBe(0);

  server.setFailBundles(true);
  await expect(store.createSuggestedBundle('s1', '제주 책방', [a.id])).rejects.toThrow();
  expect(server.bundles.size).toBe(0);
  server.setFailBundles(false);
  const made = await store.createSuggestedBundle('s1', '제주 책방', [a.id]);
  expect(server.bundles.get(made)).toMatchObject({ name: '제주 책방', materials: new Set([a.id]) });

  server.setOnline(false);
  expect(await store.suggestions()).toBe('unavailable');
  expect(await store.suggestion('s1')).toBe('unavailable');
});

// S2 경계: 인증 상태 전이. 실제 세션 코어와 기기 보관 코어를 같은 가짜 서버에 붙인다.
function signedIn({
  server = fakeServer(),
  sql = nodeSql(),
  files = memoryFiles(),
  /** 최근 본 사본을 지운 뒤, 로그아웃이 토큰을 지우기 전에 기다린다(그 사이 응답이 도착하는 경우) */
  afterClear = async () => {},
} = {}) {
  let n = 0;
  let clock = Date.parse('2026-11-06T00:00:00Z');
  files.downloads.fetch = async (url, headers) => (await server.fetch(new Request(url, { headers }))).text();
  // 세션 코어가 먼저 생기므로 기기 정리는 나중에 만든 보관 코어로 넘긴다.
  const device = {
    clearRecent: async (accountId: string) => {
      await store.clearRecent(accountId);
      await afterClear();
    },
    forgetAccount: (accountId: string) => store.forgetAccount(accountId),
  };
  const session = createSessionCore({ kv: memoryKeyValue(), api: server.api, device, revokeTimeoutMs: 50 });
  const store = createStore({
    baseUrl: 'http://repick.test',
    files: files.files,
    sql,
    api: server.api,
    auth: session,
    network: server.network,
    newId: () => `id-${++n}`,
    now: () => new Date((clock += 1000)),
  });
  const signIn = async (account: string) => expect(await session.verifyCode(`${account}@example.com`, '123456')).toEqual({ ok: true });
  return { session, store, server, sql, files, signIn };
}

const countRows = (sql: ReturnType<typeof nodeSql>, table: string) =>
  (sql.db.prepare(`select count(*) as n from ${table}`).get() as { n: number }).n;

test('a session the server rejects needs signing in again: saving goes on for that account, copies hide, sending stops', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  server.rejectSessions('a1', 'session_invalid');

  await store.serverList();

  expect(await session.state()).toBe('reauth_required');
  const later = await store.save(text('재인증 중 저장'));
  await store.sendPending();
  expect(server.saved.has(later.id)).toBe(false);
  expect(await store.pending()).toMatchObject([{ id: later.id, waitReason: 'waiting_login' }]);
  expect(await store.serverList()).toEqual([]);
  expect(await store.detail(seen.id)).toEqual({ source: 'unavailable' });
});

test('signing back into the same account shows the hidden copies again and resumes sending', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  server.rejectSessions('a1', 'session_invalid');
  await store.serverList();
  const later = await store.save(text('재인증 중 저장'));

  await signIn('a1');
  await store.sendPending();

  expect(await session.state()).toBe('signed_in');
  expect(server.saved.get(later.id)).toMatchObject({ accountId: 'a1' });
  server.setOnline(false);
  expect((await store.detail(seen.id)).source).toBe('recent');
});

test('being offline or a failing server does not change the sign-in state', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');

  server.setOnline(false);
  await store.serverList();
  expect(await session.restore()).toBe('signed_in');
  server.setOnline(true);
  server.setFailAll(true);
  await store.serverList();
  await store.sendPending();

  expect(await session.restore()).toBe('signed_in');
});

test('logging out revokes the session, deletes recent copies and keeps unsent materials for the account', async () => {
  const { session, store, server, sql, files, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  await store.serverList();
  server.setOnline(false);
  const unsent = await store.save(text('보내지 못한 메모'));
  server.setOnline(true);
  server.reject(unsent.id);

  await session.logout();

  expect(server.revoked).toEqual(['Bearer token-a1']);
  expect(await session.state()).toBe('signed_out');
  expect(countRows(sql, 'recent_views')).toBe(0);
  expect(sql.db.prepare(`select value from settings where key = 'server_list'`).get()).toBeUndefined();
  expect(files.data.get(`originals/${unsent.id}`)).toBe('보내지 못한 메모');
  expect(await store.pendingCounts()).toEqual({ a1: 1 });
  expect(await session.accounts()).toEqual({ a1: { label: 'a1@example.com', provider: 'email' } });
  await expect(store.save(text('로그아웃 뒤 저장'))).rejects.toThrow();
});

test('a list that arrives after logout does not bring the deleted copies back', async () => {
  const { session, store, server, sql, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  const release = server.holdResponse('GET', /^\/api\/materials$/);
  const listing = store.serverList();
  await new Promise((resolve) => setTimeout(resolve, 0)); // 목록 요청이 서버에 닿을 때까지

  await session.logout();
  release();
  await listing;

  expect(sql.db.prepare(`select value from settings where key = 'server_list'`).get()).toBeUndefined();
  expect(await store.detail(seen.id)).toEqual({ source: 'unavailable' });
});

test('a list that arrives while logout is still finishing does not bring the copies back', async () => {
  let release = () => {};
  let listing: Promise<unknown> = Promise.resolve();
  const { session, store, server, sql, signIn } = signedIn({
    afterClear: async () => {
      release();
      await listing;
    },
  });
  await store.init();
  await signIn('a1');
  await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  release = server.holdResponse('GET', /^\/api\/materials$/);
  listing = store.serverList();
  await new Promise((resolve) => setTimeout(resolve, 0)); // 목록 요청이 서버에 닿을 때까지

  await session.logout();

  expect(sql.db.prepare(`select value from settings where key = 'server_list'`).get()).toBeUndefined();
});

test('a delete that finishes while logout is still finishing does not write the list back', async () => {
  let release = () => {};
  let deleting: Promise<unknown> = Promise.resolve();
  const { session, store, server, sql, signIn } = signedIn({
    afterClear: async () => {
      release();
      await deleting;
    },
  });
  await store.init();
  await signIn('a1');
  const gone = await store.save(text('지울 메모'));
  await store.save(text('남길 메모'));
  await store.sendPending();
  await store.serverList();
  release = server.holdResponse('POST', /^\/api\/materials\/delete$/);
  deleting = store.deleteMaterials([gone.id]);
  await new Promise((resolve) => setTimeout(resolve, 0)); // 삭제 요청이 서버에 닿을 때까지

  await session.logout();

  expect(sql.db.prepare(`select value from settings where key = 'server_list'`).get()).toBeUndefined();
});

test('a profile that arrives after logout does not sign the account back in', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const release = server.holdResponse('GET', /^\/api\/me$/);
  const restoring = session.restore();
  await new Promise((resolve) => setTimeout(resolve, 0)); // 계정 정보 요청이 서버에 닿을 때까지

  await session.logout();
  release();
  await restoring;

  expect(await session.state()).toBe('signed_out');
  await expect(store.save(text('로그아웃 뒤 저장'))).rejects.toThrow();
});

test('a detail that arrives after logout is not kept as a recent copy', async () => {
  const { session, store, server, sql, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  const release = server.holdResponse('GET', /^\/api\/materials\/[^/]+$/);
  const opening = store.detail(seen.id);
  await new Promise((resolve) => setTimeout(resolve, 0)); // 상세 요청이 서버에 닿을 때까지

  await session.logout();
  release();

  expect(await opening).toEqual({ source: 'unavailable' });
  expect(countRows(sql, 'recent_views')).toBe(0);
});

test('a material whose upload finishes after logout is not added to the cached list', async () => {
  const { session, store, server, sql, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  server.setOnline(false);
  const { id } = await store.save(text('늦게 도착한 메모'));
  server.setOnline(true);
  const release = server.holdResponse('PUT', /^\/api\/materials\//);
  const sending = store.sendPending();
  await new Promise((resolve) => setTimeout(resolve, 0)); // 업로드가 서버에 닿을 때까지

  await session.logout();
  release();
  await sending;

  expect(server.saved.get(id)).toMatchObject({ accountId: 'a1' });
  expect(sql.db.prepare(`select value from settings where key = 'server_list'`).get()).toBeUndefined();
});

test('an offline logout revokes the session on the next connection', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  server.setOnline(false);

  await session.logout();
  expect(await session.state()).toBe('signed_out');
  expect(server.revoked).toEqual([]);
  server.setOnline(true);
  await session.restore();

  expect(server.revoked).toEqual(['Bearer token-a1']);
  await session.restore();
  expect(server.revoked).toHaveLength(1);
});

test('a logout whose revoke never answers still finishes and revokes on the next connection', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  server.setHangRevoke(true);

  await session.logout();

  expect(await session.state()).toBe('signed_out');
  server.setHangRevoke(false);
  await session.flushRevoke();
  expect(server.revoked).toEqual(['Bearer token-a1']);
});

test('another account neither sees nor sends the previous account\'s unsent materials, only their count', async () => {
  const { session, store, server, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  server.setOnline(false);
  const unsent = await store.save(text('a1의 메모'));
  await session.logout();
  server.setOnline(true);

  await signIn('b2');
  await store.sendPending();

  expect(server.saved.has(unsent.id)).toBe(false);
  expect(await store.pending()).toEqual([]);
  expect(await store.pendingCounts()).toEqual({ a1: 1 });
  await store.deletePending(unsent.id);
  expect(await store.pendingCounts()).toEqual({ a1: 1 });

  await session.logout();
  await signIn('a1');
  await store.sendPending();
  expect(server.saved.get(unsent.id)).toMatchObject({ accountId: 'a1' });
});

test('signing into another account while re-login is needed drops the hidden copies of the previous one', async () => {
  const { store, server, sql, signIn } = signedIn();
  await store.init();
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  server.rejectSessions('a1', 'session_invalid');
  await store.serverList();

  await signIn('b2');

  expect(countRows(sql, 'recent_views')).toBe(0);
});

test('a deleted account has its data removed from this device only, and the app signs out', async () => {
  const { session, store, server, sql, files, signIn } = signedIn();
  await store.init();
  await signIn('b2');
  server.setOnline(false);
  const other = await store.save(text('b2의 메모'));
  await session.logout();
  server.setOnline(true);
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  server.setOnline(false);
  const unsent = await store.save(text('a1의 미전송'));
  server.setOnline(true);
  server.reject(unsent.id);
  server.rejectSessions('a1', 'account_deleted');

  await store.serverList();

  expect(await session.state()).toBe('signed_out');
  expect(files.data.has(`originals/${unsent.id}`)).toBe(false);
  expect(countRows(sql, 'recent_views')).toBe(0);
  expect(await store.pendingCounts()).toEqual({ b2: 1 });
  expect(files.data.get(`originals/${other.id}`)).toBe('b2의 메모');
  expect(Object.keys(await session.accounts())).toEqual(['b2']);
});

/** 기기에 a1(최근 본 사본·보내지 못한 자료)과 다른 계정 b2(보내지 못한 자료)를 둔다. 지금 로그인은 a1이다. */
async function twoAccountsOnDevice() {
  const env = signedIn();
  const { session, store, server, signIn } = env;
  await store.init();
  await signIn('b2');
  server.setOnline(false);
  const other = await store.save(text('b2의 메모'));
  await session.logout();
  server.setOnline(true);
  await signIn('a1');
  const seen = await store.save(text('본 적 있는 메모'));
  await store.sendPending();
  await store.detail(seen.id);
  server.setOnline(false);
  const unsent = await store.save(text('a1의 미전송'));
  server.setOnline(true);
  server.reject(unsent.id);
  return { ...env, other, unsent };
}

test('deleting the account clears only its device data after the server confirms, then signs out', async () => {
  const { session, store, server, sql, files, other, unsent } = await twoAccountsOnDevice();

  expect(await session.deleteAccount()).toBe('deleted');

  expect(server.deletedAccounts).toEqual(['a1']);
  expect(await session.state()).toBe('signed_out');
  expect(files.data.has(`originals/${unsent.id}`)).toBe(false);
  expect(countRows(sql, 'recent_views')).toBe(0);
  expect(await store.pendingCounts()).toEqual({ b2: 1 });
  expect(files.data.get(`originals/${other.id}`)).toBe('b2의 메모');
  expect(Object.keys(await session.accounts())).toEqual(['b2']);
});

test('an offline or failing account delete changes nothing on this device', async () => {
  const { session, store, server, sql, files, unsent } = await twoAccountsOnDevice();

  server.setOnline(false);
  expect(await session.deleteAccount()).toBe('offline');
  server.setOnline(true);
  server.setFailAll(true);
  expect(await session.deleteAccount()).toBe('failed');
  server.setFailAll(false);

  expect(server.deletedAccounts).toEqual([]);
  expect(await session.state()).toBe('signed_in');
  expect(files.data.has(`originals/${unsent.id}`)).toBe(true);
  expect(countRows(sql, 'recent_views')).toBe(1);
  expect(await store.pendingCounts()).toEqual({ a1: 1, b2: 1 });
});

test('a delete whose answer was lost finishes when the retry hears the account is already deleted', async () => {
  const { session, store, files, server, unsent } = await twoAccountsOnDevice();
  server.rejectSessions('a1', 'account_deleted');

  expect(await session.deleteAccount()).toBe('deleted');

  expect(await session.state()).toBe('signed_out');
  expect(files.data.has(`originals/${unsent.id}`)).toBe(false);
  expect(await store.pendingCounts()).toEqual({ b2: 1 });
});
