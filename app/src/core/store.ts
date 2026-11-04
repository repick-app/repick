import type { Api } from './session';
import type { components } from '../api/schema';

/**
 * 기기 보관 코어(테스트 경계 S2). 화면과 공유 수신은 여기 공개 동작만 쓴다.
 * 원본은 앱 관리 파일과 SQLite에 먼저 기록하고, 서버 보관이 확인된 뒤에만 전송용 사본을 지운다.
 */

/** 앱 관리 파일. 경로는 앱 문서 폴더 기준 상대 경로다. */
export interface Files {
  write(path: string, content: string): Promise<void>;
  read(path: string): Promise<string>;
  move(from: string, to: string): Promise<void>;
  /** 없는 파일은 무시한다. */
  remove(path: string): Promise<void>;
  /** 폴더 안 파일 이름. 폴더가 없으면 빈 목록이다. */
  list(dir: string): Promise<string[]>;
}

type Bind = string | number | null;

/** expo-sqlite 데이터베이스 중 쓰는 부분 */
export interface Sql {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: Bind[]): Promise<unknown>;
  getAllAsync<T>(source: string, params: Bind[]): Promise<T[]>;
}

export interface Auth {
  current(): Promise<{ token: string; accountId: string } | null>;
}

/** 지금 연결 상태. `wifi`가 아니면 모바일 데이터로 본다. */
export interface Network {
  state(): Promise<{ online: boolean; wifi: boolean }>;
}

export type TransferState = 'device_saved' | 'sending' | 'server_saved';
export type WaitReason = 'waiting_network' | 'waiting_wifi' | 'waiting_server_space' | 'failed_retryable';

export type LocalMaterial = {
  id: string;
  kind: 'text';
  savedAt: string;
  transferState: TransferState;
  waitReason: WaitReason | null;
  originalLost: boolean;
  preview: string;
};

export type ServerMaterial = components['schemas']['MaterialSummary'];

/** 최근 본 사본: 온라인에서 연 상세의 스냅샷. 오프라인에서 읽기 전용으로 보여 준다. */
export type Snapshot = { title: string; text: string };

export type Detail =
  | { source: 'device' | 'server' | 'recent'; snapshot: Snapshot }
  | { source: 'unavailable' };

type Row = {
  id: string;
  kind: 'text';
  saved_at: string;
  original_path: string;
  transfer_state: TransferState;
  wait_reason: WaitReason | null;
  original_lost: number;
};

const TMP = 'tmp';
const ORIGINALS = 'originals';
const SCHEMA_VERSION = 2;
const CELLULAR_UPLOAD = 'cellular_upload';

const titleOf = (text: string) => text.split('\n')[0].slice(0, 80);
const byteLength = (value: string) => new TextEncoder().encode(value).length;

