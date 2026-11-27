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
  /** 앱 밖 파일(사진 선택·카메라 결과 등 URI)을 앱 관리 경로로 받은 그대로 복사한다. */
  copyIn(uri: string, to: string): Promise<void>;
  copy(from: string, to: string): Promise<void>;
  size(path: string): Promise<number>;
  /** 화면에 그릴 수 있는 주소 */
  uri(path: string): string;
  /** 업로드 폼에 넣을 파일 값(RN은 `{ uri, name, type }`) */
  formPart(path: string, name: string, type: string): Promise<unknown>;
  /** 가로 480px JPEG 미리보기의 업로드 폼 값(서버가 긴 변 480px로 다시 줄인다). 서버가 못 읽는 원본(HEIC 등)의 썸네일 재료다. */
  jpegPreview(path: string): Promise<unknown>;
  download(url: string, headers: Record<string, string>, to: string): Promise<void>;
  /** 기기에 남은 공간(바이트) */
  freeBytes(): Promise<number>;
}

type Bind = string | number | null;

/** expo-sqlite 데이터베이스 중 쓰는 부분 */
export interface Sql {
  execAsync(source: string): Promise<void>;
  runAsync(source: string, params: Bind[]): Promise<unknown>;
  getAllAsync<T>(source: string, params: Bind[]): Promise<T[]>;
}

export type Session = { token: string; accountId: string };

export interface Auth {
  /** 서버 요청에 쓸 세션. 로그인 상태에서만 있다(재인증 필요·로그아웃이면 null). */
  current(): Promise<Session | null>;
  /** 새 저장과 보내지 못한 자료가 귀속되는 계정. 로그인·재인증 필요 상태에서 있다. */
  owner(): Promise<string | null>;
}

/** 지금 연결 상태. `wifi`가 아니면 모바일 데이터로 본다. */
export interface Network {
  state(): Promise<{ online: boolean; wifi: boolean }>;
}

export type TransferState = 'device_saved' | 'sending' | 'server_saved';
export type WaitReason =
  | 'waiting_network'
  | 'waiting_wifi'
  | 'waiting_server_space'
  | 'waiting_login'
  | 'failed_retryable';

export type Kind = 'text' | 'link' | 'image';

/** 화면에 그릴 사진 주소. 서버 사진은 세션 헤더가 필요하다. */
export type ImageRef = { uri: string; headers?: Record<string, string> };

/**
 * 저장 입력. 사진은 장마다 하나씩 저장한다.
 * 텍스트·링크는 직접 입력하거나 다른 앱에서 공유로 받는다(기본은 직접 입력).
 */
export type NewMaterial =
  | { kind: 'text'; text: string; inputPath?: 'text_input' | 'share_in' }
  | { kind: 'link'; url: string; memo?: string; inputPath?: 'link_input' | 'share_in' }
  | {
      kind: 'image';
      inputPath: 'photo_import' | 'camera' | 'share_in';
      /** 공유로 사진과 함께 실제로 받은 링크·글(‘함께 받은 링크’ 출처) */
      sharedUrl?: string;
      sharedText?: string;
      uri: string;
      mimeType: string;
      fileSize: number;
      capturedAt?: string;
      location?: { lat: number; lng: number };
      /** 이 사진의 촬영 위치를 단서로 쓸지(기본 꺼짐). 위치가 있을 때만 켤 수 있다. */
      locationEnabled: boolean;
      /** 보완 사진이면 원래 항목. 별도 자료로 저장되고, 서버가 받으면 그 항목을 다시 알아본다. */
      supplementForItemId?: string;
      /** 저장하며 덧붙인 한마디(features.memoAnywhere). 서버가 정리할 때 단서로 쓴다. */
      memo?: string;
    };

/** 저장 전에 거절하거나 기기에 쓰지 못한 이유 */
export class SaveError extends Error {
  constructor(readonly reason: 'invalid' | 'unsupported' | 'too_large' | 'device_full') {
    super(reason);
  }
}

/** 보내는 중인 자료라 지금은 지울 수 없다(도착한 뒤에 지울 수 있다). */
export class SendingError extends Error {
  constructor() {
    super('material is being sent');
  }
}

export type LocalMaterial = {
  id: string;
  kind: Kind;
  savedAt: string;
  transferState: TransferState;
  waitReason: WaitReason | null;
  originalLost: boolean;
  preview: string;
  image?: ImageRef;
};

export type ServerMaterial = components['schemas']['MaterialSummary'] & { thumbnail?: ImageRef };

/** 다시 찾기 결과 하나: 서버 자료 카드와 어디서 일치했는지 */
export type SearchHit = ServerMaterial & { match: components['schemas']['TermMatch'] };
export type SearchField = components['schemas']['SearchField'];
export type NarrowQuery = components['schemas']['NarrowQuery'];
export type NarrowCondition = components['schemas']['NarrowCondition'];
export type ConditionCandidates = components['schemas']['ConditionCandidates'];
/** 좁혀 찾기 결과 하나: 조건 일치 근거(와 검색어가 있으면 단어 일치 근거) */
export type NarrowHit = ServerMaterial & Pick<components['schemas']['NarrowHit'], 'conditionMatch' | 'match'>;
/** 좁혀 찾기 결과. excluded는 조건이 서로 다른 항목에만 맞아 넣지 않은 자료다. */
export type NarrowResult = { hits: NarrowHit[]; excluded: ServerMaterial[] } | 'unavailable';
/** 검색 결과. 연결이 없거나 서버를 못 읽으면 `unavailable`이다. */
export type SearchResult = { hits: SearchHit[]; scope: SearchField[] } | 'unavailable';

/** 최근 본 사본: 온라인에서 연 상세의 스냅샷. 오프라인에서 읽기 전용으로 보여 준다. */
export type Snapshot = {
  kind: Kind;
  title: string;
  text?: string;
  url?: string;
  memo?: string;
  /** 최근 본 사본의 썸네일 파일(앱 관리 경로) */
  thumbnail?: string;
  /** 서버가 적용한 정리 내용(정리 전·기기에만 있으면 없다) */
  organization?: Organization;
  /** 링크 자료의 확보한 외부 내용 상태(확보 전이면 없다) */
  link?: LinkContent;
};

export type LinkContent = components['schemas']['LinkContent'];

export type Organization = components['schemas']['Organization'];
export type OrganizationEdit = components['schemas']['OrganizationEdit'];
export type Proposal = components['schemas']['Proposal'];
export type ReviewList = components['schemas']['ReviewList'];
/** 대상 카드. image는 대표 썸네일(연결 자료의 썸네일)이다. */
export type TargetCard = components['schemas']['TargetCard'] & { image?: ImageRef };
export type TargetList = Omit<components['schemas']['TargetList'], 'targets' | 'empty'> & {
  targets: TargetCard[];
  empty: TargetCard[];
};
export type TargetDetail = Omit<components['schemas']['TargetDetail'], 'materials'> & { materials: ServerMaterial[] };
export type ItemLink = components['schemas']['ItemLink'];
export type TargetMap = components['schemas']['TargetMap'];
export type MapInput = components['schemas']['MapInput'];
export type MapEvent = components['schemas']['MapEvent'];
export type LinkComparison = components['schemas']['LinkComparison'];
export type LinkCompared = components['schemas']['LinkCompared'];
export type LinkDecision = components['schemas']['LinkDecision'];
export type LinkWork = { state: 'applying' | 'failed'; decision: LinkDecision };
export type ShareSelection = Omit<components['schemas']['ShareSelection'], 'fingerprint'>;
/** 공개 항목. 사진이면 앱에서 그릴 원본 주소가 붙는다. */
export type ShareEntry = components['schemas']['ShareEntry'] & { image?: ImageRef };
export type ShareContent = Omit<components['schemas']['ShareContent'], 'entries'> & { entries: ShareEntry[] };
export type SharePreview = Omit<components['schemas']['SharePreview'], 'content'> & { content: ShareContent };
export type SharePage = Omit<components['schemas']['SharePage'], 'content'> & { content: ShareContent };
export type ShareStatus = { page: SharePage | null };
export type ShareOption = Omit<components['schemas']['ShareOption'], 'material'> & { material: ServerMaterial };
export type ShareOptions = Omit<components['schemas']['ShareOptions'], 'materials'> & { materials: ShareOption[] };
export type Processing = components['schemas']['Processing'];
export type DeletionImpact = components['schemas']['DeletionImpact'];
export type BundleCard = components['schemas']['BundleCard'] & { images: ImageRef[] };
export type BundleDetail = Omit<components['schemas']['BundleDetail'], 'materials'> & { materials: ServerMaterial[] };
/** unsent: 고른 자료 중 아직 서버에 없는(담을 수 없는) 수 */
export type BundleChoices = components['schemas']['BundleChoices'] & { unsent: number };
export type BundleRef = components['schemas']['BundleRefs']['bundles'][number];
export type SuggestionList = components['schemas']['SuggestionList'];
export type SuggestionDetail = Omit<components['schemas']['SuggestionDetail'], 'materials'> & { materials: ServerMaterial[] };
export type BundleCandidate = Omit<components['schemas']['BundleCandidates']['candidates'][number], 'material'> & {
  material: ServerMaterial;
};
/** count: 서버에서 찾은 자료 수, unsent: 아직 보내지 못해 기기에만 있는 자료 수 */
export type DeletePreview = { count: number; unsent: number; impacts: DeletionImpact[] };
export type Problem = components['schemas']['Problem'];

