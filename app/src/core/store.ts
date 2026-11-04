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

export type TransferState = 'device_saved' | 'sending' | 'server_saved';

export type LocalMaterial = {
  id: string;
  kind: 'text';
  savedAt: string;
  transferState: TransferState;
  originalLost: boolean;
  preview: string;
};

export type ServerMaterial = components['schemas']['MaterialSummary'];

type Row = {
  id: string;
  kind: 'text';
  saved_at: string;
  transfer_state: TransferState;
  original_lost: number;
};

const TMP = 'tmp';
const ORIGINALS = 'originals';

export function createStore({
  files,
  sql,
  api,
  auth,
  newId = () => crypto.randomUUID(),
  now = () => new Date(),
}: {
  files: Files;
  sql: Sql;
  api: Api;
  auth: Auth;
  newId?: () => string;
  now?: () => Date;
}) {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  const original = (id: string) => `${ORIGINALS}/${id}`;

  let sending: Promise<void> | null = null;
  let sendAgain = false;

  async function sendOnce() {
    const session = await auth.current();
    if (!session) return;
    const rows = await sql.getAllAsync<Row & { input_path: string }>(
      `select * from materials where account_id = ? and transfer_state = 'device_saved' and original_lost = 0
       order by saved_at`,
      [session.accountId],
    );
    for (const row of rows) {
      await sql.runAsync(`update materials set transfer_state = 'sending' where id = ?`, [row.id]);
      notify();
      let ok = false;
      try {
        const text = await files.read(original(row.id));
        const { data } = await api.PUT('/api/materials/{id}', {
          params: { path: { id: row.id } },
          headers: { Authorization: `Bearer ${session.token}` },
          body: { kind: 'text', inputPath: 'text_input', savedAt: row.saved_at, text },
          bodySerializer: (body) => {
            const form = new FormData();
            for (const [key, value] of Object.entries(body)) if (value !== undefined) form.append(key, value);
            return form;
          },
        });
        ok = data?.transferState === 'server_saved';
      } catch {
        // 네트워크 오류: 기기에 남겨 두고 다음 기회에 같은 자료 ID로 다시 보낸다.
      }
      if (ok) {
        await sql.runAsync(`update materials set transfer_state = 'server_saved' where id = ?`, [row.id]);
        await files.remove(original(row.id));
      } else {
        // shortcut: 실패 사유를 나누지 않는다. 대기 사유와 재전송 시점은 오프라인 저장 티켓(#46)에서 붙인다.
        await sql.runAsync(`update materials set transfer_state = 'device_saved' where id = ?`, [row.id]);
      }
      notify();
      if (!ok) return;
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
          transfer_state text not null,
          original_lost integer not null default 0
        );
      `);
      // 보내는 도중 앱이 꺼졌으면 다시 보낼 대상으로 돌린다.
      await sql.runAsync(`update materials set transfer_state = 'device_saved' where transfer_state = 'sending'`, []);
      for (const name of await files.list(TMP)) await files.remove(`${TMP}/${name}`);
      const unsent = new Set(
        (
          await sql.getAllAsync<{ id: string }>(`select id from materials where transfer_state <> 'server_saved'`, [])
        ).map((row) => row.id),
      );
      const onDisk = new Set(await files.list(ORIGINALS));
      for (const name of onDisk) if (!unsent.has(name)) await files.remove(original(name));
      for (const id of unsent) {
        if (!onDisk.has(id)) await sql.runAsync(`update materials set original_lost = 1 where id = ?`, [id]);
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
          `insert into materials (id, account_id, kind, input_path, saved_at, transfer_state)
           values (?, ?, 'text', 'text_input', ?, 'device_saved')`,
          [id, session.accountId, now().toISOString()],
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
          originalLost: row.original_lost === 1,
          preview: row.original_lost === 1 ? '' : (await files.read(original(row.id))).slice(0, 200),
        })),
      );
    },

    /** 현재 계정의 대기 자료를 보낸다. 이미 보내는 중이면 끝난 뒤 한 번 더 확인한다. */
    sendPending(): Promise<void> {
      if (sending) {
        sendAgain = true;
        return sending;
      }
      sending = (async () => {
        do {
          sendAgain = false;
          await sendOnce();
        } while (sendAgain);
      })().finally(() => (sending = null));
      return sending;
    },

    async serverList(): Promise<ServerMaterial[]> {
      const session = await auth.current();
      if (!session) return [];
      const { data } = await api.GET('/api/materials', {
        headers: { Authorization: `Bearer ${session.token}` },
      });
      return data?.materials ?? [];
    },

    /** 자료 원본 글. 아직 기기에만 있으면 기기 사본을, 아니면 서버를 읽는다. */
    async text(id: string): Promise<string | null> {
      const local = await sql.getAllAsync<Row>(
        `select * from materials where id = ? and transfer_state <> 'server_saved' and original_lost = 0`,
        [id],
      );
      if (local.length) return files.read(original(id));
      const session = await auth.current();
      if (!session) return null;
      const { data } = await api.GET('/api/materials/{id}', {
        params: { path: { id } },
        headers: { Authorization: `Bearer ${session.token}` },
      });
      return data?.text ?? null;
    },

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return store;
}

export type Store = ReturnType<typeof createStore>;