export function createStore({
  files,
  sql,
  api,
  auth,
  network,
  recentLimitBytes = 5 * 1024 * 1024,
  newId = () => crypto.randomUUID(),
  now = () => new Date(),
}: {
  files: Files;
  sql: Sql;
  api: Api;
  auth: Auth;
  network: Network;
  /** 최근 본 사본 총 용량 상한(설정값) */
  recentLimitBytes?: number;
  newId?: () => string;
  now?: () => Date;
}) {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const resumeListeners = new Set<(count: number) => void>();
  const original = (id: string) => `${ORIGINALS}/${id}`;

  let sending: Promise<void> | null = null;
  let sendAgain = false;
  // 기다리던 자료를 다시 보내기 시작할 때 알림을 한 번만 띄운다. 대기 자료가 모두 비면 다시 켠다.
  let resumeNoticeShown = false;

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });
  const setState = (id: string, state: TransferState, reason: WaitReason | null = null) =>
    sql.runAsync(`update materials set transfer_state = ?, wait_reason = ? where id = ?`, [state, reason, id]);
  const waitAll = (accountId: string, reason: WaitReason) =>
    sql.runAsync(
      `update materials set wait_reason = ?
       where account_id = ? and transfer_state = 'device_saved' and original_lost = 0`,
      [reason, accountId],
    );

  async function setting(key: string): Promise<string | null> {
    const [row] = await sql.getAllAsync<{ value: string }>(`select value from settings where key = ?`, [key]);
    return row?.value ?? null;
  }

  async function upload(row: Row, text: string, token: string) {
    try {
      const { data, error, response } = await api.PUT('/api/materials/{id}', {
        params: { path: { id: row.id } },
        headers: authHeader(token),
        body: { kind: 'text', inputPath: 'text_input', savedAt: row.saved_at, text },
        bodySerializer: (body) => {
          const form = new FormData();
          for (const [key, value] of Object.entries(body)) if (value !== undefined) form.append(key, value);
          return form;
        },
      });
      if (data?.transferState === 'server_saved') return 'saved';
      if (error?.error === 'server_storage_full') return 'server_full';
      if (response.status === 401) return 'unauthorized';
      return 'failed';
    } catch {
      // 응답 유실 포함: 기기 사본을 지우지 않고 다음 기회에 같은 자료 ID로 다시 보낸다.
      return 'offline';
    }
  }

  async function sendOnce(): Promise<void> {
    const session = await auth.current();
    if (!session) return;
    const rows = await sql.getAllAsync<Row>(
      `select * from materials where account_id = ? and transfer_state = 'device_saved' and original_lost = 0
       order by saved_at`,
      [session.accountId],
    );
    if (!rows.length) {
      resumeNoticeShown = false;
      return;
    }
    // 연결·Wi-Fi·서버 공간·인증 문제는 뒤 자료에도 같으니 멈추고 다음 재전송 시점을 기다린다.
    const stop = async (reason?: WaitReason) => {
      if (reason) await waitAll(session.accountId, reason);
      notify();
    };
    const net = await network.state();
    if (!net.online) return stop('waiting_network');
    if (!net.wifi && !(await store.cellularUpload())) return stop('waiting_wifi');
    // 재시도 실패만 남은 경우는 ‘기다리던 자료’로 보지 않는다.
    if (!resumeNoticeShown && rows.some((row) => row.wait_reason && row.wait_reason !== 'failed_retryable')) {
      resumeNoticeShown = true;
      resumeListeners.forEach((listener) => listener(rows.length));
    }
    // shortcut: 한 번에 하나씩 보내고 실패한 자료는 다음 재전송 시점에 다시 보낸다. 동시 전송 수·재시도 간격 설정이 필요해지면 여기서 나눈다.
    for (const row of rows) {
      await setState(row.id, 'sending');
      notify();
      const text = await files.read(row.original_path).catch(() => null);
      if (text === null) {
        await sql.runAsync(`update materials set original_lost = 1, transfer_state = 'device_saved' where id = ?`, [
          row.id,
        ]);
        notify();
        continue;
      }
      const result = await upload(row, text, session.token);
      if (result === 'saved') {
        await setState(row.id, 'server_saved');
        await files.remove(row.original_path);
      } else if (result === 'failed') {
        await setState(row.id, 'device_saved', 'failed_retryable');
      } else {
        await setState(row.id, 'device_saved');
        // shortcut: 401은 대기 사유 없이 멈춘다. ‘로그인하면 보내요’(waiting_login)는 재인증 티켓(#68)에서 붙인다.
        if (result === 'offline') return stop('waiting_network');
        if (result === 'server_full') return stop('waiting_server_space');
        return stop();
      }
      notify();
    }
  }

  async function recordRecent(id: string, accountId: string, snapshot: Snapshot) {
    const json = JSON.stringify(snapshot);
    await sql.runAsync(
      `insert into recent_views (material_id, account_id, snapshot, bytes, viewed_at) values (?, ?, ?, ?, ?)
       on conflict (material_id) do update set
         account_id = excluded.account_id, snapshot = excluded.snapshot, bytes = excluded.bytes,
         viewed_at = excluded.viewed_at`,
      [id, accountId, json, byteLength(json), now().toISOString()],
    );
    // 상한을 넘으면 마지막 열람이 오래된 것부터 지운다. 미전송 원본은 이 표에 없으니 정리 대상이 아니다.
    const views = await sql.getAllAsync<{ material_id: string; bytes: number }>(
      `select material_id, bytes from recent_views order by viewed_at desc`,
      [],
    );
    let total = 0;
    for (const view of views) {
      total += view.bytes;
      if (total > recentLimitBytes) {
        await sql.runAsync(`delete from recent_views where material_id = ?`, [view.material_id]);
      }
    }
  }

  const store = {
    /** 앱 시작 시 한 번 부른다. 짝이 맞지 않는 파일과 행을 정리한다. */
    async init() {
      await sql.execAsync(`
        create table if not exists materials (
          id text primary key not null,
          account_id text not null,
          kind text not null,
          input_path text not null,
          saved_at text not null,
          location_enabled integer not null default 0,
          original_path text not null,
          transfer_state text not null,
          original_lost integer not null default 0
        );
      `);
      const [{ user_version: version }] = await sql.getAllAsync<{ user_version: number }>(`pragma user_version`, []);
      if (version < 2) {
        // 중간에 실패해도 다음 실행에서 처음부터 다시 하도록 한 트랜잭션으로 묶는다.
        await sql.execAsync(`
          begin;
          alter table materials add column wait_reason text;
          create table recent_views (
            material_id text primary key not null,
            account_id text not null,
            snapshot text not null,
            bytes integer not null,
            viewed_at text not null
          );
          create table settings (key text primary key not null, value text not null);
          pragma user_version = ${SCHEMA_VERSION};
          commit;
        `);
      }
      // 보내는 도중 앱이 꺼졌으면 다시 보낼 대상으로 돌린다.
      await sql.runAsync(`update materials set transfer_state = 'device_saved' where transfer_state = 'sending'`, []);
      for (const name of await files.list(TMP)) await files.remove(`${TMP}/${name}`);
      const unsent = new Map(
        (
          await sql.getAllAsync<{ id: string; original_path: string }>(
            `select id, original_path from materials where transfer_state <> 'server_saved'`,
            [],
          )
        ).map((row) => [row.original_path, row.id] as const),
      );
      const onDisk = new Set((await files.list(ORIGINALS)).map((name) => `${ORIGINALS}/${name}`));
      for (const path of onDisk) if (!unsent.has(path)) await files.remove(path);
      for (const [path, id] of unsent) {
        if (!onDisk.has(path)) await sql.runAsync(`update materials set original_lost = 1 where id = ?`, [id]);
      }
    },

    /**
     * 자료 ID 생성 → 임시 파일 → 확정 경로 → SQLite 행 커밋 순서로 저장한다.
     * 행 커밋 뒤에만 성공을 돌려주고, 실패하면 행도 파일도 남기지 않는다.
     */
    async saveText(text: string): Promise<{ id: string }> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const id = newId();
      try {
        await files.write(`${TMP}/${id}`, text);
        await files.move(`${TMP}/${id}`, original(id));
        await sql.runAsync(
          `insert into materials (id, account_id, kind, input_path, saved_at, original_path, transfer_state)
           values (?, ?, 'text', 'text_input', ?, ?, 'device_saved')`,
          [id, session.accountId, now().toISOString(), original(id)],
        );
      } catch (e) {
        await files.remove(`${TMP}/${id}`).catch(() => {});
        await files.remove(original(id)).catch(() => {});
        throw e;
      }
      notify();
      void store.sendPending();
      return { id };
    },

    /** 현재 계정에서 아직 서버 보관이 확인되지 않은 자료. 최근 저장순이다. */
    async pending(): Promise<LocalMaterial[]> {
      const session = await auth.current();
      if (!session) return [];
      const rows = await sql.getAllAsync<Row>(
        `select * from materials where account_id = ? and transfer_state <> 'server_saved' order by saved_at desc`,
        [session.accountId],
      );
      return Promise.all(
        rows.map(async (row) => ({
          id: row.id,
          kind: row.kind,
          savedAt: row.saved_at,
          transferState: row.transfer_state,
          waitReason: row.wait_reason,
          originalLost: row.original_lost === 1,
          // 보내는 도중 서버 보관이 확인돼 사본이 지워졌을 수 있다.
          preview: row.original_lost === 1 ? '' : (await files.read(row.original_path).catch(() => '')).slice(0, 200),
        })),
      );
    },

    /**
     * 현재 계정의 대기 자료를 보낸다. 앱 시작·포그라운드 복귀·연결 복구·‘지금 다시 보내기’에서 부른다.
     * 이미 보내는 중이면 끝난 뒤 한 번 더 확인한다.
     */
    sendPending(): Promise<void> {
      if (sending) {
        sendAgain = true;
        return sending;
      }
      sending = (async () => {
        try {
          do {
            sendAgain = false;
            await sendOnce();
          } while (sendAgain);
        } finally {
          // 반복 조건을 본 바로 그 자리에서 비워야, 끝나 가는 실행에 합류한 요청이 사라지지 않는다.
          sending = null;
        }
      })();
      return sending;
    },

    /** 보내지 않은 자료를 기기에서 지운다. 되찾을 수 없다. 오프라인에서도 된다. */
    async deletePending(id: string) {
      const session = await auth.current();
      if (!session) return;
      const [row] = await sql.getAllAsync<Row>(
        `select * from materials where id = ? and account_id = ? and transfer_state = 'device_saved'`,
        [id, session.accountId],
      );
      if (!row) return;
      await sql.runAsync(`delete from materials where id = ?`, [id]);
      await files.remove(row.original_path);
      notify();
    },

    /** 기기 로컬 설정 ‘모바일 데이터로도 원본 보내기’. 기본 켜짐. */
    async cellularUpload(): Promise<boolean> {
      return (await setting(CELLULAR_UPLOAD)) !== 'off';
    },

    async setCellularUpload(enabled: boolean) {
      await sql.runAsync(
        `insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value`,
        [CELLULAR_UPLOAD, enabled ? 'on' : 'off'],
      );
      void store.sendPending();
    },

    async serverList(): Promise<ServerMaterial[]> {
      const session = await auth.current();
      if (!session) return [];
      const { data } = await api.GET('/api/materials', { headers: authHeader(session.token) });
      if (!data) throw new Error('material list unavailable');
      return data.materials;
    },

    /**
     * 자료 상세. 아직 기기에만 있으면 기기 사본을, 온라인이면 서버를 읽어 최근 본 사본으로 남긴다.
     * 서버를 못 읽으면 최근 본 사본을, 그것도 없으면 `unavailable`을 돌려준다.
     */
    async detail(id: string): Promise<Detail> {
      const session = await auth.current();
      if (!session) return { source: 'unavailable' };
      const [local] = await sql.getAllAsync<Row>(
        `select * from materials
         where id = ? and account_id = ? and transfer_state <> 'server_saved' and original_lost = 0`,
        [id, session.accountId],
      );
      const localText = local && (await files.read(local.original_path).catch(() => null));
      if (localText != null) return { source: 'device', snapshot: { title: titleOf(localText), text: localText } };
      const fetched = await api
        .GET('/api/materials/{id}', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => null);
      if (fetched?.data) {
        const text = fetched.data.text ?? '';
        const snapshot = { title: titleOf(text), text };
        await recordRecent(id, session.accountId, snapshot);
        return { source: 'server', snapshot };
      }
      const [recent] = await sql.getAllAsync<{ snapshot: string }>(
        `select snapshot from recent_views where material_id = ? and account_id = ?`,
        [id, session.accountId],
      );
      return recent ? { source: 'recent', snapshot: JSON.parse(recent.snapshot) } : { source: 'unavailable' };
    },

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** 기다리던 자료를 다시 보내기 시작할 때 한 번 불린다. 인자는 보낼 자료 수다. */
    onResume(listener: (count: number) => void) {
      resumeListeners.add(listener);
      return () => void resumeListeners.delete(listener);
    },
  };
  return store;
}

export type Store = ReturnType<typeof createStore>;