export type Detail =
  | {
      source: 'device' | 'server' | 'recent';
      snapshot: Snapshot;
      image?: ImageRef;
      /** 서버에서 읽었을 때만 있다 */
      processing?: Processing;
      problem?: Problem | null;
      /** 서버에서 읽었을 때만 있다: 사진 위치 사용, 단서 보완 상태와 보완 사진 짝 */
      locationEnabled?: boolean;
      hasLocation?: boolean;
      enrichItemId?: string | null;
      supplementFor?: SupplementRef | null;
      supplements?: SupplementRef[];
      /** 아직 기기에만 있는(보내는 중인) 보완 사진이 보완할 이 자료의 항목 */
      pendingSupplements?: string[];
    }
  | { source: 'unavailable' };

export type SupplementRef = components['schemas']['SupplementRef'];

type Row = {
  id: string;
  kind: Kind;
  input_path: string;
  saved_at: string;
  content_type: string | null;
  captured_at: string | null;
  capture_lat: number | null;
  capture_lng: number | null;
  location_enabled: number;
  memo: string | null;
  shared_url: string | null;
  shared_text: string | null;
  supplement_for_item_id: string | null;
  original_path: string;
  transfer_state: TransferState;
  wait_reason: WaitReason | null;
  original_lost: number;
};

const TMP = 'tmp';
const ORIGINALS = 'originals';
const RECENT = 'recent';
const EXPORTS = 'exports';
const SCHEMA_VERSION = 5;
const CELLULAR_UPLOAD = 'cellular_upload';
/** 저장할 때 원본 크기와 별도로 남겨 둘 기기 공간 */
const DEVICE_SPACE_MARGIN = 50 * 1024 * 1024;

export const EXTENSIONS: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/heic': 'heic',
  'image/heif': 'heif',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

const titleOf = (text: string) => text.split('\n')[0].slice(0, 80);
/** 서버 MaterialService.WEB_URL과 같은 규칙이다. 둘이 다르면 서버가 이 링크를 계속 거절한다. */
const isWebUrl = (url: string) => /^https?:\/\/[^\s/?#]+\S*$/i.test(url.trim());
const SERVER_READS = new Set(['image/jpeg', 'image/png', 'image/gif', 'image/webp']);
const MAX_ORIGINAL_BYTES = 'max_original_bytes';
const byteLength = (value: string) => new TextEncoder().encode(value).length;

export function createStore({
  files,
  sql,
  api,
  auth,
  network,
  baseUrl,
  maxOriginalBytes = 30 * 1024 * 1024,
  recentLimitBytes = 5 * 1024 * 1024,
  newId = () => crypto.randomUUID(),
  now = () => new Date(),
}: {
  files: Files;
  sql: Sql;
  api: Api;
  auth: Auth;
  network: Network;
  /** 서버 주소. 사진 주소를 만들 때 쓴다. */
  baseUrl: string;
  /** 서버에서 상한을 받기 전에 쓰는 원본 파일 크기 상한. 받은 뒤에는 서버 설정값을 쓴다. */
  maxOriginalBytes?: number;
  /** 최근 본 사본 총 용량 상한(설정값) */
  recentLimitBytes?: number;
  newId?: () => string;
  now?: () => Date;
}) {
  const listeners = new Set<() => void>();
  const notify = () => listeners.forEach((listener) => listener());
  // 항목별 반영 중·반영 실패인 연결 결정. 화면을 떠나도 자료 상세에서 보이고 다시 시도할 수 있다(앱 메모리에만 둔다).
  const linkWork = new Map<string, LinkWork>();
  // 정리 정보를 고친 자료. 자료 상세가 ‘묶음에 그대로 있어요’를 한 번 보여 주고 지운다(앱 메모리에만 둔다).
  const edited = new Set<string>();
  const resumeListeners = new Set<(count: number) => void>();
  const deletedListeners = new Set<(count: number) => void>();
  const original = (id: string) => `${ORIGINALS}/${id}`;

  let sending: Promise<void> | null = null;
  let sendAgain = false;
  // 기다리던 자료를 다시 보내기 시작할 때 알림을 한 번만 띄운다. 대기 자료가 모두 비면 다시 켠다.
  let resumeNoticeShown = false;
  // 마지막으로 받은 서버 목록. 목록을 못 받을 때(오프라인 등) 대신 보여 주며, 그 뒤 서버 보관이 확인된 자료도 앞에 붙인다.
  let lastServerList: { accountId: string | null; materials: ServerMaterial[] } = { accountId: null, materials: [] };
  // 서버 보관이 확인된 순서. 조회를 시작한 뒤 보낸 자료는 그 조회 결과에 없으니 합쳐서 남긴다.
  let sentCount = 0;
  const sentOrder = new Map<string, number>();
  // 목록 조회 순번. 더 나중에 시작한 조회 결과가 이미 반영됐으면 늦게 온 응답은 버린다.
  let listRequests = 0;
  let appliedListRequest = 0;

  const authHeader = (token: string) => ({ Authorization: `Bearer ${token}` });
  // 최근 본 사본을 지운 횟수(로그아웃·다른 계정 로그인). 요청 전에 읽어 두고, 응답을 기기에 쓰기 바로 앞에서
  // (사이에 await 없이) 비교한다. 그 사이 사본을 지웠으면 쓰지 않는다. 기기 DB는 보낸 순서대로 실행하므로
  // 비교 뒤에 시작한 정리는 이 쓰기를 지운다.
  let recentClears = 0;
  const clearedSince = (since: number) => recentClears !== since;
  const setState = (id: string, state: TransferState, reason: WaitReason | null = null) =>
    sql.runAsync(`update materials set transfer_state = ?, wait_reason = ? where id = ?`, [state, reason, id]);
  const waitAll = (accountId: string, reason: WaitReason) =>
    sql.runAsync(
      `update materials set wait_reason = ?
       where account_id = ? and transfer_state = 'device_saved' and original_lost = 0`,
      [reason, accountId],
    );

  /** 기기 DB 마이그레이션 한 단계. 중간에 실패하면 되돌려 다음 실행에서 처음부터 다시 한다. */
  async function migrate(statements: string) {
    await sql.execAsync('begin');
    try {
      await sql.execAsync(statements);
      await sql.execAsync('commit');
    } catch (e) {
      // SQLite가 이미 스스로 되돌렸으면 rollback이 실패하는데, 그 오류로 원래 오류를 가리지 않는다.
      await sql.execAsync('rollback').catch(() => {});
      throw e;
    }
  }

  async function setting(key: string): Promise<string | null> {
    const [row] = await sql.getAllAsync<{ value: string }>(`select value from settings where key = ?`, [key]);
    return row?.value ?? null;
  }

  /** 서버 설정의 원본 크기 상한을 받아 둔다. 못 받으면 마지막 값(없으면 기본값)을 쓴다. */
  async function refreshLimits(token: string) {
    const { data } = await api.GET('/api/storage/limits', { headers: authHeader(token) }).catch(() => ({ data: undefined }));
    if (data) await putSetting(MAX_ORIGINAL_BYTES, String(data.maxOriginalBytes));
  }

  const putSetting = (key: string, value: string) =>
    sql.runAsync(
      `insert into settings (key, value) values (?, ?) on conflict (key) do update set value = excluded.value`,
      [key, value],
    );

  async function upload(row: Row, token: string) {
    try {
      const fields: Record<string, string> = { kind: row.kind, inputPath: row.input_path, savedAt: row.saved_at };
      let file: unknown;
      let preview: unknown;
      if (row.kind === 'text') fields.text = await files.read(row.original_path);
      if (row.kind === 'link') fields.url = await files.read(row.original_path);
      // 저장하며 붙인 메모는 링크와 사진 모두 함께 보낸다(글 자료는 글 자체가 메모다).
      if (row.kind !== 'text' && row.memo) fields.memo = row.memo;
      if (row.kind === 'image') {
        const type = row.content_type ?? 'image/jpeg';
        file = await files.formPart(row.original_path, `${row.id}.${EXTENSIONS[type] ?? 'bin'}`, type);
        if (!SERVER_READS.has(type)) preview = await files.jpegPreview(row.original_path).catch(() => undefined);
        if (row.captured_at) fields.capturedAt = row.captured_at;
        if (row.capture_lat != null && row.capture_lng != null) {
          fields.captureLat = String(row.capture_lat);
          fields.captureLng = String(row.capture_lng);
        }
        fields.locationEnabled = row.location_enabled ? 'true' : 'false';
        if (row.shared_url) fields.sharedUrl = row.shared_url;
        if (row.shared_text) fields.sharedText = row.shared_text;
        if (row.supplement_for_item_id) fields.supplementForItemId = row.supplement_for_item_id;
      }
      const { data, error, response } = await api.PUT('/api/materials/{id}', {
        params: { path: { id: row.id } },
        headers: authHeader(token),
        body: fields as never,
        bodySerializer: () => {
          const form = new FormData();
          for (const [key, value] of Object.entries(fields)) form.append(key, value);
          if (file) form.append('file', file as Blob);
          if (preview) form.append('preview', preview as Blob);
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
    if (!session) {
      // 재인증 필요: 보내지 않고 ‘로그인하면 보내요’로 둔다. 같은 계정으로 돌아오면 다시 보낸다.
      const owner = await auth.owner();
      if (owner) await waitAll(owner, 'waiting_login');
      notify();
      return;
    }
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
    await refreshLimits(session.token);
    // 재시도 실패만 남은 경우는 ‘기다리던 자료’로 보지 않는다.
    if (!resumeNoticeShown && rows.some((row) => row.wait_reason && row.wait_reason !== 'failed_retryable')) {
      resumeNoticeShown = true;
      resumeListeners.forEach((listener) => listener(rows.length));
    }
    // shortcut: 한 번에 하나씩 보내고 실패한 자료는 다음 재전송 시점에 다시 보낸다. 동시 전송 수·재시도 간격 설정이 필요해지면 여기서 나눈다.
    for (const row of rows) {
      await setState(row.id, 'sending');
      notify();
      if (!(await files.size(row.original_path).then(() => true, () => false))) {
        await sql.runAsync(`update materials set original_lost = 1, transfer_state = 'device_saved' where id = ?`, [
          row.id,
        ]);
        notify();
        continue;
      }
      const since = recentClears;
      const result = await upload(row, session.token);
      if (result === 'saved') {
        const snapshot = await localSnapshot(row);
        await setState(row.id, 'server_saved');
        await files.remove(row.original_path);
        await rememberSent(session, row, snapshot, since);
      } else if (result === 'failed') {
        await setState(row.id, 'device_saved', 'failed_retryable');
      } else {
        await setState(row.id, 'device_saved');
        if (result === 'offline') return stop('waiting_network');
        if (result === 'server_full') return stop('waiting_server_space');
        // 401: 세션 코어가 이미 재인증 필요(또는 계정 삭제 정리)로 바꿨다.
        return stop('waiting_login');
      }
      notify();
    }
  }

  async function recordRecent(id: string, accountId: string, snapshot: Snapshot, since: number, thumbnail?: ImageRef) {
    let thumbBytes = 0;
    if (thumbnail) {
      const path = `${RECENT}/${id}.jpg`;
      try {
        await files.download(thumbnail.uri, thumbnail.headers ?? {}, path);
        thumbBytes = await files.size(path);
        snapshot = { ...snapshot, thumbnail: path };
      } catch {
        // 썸네일을 못 받아도 글 정보는 남긴다.
      }
    }
    // 썸네일을 받는 사이 사본을 지웠으면(로그아웃 등) 남기지 않는다.
    if (clearedSince(since)) {
      if (snapshot.thumbnail) await files.remove(snapshot.thumbnail);
      return;
    }
    const json = JSON.stringify(snapshot);
    await sql.runAsync(
      `insert into recent_views (material_id, account_id, snapshot, bytes, viewed_at) values (?, ?, ?, ?, ?)
       on conflict (material_id) do update set
         account_id = excluded.account_id, snapshot = excluded.snapshot, bytes = excluded.bytes,
         viewed_at = excluded.viewed_at`,
      [id, accountId, json, byteLength(json) + thumbBytes, now().toISOString()],
    );
    // 상한을 넘으면 마지막 열람이 오래된 것부터 지운다. 미전송 원본은 이 표에 없으니 정리 대상이 아니다.
    const views = await sql.getAllAsync<{ material_id: string; bytes: number; snapshot: string }>(
      `select material_id, bytes, snapshot from recent_views order by viewed_at desc`,
      [],
    );
    let total = 0;
    for (const view of views) {
      total += view.bytes;
      // 방금 본 사본은 혼자 상한을 넘어도 남긴다. 정리는 더 오래 전에 본 것부터다.
      if (view.material_id !== id && total > recentLimitBytes) {
        await sql.runAsync(`delete from recent_views where material_id = ?`, [view.material_id]);
        const old: Snapshot = JSON.parse(view.snapshot);
        if (old.thumbnail) await files.remove(old.thumbnail);
      }
    }
  }

  /** 서버 목록과 같은 미리보기 규칙: 텍스트는 앞 200자, 링크는 URL, 사진은 없음 */
  const previewOf = (snapshot: Snapshot | null) =>
    (snapshot?.kind === 'text' ? snapshot.text : snapshot?.kind === 'link' ? snapshot.url : undefined)?.slice(0, 200);

  const SERVER_LIST = 'server_list';

  /** 마지막 서버 목록을 기기에 남긴다. 앱을 오프라인으로 새로 켜도 목록(과 최근 본 사본으로 가는 길)이 있게 한다. */
  async function persistServerList() {
    // 썸네일 주소의 세션 헤더는 SQLite에 남기지 않는다. 불러올 때 현재 토큰으로 다시 만든다.
    const materials = lastServerList.materials.map(({ thumbnail: _, ...m }) => m);
    await putSetting(SERVER_LIST, JSON.stringify({ accountId: lastServerList.accountId, materials }));
  }

  /** 이 계정의 마지막 서버 목록. 메모리에 없으면 기기에 남긴 것을 읽는다. */
  async function cachedServerList(session: Session) {
    if (lastServerList.accountId !== session.accountId) {
      const saved = await setting(SERVER_LIST);
      // 읽는 사이 다른 호출이 이미 이 계정 목록을 채웠으면 덮어쓰지 않는다.
      if (lastServerList.accountId === session.accountId) return lastServerList.materials;
      const parsed = saved ? (JSON.parse(saved) as { accountId: string; materials: ServerMaterial[] }) : null;
      lastServerList =
        parsed?.accountId === session.accountId
          ? {
              accountId: session.accountId,
              materials: parsed.materials.map((m) => ({
                ...m,
                thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
              })),
            }
          : { accountId: session.accountId, materials: [] };
    }
    return lastServerList.materials;
  }

  async function rememberSent(session: Session, row: Row, snapshot: Snapshot | null, since: number) {
    sentOrder.set(row.id, ++sentCount);
    await cachedServerList(session);
    // 업로드를 기다리는 사이 사본을 지웠으면(로그아웃 등) 목록을 다시 만들지 않는다.
    if (clearedSince(since)) return;
    if (lastServerList.materials.some((m) => m.id === row.id)) return;
    lastServerList.materials = [
      {
        id: row.id,
        kind: row.kind,
        savedAt: row.saved_at,
        preview: previewOf(snapshot),
        hasThumbnail: false,
        processing: 'processing',
      },
      ...lastServerList.materials,
    ];
    await persistServerList();
  }

  const serverImage = (id: string, which: 'original' | 'thumbnail', token: string): ImageRef => ({
    uri: `${baseUrl}/api/materials/${id}/${which}`,
    headers: authHeader(token),
  });
  // 미리보기·공유 관리에서 사진은 내 원본으로 그린다(받는 사람 페이지와 같은 이미지).
  const shareContent = (content: components['schemas']['ShareContent'], token: string): ShareContent => ({
    ...content,
    entries: content.entries.map((e) => ({
      ...e,
      image: e.hasImage ? serverImage(e.materialId, 'original', token) : undefined,
    })),
  });

  async function localSnapshot(row: Row): Promise<Snapshot | null> {
    if (row.kind === 'image') return { kind: 'image', title: '사진' };
    const content = await files.read(row.original_path).catch(() => null);
    if (content == null) return null;
    return row.kind === 'link'
      ? { kind: 'link', title: content, url: content, memo: row.memo ?? undefined }
      : { kind: 'text', title: titleOf(content), text: content };
  }

  /** 묶음 쓰기 요청: 실패하면 오류를 던지고, 성공하면 화면에 알리고 응답 본문을 돌려준다. */
  async function bundleCall<T>(
    what: string,
    call: (headers: Record<string, string>) => Promise<{ data?: T; response: Response }>,
  ): Promise<T | undefined> {
    const session = await auth.current();
    if (!session) throw new Error('signed out');
    const { data, response } = await call(authHeader(session.token));
    if (!response.ok) throw new Error(`${what} bundle failed: ${response.status}`);
    notify();
    return data;
  }

  /** 서버 자료 요약에 썸네일 이미지를 붙인다(제안 근거 자료·추가 후보) */
  const withThumbnail = (m: components['schemas']['MaterialSummary'], token: string): ServerMaterial => ({
    ...m,
    thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', token) : undefined,
  });

  /** 고른 자료 중 아직 서버 보관이 확인되지 않은(기기에만 있는) 행 */
  async function unsentRows(session: Session, ids: string[]) {
    const marks = ids.map(() => '?').join(', ');
    return sql.getAllAsync<Row>(
      `select * from materials where account_id = ? and transfer_state <> 'server_saved' and id in (${marks})`,
      [session.accountId, ...ids],
    );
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
        await migrate(`
          alter table materials add column wait_reason text;
          create table recent_views (
            material_id text primary key not null,
            account_id text not null,
            snapshot text not null,
            bytes integer not null,
            viewed_at text not null
          );
          create table settings (key text primary key not null, value text not null);
          pragma user_version = 2;
        `);
      }
      if (version < 3) {
        await migrate(`
          alter table materials add column content_type text;
          alter table materials add column captured_at text;
          alter table materials add column capture_lat real;
          alter table materials add column capture_lng real;
          alter table materials add column memo text;
          pragma user_version = 3;
        `);
      }
      if (version < 4) {
        await migrate(`
          alter table materials add column shared_url text;
          alter table materials add column shared_text text;
          pragma user_version = 4;
        `);
      }
      if (version < 5) {
        await migrate(`
          alter table materials add column supplement_for_item_id text;
          pragma user_version = ${SCHEMA_VERSION};
        `);
      }
      // 보내는 도중 앱이 꺼졌으면 다시 보낼 대상으로 돌린다.
      await sql.runAsync(`update materials set transfer_state = 'device_saved' where transfer_state = 'sending'`, []);
      for (const dir of [TMP, EXPORTS]) for (const name of await files.list(dir)) await files.remove(`${dir}/${name}`);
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
     * 동영상·임의 파일·크기 상한 초과는 쓰기 전에 `SaveError`로 거절한다.
     */
    async save(input: NewMaterial): Promise<{ id: string }> {
      // 재인증 필요 상태에서도 원래 계정에 저장한다. 로그아웃 상태에서는 받지 않는다.
      const owner = await auth.owner();
      if (!owner) throw new Error('signed out');
      const signedIn = (await auth.current())?.accountId === owner;
      if (input.kind === 'text' && !input.text.trim()) throw new SaveError('invalid');
      if (input.kind === 'link' && !isWebUrl(input.url)) throw new SaveError('invalid');
      const limit = Number((await setting(MAX_ORIGINAL_BYTES)) ?? maxOriginalBytes);
      if (input.kind === 'image') {
        if (!EXTENSIONS[input.mimeType]) throw new SaveError('unsupported');
        if (input.fileSize > limit) throw new SaveError('too_large');
        if (input.locationEnabled && !input.location) throw new SaveError('invalid');
      }
      const image = input.kind === 'image' ? input : null;
      const size = image?.fileSize ?? 0;
      if ((await files.freeBytes()) < size + DEVICE_SPACE_MARGIN) throw new SaveError('device_full');
      const id = newId();
      const tmp = `${TMP}/${id}`;
      try {
        if (input.kind === 'image') {
          await files.copyIn(input.uri, tmp);
          // 공유는 크기를 모른 채(0) 올 수 있어 복사한 실제 크기로 다시 본다.
          if ((await files.size(tmp)) > limit) throw new SaveError('too_large');
        }
        else await files.write(tmp, input.kind === 'text' ? input.text : input.url.trim());
        await files.move(tmp, original(id));
        await sql.runAsync(
          `insert into materials (id, account_id, kind, input_path, saved_at, original_path, transfer_state, wait_reason,
                                  content_type, captured_at, capture_lat, capture_lng, location_enabled, memo,
                                  shared_url, shared_text, supplement_for_item_id)
           values (?, ?, ?, ?, ?, ?, 'device_saved', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            id,
            owner,
            input.kind,
            image ? image.inputPath : (input.inputPath ?? `${input.kind}_input`),
            now().toISOString(),
            original(id),
            signedIn ? null : 'waiting_login',
            image?.mimeType ?? null,
            image?.capturedAt ?? null,
            image?.location?.lat ?? null,
            image?.location?.lng ?? null,
            image?.locationEnabled ? 1 : 0,
            (input.kind === 'text' ? null : input.memo?.trim()) || null,
            image?.sharedUrl ?? null,
            image?.sharedText ?? null,
            image?.supplementForItemId ?? null,
          ],
        );
      } catch (e) {
        await files.remove(tmp).catch(() => {});
        await files.remove(original(id)).catch(() => {});
        throw e;
      }
      notify();
      void store.sendPending();
      return { id };
    },

    /** 현재 계정에서 아직 서버 보관이 확인되지 않은 자료. 최근 저장순이다. */
    async pending(): Promise<LocalMaterial[]> {
      const owner = await auth.owner();
      if (!owner) return [];
      const rows = await sql.getAllAsync<Row>(
        `select * from materials where account_id = ? and transfer_state <> 'server_saved' order by saved_at desc`,
        [owner],
      );
      return Promise.all(
        rows.map(async (row) => {
          const lost = row.original_lost === 1;
          // 보내는 도중 서버 보관이 확인돼 사본이 지워졌을 수 있다.
          const snapshot = lost ? null : await localSnapshot(row);
          return {
            id: row.id,
            kind: row.kind,
            savedAt: row.saved_at,
            transferState: row.transfer_state,
            waitReason: row.wait_reason,
            originalLost: lost,
            preview: row.kind === 'image' ? '' : (snapshot?.title ?? '').slice(0, 200),
            image: row.kind === 'image' && !lost ? { uri: files.uri(row.original_path) } : undefined,
          };
        }),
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
      // 다른 계정의 자료는 그 계정으로 로그인해야 지울 수 있다.
      const owner = await auth.owner();
      if (!owner) return;
      const [row] = await sql.getAllAsync<Row>(
        `select * from materials where id = ? and account_id = ? and transfer_state = 'device_saved'`,
        [id, owner],
      );
      if (!row) return;
      await sql.runAsync(`delete from materials where id = ?`, [id]);
      await files.remove(row.original_path);
      notify();
    },

    /**
     * 자료 삭제 미리보기. 서버 자료는 서버가 영향을 계산하고, 기기에만 있는 자료는 개수만 센다.
     * 서버 자료가 있는데 서버를 못 읽으면 `unavailable`이다(서버 자료 삭제는 연결이 필요하다).
     * 보내는 중인 자료가 있으면 `sending`이다(도착한 뒤에 지울 수 있다).
     */
    async deletePreview(ids: string[]): Promise<DeletePreview | 'unavailable' | 'sending'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const rows = await unsentRows(session, ids);
      if (rows.some((row) => row.transfer_state === 'sending')) return 'sending';
      const local = new Set(rows.map((row) => row.id));
      const remote = ids.filter((id) => !local.has(id));
      if (!remote.length) return { count: 0, unsent: local.size, impacts: [] };
      const { data } = await api
        .POST('/api/materials/delete-preview', { body: { ids: remote }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ? { ...data, unsent: local.size } : 'unavailable';
    },

    /**
     * 자료 삭제(한 건·여러 건). 서버 자료를 먼저 지우고, 성공한 뒤에만 기기에만 있는 자료와 기기에 남긴 사본을 지운다.
     * 실패하면 아무것도 지우지 않고 오류를 던진다. 보내는 중인 자료는 도착한 뒤에 지울 수 있다.
     */
    async deleteMaterials(ids: string[]) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const local = await unsentRows(session, ids);
      if (local.some((row) => row.transfer_state === 'sending')) throw new SendingError();
      const localIds = new Set(local.map((row) => row.id));
      const remote = ids.filter((id) => !localIds.has(id));
      const since = recentClears;
      if (remote.length) {
        const { response } = await api.POST('/api/materials/delete', {
          body: { ids: remote },
          headers: authHeader(session.token),
        });
        if (!response.ok) throw new Error(`delete failed: ${response.status}`);
      }
      for (const row of local) {
        await sql.runAsync(`delete from materials where id = ?`, [row.id]);
        await files.remove(row.original_path);
      }
      // 지운 서버 자료는 마지막 목록·최근 본 사본에서도 뺀다(오프라인에서 다시 보이지 않게).
      const gone = new Set(remote);
      await cachedServerList(session);
      // 삭제를 기다리는 사이 사본을 지웠으면(로그아웃 등) 목록을 다시 쓰지 않는다.
      if (!clearedSince(since)) {
        lastServerList.materials = lastServerList.materials.filter((m) => !gone.has(m.id));
        await persistServerList();
      }
      for (const id of remote) {
        const [view] = await sql.getAllAsync<{ snapshot: string }>(
          `select snapshot from recent_views where material_id = ?`,
          [id],
        );
        if (!view) continue;
        await sql.runAsync(`delete from recent_views where material_id = ?`, [id]);
        const old: Snapshot = JSON.parse(view.snapshot);
        if (old.thumbnail) await files.remove(old.thumbnail);
      }
      notify();
      deletedListeners.forEach((listener) => listener(ids.length));
    },

    /** 기기 로컬 설정 ‘모바일 데이터로도 원본 보내기’. 기본 켜짐. */
    async cellularUpload(): Promise<boolean> {
      return (await setting(CELLULAR_UPLOAD)) !== 'off';
    },

    async setCellularUpload(enabled: boolean) {
      await putSetting(CELLULAR_UPLOAD, enabled ? 'on' : 'off');
      void store.sendPending();
    },

    /** 서버 보관함 목록. 받지 못하면 마지막 목록(그 뒤 보낸 자료 포함)을 돌려준다. */
    async serverList(): Promise<ServerMaterial[]> {
      const session = await auth.current();
      if (!session) return [];
      const startedAt = sentCount;
      const since = recentClears;
      const request = ++listRequests;
      const { data } = await api
        .GET('/api/materials', { headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      const cached = await cachedServerList(session);
      // 응답을 기다리는 사이 사본을 지웠으면(로그아웃 등) 되살리지 않는다. 여기부터 저장까지 await가 없다.
      if (clearedSince(since)) return [];
      if (!data || request < appliedListRequest) return [...cached];
      appliedListRequest = request;
      const fetched = data.materials.map((m) => ({
        ...m,
        thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
      }));
      const ids = new Set(fetched.map((m) => m.id));
      // 이 조회 전에 보낸 자료가 서버 목록에 나타났으면 더 기억할 필요가 없다.
      for (const id of ids) if ((sentOrder.get(id) ?? 0) <= startedAt) sentOrder.delete(id);
      const sentDuringFetch = cached.filter((m) => !ids.has(m.id) && (sentOrder.get(m.id) ?? 0) > startedAt);
      lastServerList = { accountId: session.accountId, materials: [...sentDuringFetch, ...fetched] };
      await persistServerList();
      return [...lastServerList.materials];
    },

    /** 기억나는 단어로 서버 보관함을 찾는다(최근 저장순, 자료마다 일치 근거). */
    async search(query: string): Promise<SearchResult> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/search', { params: { query: { q: query } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return {
        scope: data.scope,
        hits: data.materials.map((m) => ({
          ...m,
          thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
        })),
      };
    },

    /** 좁혀 찾기(저장 정보는 자료 단위, 내용 조건은 같은 항목 단위) */
    async narrow(query: NarrowQuery): Promise<NarrowResult> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .POST('/api/search/narrow', { body: query, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      const withThumbnail = <T extends { id: string; hasThumbnail: boolean }>(m: T) => ({
        ...m,
        thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
      });
      return { hits: data.materials.map(withThumbnail), excluded: data.excluded.map(withThumbnail) };
    },

    /** 좁혀 찾기 조건 후보(보관함에 실제로 있는 값). 못 받으면 null이다. */
    async conditions(): Promise<ConditionCandidates | null> {
      const session = await auth.current();
      if (!session) return null;
      const { data } = await api
        .GET('/api/search/conditions', { headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ?? null;
    },

    /** 빠른 검색어(보관함 빈도 상위). 못 받으면 비운다. */
    async quickTerms(): Promise<string[]> {
      const session = await auth.current();
      if (!session) return [];
      const { data } = await api
        .GET('/api/search/quick-terms', { headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data?.terms ?? [];
    },

    /** 서버에 있는 사진 자료의 원본 이미지(꺼내 보기가 썸네일 위에 선명하게 그린다). 로그인 전이면 null */
    async originalImage(id: string): Promise<ImageRef | null> {
      const session = await auth.current();
      return session ? serverImage(id, 'original', session.token) : null;
    },

    /**
     * 자료 상세. 아직 기기에만 있으면 기기 사본을, 온라인이면 서버를 읽어 최근 본 사본으로 남긴다.
     * 서버를 못 읽으면 최근 본 사본을, 그것도 없으면 `unavailable`을 돌려준다.
     */
    async detail(id: string): Promise<Detail> {
      const owner = await auth.owner();
      if (!owner) return { source: 'unavailable' };
      const [local] = await sql.getAllAsync<Row>(
        `select * from materials
         where id = ? and account_id = ? and transfer_state <> 'server_saved' and original_lost = 0`,
        [id, owner],
      );
      const localCopy = local && (await localSnapshot(local));
      if (local && localCopy) {
        return {
          source: 'device',
          snapshot: localCopy,
          image: local.kind === 'image' ? { uri: files.uri(local.original_path) } : undefined,
        };
      }
      // 재인증 필요: 서버도 최근 본 사본도 보이지 않는다(사본은 지우지 않고 숨긴다).
      const session = await auth.current();
      if (!session) return { source: 'unavailable' };
      const since = recentClears;
      const fetched = await api
        .GET('/api/materials/{id}', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => null);
      const m = fetched?.data;
      if (m && clearedSince(since)) return { source: 'unavailable' };
      if (m) {
        const base: Snapshot =
          m.kind === 'image'
            ? { kind: 'image', title: '사진' }
            : m.kind === 'link'
              ? { kind: 'link', title: m.url ?? '', url: m.url }
              : { kind: 'text', title: titleOf(m.text ?? ''), text: m.text ?? '' };
        const snapshot: Snapshot = {
          ...base,
          // 자료 메모는 종류와 상관없이 자료 자체에 붙는다.
          ...(m.memo ? { memo: m.memo } : {}),
          ...(m.organization ? { organization: m.organization } : {}),
          ...(m.link ? { link: m.link } : {}),
        };
        await recordRecent(
          id,
          session.accountId,
          snapshot,
          since,
          m.hasThumbnail ? serverImage(id, 'thumbnail', session.token) : undefined,
        );
        const itemIds = (m.organization?.items ?? []).map((i) => i.id);
        const pending = itemIds.length
          ? await sql.getAllAsync<{ item: string }>(
              `select distinct supplement_for_item_id as item from materials
               where account_id = ? and transfer_state <> 'server_saved'
                 and supplement_for_item_id in (${itemIds.map(() => '?').join(',')})`,
              [session.accountId, ...itemIds],
            )
          : [];
        // 상세도 업로드 때 만든 썸네일을 쓴다. 썸네일이 없을 때만 원본을 받는다(원본은 사진첩 저장에 쓴다).
        return {
          source: 'server',
          snapshot,
          image: m.kind === 'image' ? serverImage(id, m.hasThumbnail ? 'thumbnail' : 'original', session.token) : undefined,
          processing: m.processing,
          problem: m.problem,
          locationEnabled: m.locationEnabled,
          hasLocation: m.hasLocation,
          enrichItemId: m.enrichItemId,
          supplementFor: m.supplementFor,
          supplements: m.supplements,
          pendingSupplements: pending.map((r) => r.item),
        };
      }
      const [recent] = await sql.getAllAsync<{ snapshot: string }>(
        `select snapshot from recent_views where material_id = ? and account_id = ?`,
        [id, session.accountId],
      );
      if (!recent) return { source: 'unavailable' };
      const snapshot: Snapshot = JSON.parse(recent.snapshot);
      return { source: 'recent', snapshot, image: snapshot.thumbnail ? { uri: files.uri(snapshot.thumbnail) } : undefined };
    },

    /** ‘다시 시도’: 서버에 정리 작업을 새로 등록한다. 실패하면 오류를 던진다. */
    async reorganize(id: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.POST('/api/materials/{id}/organize', {
        params: { path: { id } },
        headers: authHeader(session.token),
      });
      if (!response.ok) throw new Error(`reorganize failed: ${response.status}`);
      notify();
    },

    /** 자료 메모(자료 자체에 붙인다, 비우면 지운다). 정리 중·정리 대기에도 된다. 실패하면 오류를 던진다. */
    async saveMaterialMemo(id: string, memo: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.PUT('/api/materials/{id}/memo', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: { memo },
      });
      if (!response.ok) throw new Error(`memo failed: ${response.status}`);
      notify();
    },

    /** ‘아는 내용 적기’: 항목에 사용자 단서를 붙여 그 항목만 다시 알아본다. 실패하면 오류를 던진다. */
    async addClue(id: string, itemId: string, text: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.POST('/api/materials/{id}/items/{itemId}/clues', {
        params: { path: { id, itemId } },
        headers: authHeader(session.token),
        body: { text },
      });
      if (!response.ok) throw new Error(`clue failed: ${response.status}`);
      notify();
    },

    /** 사진별 위치 사용 켜기·끄기(끌 때 reanalyze면 위치 없이 다시 분석). 실패하면 오류를 던진다. */
    async setLocation(id: string, enabled: boolean, reanalyze: boolean) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.PUT('/api/materials/{id}/location', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: { enabled, reanalyze },
      });
      if (!response.ok) throw new Error(`location failed: ${response.status}`);
      notify();
    },

    /** ‘재분석’: 사용자가 요청한 재분석 작업을 등록한다. 실패하면 오류를 던진다. */
    async reanalyze(id: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.POST('/api/materials/{id}/reanalyze', {
        params: { path: { id } },
        headers: authHeader(session.token),
      });
      if (!response.ok) throw new Error(`reanalyze failed: ${response.status}`);
      notify();
    },

    /** 정리 정보 수정. 범위(자료 전체 / 항목 하나)의 값 전체를 보낸다. 실패하면 오류를 던진다(서버 값은 그대로다). */
    async editOrganization(id: string, edit: OrganizationEdit) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.PUT('/api/materials/{id}/organization', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: edit,
      });
      if (!response.ok) throw new Error(`edit failed: ${response.status}`);
      edited.add(id);
      notify();
    },

    /**
     * 정리 정보를 고친 뒤 처음 한 번만, 그 자료가 들어 있는 묶음을 돌려준다(‘그대로 두기 / 묶음에서 빼기’).
     * 고치지 않았거나 이미 보여 줬으면 빈 목록이다. 못 읽으면 빈 목록이고, 다음에 다시 묻는다.
     */
    async bundleNotice(materialId: string): Promise<BundleRef[]> {
      const session = await auth.current();
      if (!session || !edited.delete(materialId)) return [];
      const { data } = await api
        .GET('/api/materials/{id}/bundles', { params: { path: { id: materialId } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) edited.add(materialId);
      return data?.bundles ?? [];
    },

    /** 묶음 탭 목록(마지막 열람순). 못 읽으면 `unavailable`이다. */
    async bundles(): Promise<BundleCard[] | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api.GET('/api/bundles', { headers: authHeader(session.token) }).catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return data.bundles.map((b) => ({
        ...b,
        images: b.thumbnailMaterialIds.map((mid) => serverImage(mid, 'thumbnail', session.token)),
      }));
    },

    /** 묶음 상세. 없거나 못 읽으면 `unavailable`이다. */
    async bundle(id: string): Promise<BundleDetail | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/bundles/{id}', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return {
        ...data,
        materials: data.materials.map((m) => ({
          ...m,
          thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
        })),
      };
    },

    /** 묶음 상세를 연 기록(열람순·자주 여는 묶음). 실패해도 화면에는 영향이 없다. */
    async bundleOpened(id: string) {
      const session = await auth.current();
      if (!session) return;
      await api
        .POST('/api/bundles/{id}/opened', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => {});
    },

    /** ‘묶음에 담기’의 묶음 목록. 기기에만 있는 자료는 담을 수 없어 따로 센다. 못 읽으면 `unavailable`이다. */
    async bundleChoices(ids: string[]): Promise<BundleChoices | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const unsent = (await unsentRows(session, ids)).length;
      const { data } = await api
        .POST('/api/bundles/choices', { body: { ids }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ? { ...data, unsent } : 'unavailable';
    },

    /** 이름만으로 묶음을 만든다(고른 자료가 있으면 함께 담는다). 새 묶음 ID를 돌려준다. 실패하면 오류를 던진다. */
    async createBundle(name: string, materialIds: string[] = []): Promise<string> {
      const data = await bundleCall('create', (headers) => api.POST('/api/bundles', { body: { name, materialIds }, headers }));
      if (!data) throw new Error('create bundle failed: no body');
      return data.id;
    },

    /** 고른 자료를 담는다(이미 있는 자료는 건너뛴다). 새로 담은 수를 돌려준다. 실패하면 오류를 던진다. */
    async addToBundle(id: string, ids: string[]): Promise<number> {
      const data = await bundleCall('add to', (headers) =>
        api.POST('/api/bundles/{id}/materials', { params: { path: { id } }, body: { ids }, headers }),
      );
      if (!data) throw new Error('add to bundle failed: no body');
      return data.added;
    },

    /** 이 묶음에서만 뺀다. 실패하면 오류를 던진다. */
    async removeFromBundle(id: string, ids: string[]) {
      await bundleCall('remove', (headers) =>
        api.POST('/api/bundles/{id}/materials/remove', { params: { path: { id } }, body: { ids }, headers }),
      );
    },

    async renameBundle(id: string, name: string) {
      await bundleCall('rename', (headers) =>
        api.PUT('/api/bundles/{id}/name', { params: { path: { id } }, body: { name }, headers }),
      );
    },

    /** 묶음만 지운다(자료는 남는다). 실패하면 오류를 던진다. */
    async deleteBundle(id: string) {
      await bundleCall('delete', (headers) => api.DELETE('/api/bundles/{id}', { params: { path: { id } }, headers }));
    },

    /** 제안 모음·홈 한 줄(목적 질문과 추가 후보가 있는 묶음). 못 읽으면 `unavailable`이다. */
    async suggestions(): Promise<SuggestionList | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api.GET('/api/suggestions', { headers: authHeader(session.token) }).catch(() => ({ data: undefined }));
      return data ?? 'unavailable';
    },

    /** 목적 질문과 근거 자료. 없거나 못 읽으면 `unavailable`이다. */
    async suggestion(id: string): Promise<SuggestionDetail | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/suggestions/{id}', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ? { ...data, materials: data.materials.map((m) => withThumbnail(m, session.token)) } : 'unavailable';
    },

    /** 목적 질문 응답(검토·확인만·아니에요·나중에). 응답한 뒤의 질문을 돌려준다. 실패하면 오류를 던진다. */
    async answerSuggestion(id: string, answer: 'review' | 'confirm' | 'reject' | 'later'): Promise<SuggestionDetail> {
      const session = await auth.current();
      const data = await bundleCall('answer', (headers) =>
        api.POST('/api/suggestions/{id}/answer', { params: { path: { id } }, body: { answer }, headers }),
      );
      if (!data || !session) throw new Error('answer suggestion failed: no body');
      return { ...data, materials: data.materials.map((m) => withThumbnail(m, session.token)) };
    },

    /** 검토한 이름과 고른 근거 자료로 묶음을 만든다(한 트랜잭션). 새 묶음 ID를 돌려준다. 실패하면 오류를 던진다. */
    async createSuggestedBundle(id: string, name: string, materialIds: string[]): Promise<string> {
      const data = await bundleCall('create suggested', (headers) =>
        api.POST('/api/suggestions/{id}/bundle', { params: { path: { id } }, body: { name, materialIds }, headers }),
      );
      if (!data) throw new Error('create suggested bundle failed: no body');
      return data.id;
    },

    /** 묶음 상세 ‘추가 후보’. 못 읽으면 `unavailable`이다. */
    async bundleCandidates(id: string): Promise<BundleCandidate[] | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/bundles/{id}/candidates', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data
        ? data.candidates.map((c) => ({ ...c, material: withThumbnail(c.material, session.token) }))
        : 'unavailable';
    },

    /** 고른 후보만 묶음에 넣는다. 넣은 수를 돌려준다. 실패하면 오류를 던진다(아무것도 넣지 않았다). */
    async addCandidates(id: string, ids: string[]): Promise<number> {
      const data = await bundleCall('add candidates to', (headers) =>
        api.POST('/api/bundles/{id}/candidates', { params: { path: { id } }, body: { ids }, headers }),
      );
      if (!data) throw new Error('add candidates failed: no body');
      return data.added;
    },

    /** ‘이번 후보는 넣지 않기’. 실패하면 오류를 던진다. */
    async dismissCandidates(id: string, ids: string[]) {
      await bundleCall('dismiss candidates of', (headers) =>
        api.POST('/api/bundles/{id}/candidates/dismiss', { params: { path: { id } }, body: { ids }, headers }),
      );
    },

    /** 범위의 변경 제안을 ‘지금 값 유지’(keep) 또는 ‘제안 적용’(apply)한다. 실패하면 오류를 던진다. */
    async decideProposals(id: string, itemId: string | null, decision: 'keep' | 'apply') {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.POST('/api/materials/{id}/proposals', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: { itemId, decision },
      });
      if (!response.ok) throw new Error(`decide failed: ${response.status}`);
      notify();
    },

    /** [로컬 시연 전용 — 커밋 금지] 보관함 목적 그룹(AI). 못 읽으면 `unavailable`이다. */
    async materialGroups(): Promise<{ groups: { name: string; materialIds: string[]; reason: string }[] } | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      try {
        const response = await fetch(`${baseUrl}/api/material-groups`, { headers: authHeader(session.token) });
        if (!response.ok) return 'unavailable';
        return await response.json();
      } catch {
        return 'unavailable';
      }
    },

    /** 보관함 묶어 보기에 쓰는 자료별 정리 값(features.groupFacets). 못 읽거나 서버 기능이 꺼져 있으면 `unavailable`이다. */
    async materialFacets(): Promise<import('./groups').Facets | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      try {
        const response = await fetch(`${baseUrl}/api/material-facets`, { headers: authHeader(session.token) });
        if (!response.ok) return 'unavailable';
        return await response.json();
      } catch {
        return 'unavailable';
      }
    },

    /** 내 정리 기준(features.myRules). 못 읽거나 서버 기능이 꺼져 있으면 `unavailable`이다. */
    async agentRules(): Promise<{ rules: string; maxLength: number } | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      try {
        const response = await fetch(`${baseUrl}/api/agent/rules`, { headers: authHeader(session.token) });
        if (!response.ok) return 'unavailable';
        return await response.json();
      } catch {
        return 'unavailable';
      }
    },

    /** 에이전트가 배운 것(고친 분류의 최근 예, 자주 쓰는 분류값). 못 읽거나 서버 기능이 꺼져 있으면 `unavailable`이다. */
    async agentState(): Promise<{ learned: string[]; vocabulary: Record<string, string[]> } | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      try {
        const response = await fetch(`${baseUrl}/api/agent/state`, { headers: authHeader(session.token) });
        if (!response.ok) return 'unavailable';
        return await response.json();
      } catch {
        return 'unavailable';
      }
    },

    /** 내 정리 기준을 바꾼다(비우면 없앤다). 저장했으면 true */
    async saveAgentRules(rules: string): Promise<boolean> {
      const session = await auth.current();
      if (!session) return false;
      try {
        const response = await fetch(`${baseUrl}/api/agent/rules`, {
          method: 'PUT',
          headers: { ...authHeader(session.token), 'Content-Type': 'application/json' },
          body: JSON.stringify({ rules }),
        });
        return response.ok;
      } catch {
        return false;
      }
    },

    /** 대상 탭 목록. 연결이 없거나 서버를 못 읽으면 `unavailable`이다. */
    async targets(query: { sort?: 'recent' | 'name' | 'count'; kind?: string; q?: string }): Promise<TargetList | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/targets', { params: { query }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      const card = (c: components['schemas']['TargetCard']): TargetCard => ({
        ...c,
        image: c.thumbnailMaterialId ? serverImage(c.thumbnailMaterialId, 'thumbnail', session.token) : undefined,
      });
      return { ...data, targets: data.targets.map(card), empty: data.empty.map(card) };
    },

    /** 대상 상세. 없거나 못 읽으면 `unavailable`이다. */
    async target(id: string): Promise<TargetDetail | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/targets/{id}', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return {
        ...data,
        materials: data.materials.map((m) => ({
          ...m,
          thumbnail: m.hasThumbnail ? serverImage(m.id, 'thumbnail', session.token) : undefined,
        })),
      };
    },

    /** 대상 직접 메모(비우면 지운다). 실패하면 오류를 던진다. */
    async saveTargetMemo(id: string, memo: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.PUT('/api/targets/{id}/memo', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: { memo },
      });
      if (!response.ok) throw new Error(`memo failed: ${response.status}`);
      notify();
    },

    /** 대상 삭제. 연결은 풀리고 자료는 남는다. 실패하면 오류를 던진다. */
    async deleteTarget(id: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.DELETE('/api/targets/{id}', {
        params: { path: { id } },
        headers: authHeader(session.token),
      });
      if (!response.ok) throw new Error(`delete target failed: ${response.status}`);
      notify();
    },

    /** 대상의 지도 정보(지금 위치·위치 정보 충돌). 없거나 못 읽으면 `unavailable`이다. */
    async targetMap(id: string): Promise<TargetMap | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/targets/{id}/map', { params: { path: { id } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ?? 'unavailable';
    },

    /** 지도 정보 직접 추가·수정. 입력이 잘못됐으면 `invalid`, 그 밖의 실패는 오류를 던진다. */
    async saveTargetMap(id: string, input: MapInput): Promise<TargetMap | 'invalid'> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { data, response } = await api.PUT('/api/targets/{id}/map', {
        params: { path: { id } },
        headers: authHeader(session.token),
        body: input,
      });
      if (response.status === 400) return 'invalid';
      if (!data) throw new Error(`map save failed: ${response.status}`);
      notify();
      return data;
    },

    /** 위치 정보 충돌 정하기(지금 위치 유지 / 새 위치로 바꾸기). 실패하면 오류를 던진다(지금 위치는 그대로다). */
    async decideMapConflict(id: string, mapId: string, decision: 'keep' | 'apply'): Promise<TargetMap> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { data, response } = await api.POST('/api/targets/{id}/map/conflicts/{mapId}', {
        params: { path: { id, mapId } },
        headers: authHeader(session.token),
        body: { decision },
      });
      if (!data) throw new Error(`map decision failed: ${response.status}`);
      notify();
      return data;
    },

    /** 지도 열기·검색·복사 기록. 위치 확인 완료가 아니다. 남기지 못해도 사용자 동작은 막지 않는다. */
    async mapEvent(event: MapEvent) {
      const session = await auth.current();
      if (!session) return;
      await api.POST('/api/map/events', { headers: authHeader(session.token), body: event }).catch(() => undefined);
    },

    /** 항목 연결 비교. target을 주면 그 대상도 견준다(picked). 못 읽으면 `unavailable`이다. */
    async itemLink(itemId: string, target?: string): Promise<LinkComparison | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/items/{id}/link', {
          params: { path: { id: itemId }, query: target ? { target } : {} },
          headers: authHeader(session.token),
        })
        .catch(() => ({ data: undefined }));
      return data ?? 'unavailable';
    },

    /**
     * 연결 결정. 고른 대상과 구분 단위가 달라 한 번 더 확인해야 하면 `conflict`(아무것도 바뀌지 않음)이다.
     * 실패하면 오류를 던진다(기존 연결은 그대로다).
     */
    async decideLink(itemId: string, decision: LinkDecision): Promise<'applied' | 'conflict'> {
      const work: LinkWork = { state: 'applying', decision };
      linkWork.set(itemId, work);
      notify();
      // 같은 항목에 더 늦게 보낸 결정이 있으면 그 상태를 덮지 않는다.
      const settle = (next?: LinkWork) => {
        if (linkWork.get(itemId) !== work) return;
        if (next) linkWork.set(itemId, next);
        else linkWork.delete(itemId);
      };
      try {
        const session = await auth.current();
        if (!session) throw new Error('signed out');
        const { response, error } = await api.POST('/api/items/{id}/link', {
          params: { path: { id: itemId } },
          headers: authHeader(session.token),
          body: decision,
        });
        if (response.status === 409 && error?.error === 'link_conflict') {
          settle();
          return 'conflict';
        }
        if (!response.ok) throw new Error(`link decision failed: ${response.status}`);
        settle();
        return 'applied';
      } catch (e) {
        settle({ state: 'failed', decision });
        throw e;
      } finally {
        notify();
      }
    },

    /** 그 항목의 반영 중·반영 실패인 연결 결정(없으면 undefined) */
    linkState(itemId: string): LinkWork | undefined {
      return linkWork.get(itemId);
    },

    /** 반영하지 못한 결정을 다시 보낸다. */
    retryLink(itemId: string) {
      const work = linkWork.get(itemId);
      if (!work) return Promise.resolve('applied' as const);
      return this.decideLink(itemId, work.decision);
    },

    /** 반영하지 못한 선택을 버린다(기존 연결은 그대로다). */
    cancelLink(itemId: string) {
      if (linkWork.delete(itemId)) notify();
    },

    /** ‘공유 관리’ 상태. 활성 공유가 없으면 page가 null, 못 읽으면 `unavailable`이다. */
    async shareStatus(targetId: string): Promise<ShareStatus | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/targets/{id}/share', { params: { path: { id: targetId } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return { page: data.page ? { ...data.page, content: shareContent(data.page.content, session.token) } : null };
    },

    /** 공유할 자료 고르기. 못 읽으면 `unavailable`이다. */
    async shareOptions(targetId: string): Promise<ShareOptions | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/targets/{id}/share/options', { params: { path: { id: targetId } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      if (!data) return 'unavailable';
      return {
        ...data,
        materials: data.materials.map((o) => ({
          ...o,
          material: {
            ...o.material,
            thumbnail: o.material.hasThumbnail ? serverImage(o.material.id, 'thumbnail', session.token) : undefined,
          },
        })),
      };
    },

    /** 받는 사람 화면 미리보기. 실패하면 오류를 던진다. */
    async previewShare(targetId: string, selection: ShareSelection): Promise<SharePreview> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { data } = await api.POST('/api/targets/{id}/share/preview', {
        params: { path: { id: targetId } },
        headers: authHeader(session.token),
        body: selection,
      });
      if (!data) throw new Error('preview failed');
      return { ...data, content: shareContent(data.content, session.token) };
    },

    /**
     * 미리본 지문으로 링크를 만든다. 미리보기 뒤 내용이 바뀌었으면 아무것도 만들지 않고 `stale`이다(다시 미리본다).
     * 그 밖의 실패는 오류를 던진다.
     */
    async createShare(targetId: string, selection: ShareSelection, fingerprint: string): Promise<SharePage | 'stale'> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { data, error } = await api.POST('/api/targets/{id}/share', {
        params: { path: { id: targetId } },
        headers: authHeader(session.token),
        body: { ...selection, fingerprint },
      });
      if (error?.error === 'share_preview_stale') return 'stale';
      if (!data) throw new Error('share failed');
      notify();
      return { ...data, content: shareContent(data.content, session.token) };
    },

    /**
     * 갱신 미리보기의 지문으로 같은 링크에 새 버전을 올린다. 미리보기 뒤 내용이 바뀌었으면 아무것도 바꾸지 않고 `stale`이다.
     * 그 밖의 실패는 오류를 던진다(받는 사람에게는 이전 버전이 그대로 보인다).
     */
    async refreshShare(targetId: string, selection: ShareSelection, fingerprint: string): Promise<SharePage | 'stale'> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { data, error } = await api.PUT('/api/targets/{id}/share', {
        params: { path: { id: targetId } },
        headers: authHeader(session.token),
        body: { ...selection, fingerprint },
      });
      if (error?.error === 'share_preview_stale') return 'stale';
      if (!data) throw new Error('refresh failed');
      notify();
      return { ...data, content: shareContent(data.content, session.token) };
    },

    /** 공유 종료. 활성 공유가 이미 없으면(404) 끝난 것으로 본다. 그 밖의 실패는 오류를 던진다(링크는 아직 열려 있다). */
    async endShare(targetId: string) {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const { response } = await api.DELETE('/api/targets/{id}/share', {
        params: { path: { id: targetId } },
        headers: authHeader(session.token),
      });
      if (!response.ok && response.status !== 404) throw new Error(`end share failed: ${response.status}`);
      notify();
    },

    /** 홈 ‘확인할 내용’. 연결이 없거나 서버를 못 읽으면 `unavailable`이다. */
    async review(): Promise<ReviewList | 'unavailable'> {
      const session = await auth.current();
      if (!session) return 'unavailable';
      const { data } = await api
        .GET('/api/review', { headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data ?? 'unavailable';
    },

    /** ‘+ 추가’ 후보: 보관함에 이미 있는 값. 못 받으면 비운다. */
    async existingValues(field: 'keyword' | 'classification' | 'attribute', key: string, q: string): Promise<string[]> {
      const session = await auth.current();
      if (!session) return [];
      const { data } = await api
        .GET('/api/values', { params: { query: { field, key, q } }, headers: authHeader(session.token) })
        .catch(() => ({ data: undefined }));
      return data?.values ?? [];
    },

    /**
     * 사진첩에 저장할 원본 파일 주소. 형식에 맞는 확장자를 붙인 사본을 만든다(다음 앱 시작 때 지운다).
     * 기기에만 있으면 기기 원본을, 아니면 서버 원본을 내려받는다.
     */
    async exportOriginal(id: string): Promise<string> {
      const session = await auth.current();
      if (!session) throw new Error('signed out');
      const [local] = await sql.getAllAsync<Row>(
        `select * from materials
         where id = ? and account_id = ? and kind = 'image' and transfer_state <> 'server_saved' and original_lost = 0`,
        [id, session.accountId],
      );
      if (local) {
        const path = `${EXPORTS}/${id}.${EXTENSIONS[local.content_type ?? ''] ?? 'jpg'}`;
        await files.remove(path);
        await files.copy(local.original_path, path);
        return files.uri(path);
      }
      const { data } = await api.GET('/api/materials/{id}', {
        params: { path: { id } },
        headers: authHeader(session.token),
      });
      if (!data || data.kind !== 'image') throw new Error('no original');
      const path = `${EXPORTS}/${id}.${EXTENSIONS[data.contentType ?? ''] ?? 'jpg'}`;
      const remote = serverImage(id, 'original', session.token);
      await files.download(remote.uri, remote.headers ?? {}, path);
      return files.uri(path);
    },

    /** 이 기기에 남은 보내지 못한 자료 수(계정별). 로그인 화면·설정의 다른 계정 띠에 쓴다. 내용은 주지 않는다. */
    async pendingCounts(): Promise<Record<string, number>> {
      const rows = await sql.getAllAsync<{ account_id: string; n: number }>(
        `select account_id, count(*) as n from materials where transfer_state <> 'server_saved' group by account_id`,
        [],
      );
      return Object.fromEntries(rows.map((row) => [row.account_id, row.n]));
    },

    /** 로그아웃·다른 계정 로그인: 그 계정의 최근 본 사본과 마지막 서버 목록을 지운다. 보내지 못한 자료는 남긴다. */
    async clearRecent(accountId: string) {
      recentClears++; // 이미 보낸 요청의 응답이 지운 사본을 되살리지 않게 먼저 표시한다.
      if (lastServerList.accountId === accountId) lastServerList = { accountId: null, materials: [] };
      const views = await sql.getAllAsync<{ snapshot: string }>(
        `select snapshot from recent_views where account_id = ?`,
        [accountId],
      );
      await sql.runAsync(`delete from recent_views where account_id = ?`, [accountId]);
      for (const view of views) {
        const old: Snapshot = JSON.parse(view.snapshot);
        if (old.thumbnail) await files.remove(old.thumbnail);
      }
      const saved = await setting(SERVER_LIST);
      if (saved && (JSON.parse(saved) as { accountId: string }).accountId === accountId) {
        await sql.runAsync(`delete from settings where key = ?`, [SERVER_LIST]);
      }
      notify();
    },

    /**
     * 계정 삭제: 이 기기에 남은 그 계정의 모든 것(보내지 못한 자료와 원본 파일, 최근 본 사본)을 지운다.
     * 다른 계정의 자료와 휴대폰 사진첩의 사본은 건드리지 않는다. 여러 번 불러도 된다.
     */
    async forgetAccount(accountId: string) {
      await store.clearRecent(accountId);
      const rows = await sql.getAllAsync<{ id: string; original_path: string }>(
        `select id, original_path from materials where account_id = ?`,
        [accountId],
      );
      await sql.runAsync(`delete from materials where account_id = ?`, [accountId]);
      for (const row of rows) await files.remove(row.original_path);
      notify();
    },

    /** 화면에 다시 읽으라고 알린다(인증 상태가 바뀌었을 때 등). */
    changed: notify,

    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },

    /** 자료를 지운 뒤 불린다. 인자는 지운 자료 수다(‘자료 N개를 삭제했어요’). */
    onDeleted(listener: (count: number) => void) {
      deletedListeners.add(listener);
      return () => void deletedListeners.delete(listener);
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
