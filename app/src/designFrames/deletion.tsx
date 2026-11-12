import Library from '../app/(tabs)/library';
import MaterialDetail from '../app/material/[id]';
import Pending from '../app/pending';
import Target from '../app/target/[id]';
import type { DeletePreview, DeletionImpact, Detail, LocalMaterial, ServerMaterial, SharePage } from '../core/store';
import type { Fixture } from '../fixture';
import { inTabs } from './home';
import { library } from './library';
import type { Frame } from './index';

// G11 저장·전송 상태·삭제. 시안의 문구·데이터로 실제 화면과 삭제 시트를 그린다.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const DAY = 24 * 60;
const on: Fixture = { online: true, auth: 'signed_in' };

const local = (id: string, preview: string, savedAt: string, over: Partial<LocalMaterial>): LocalMaterial => ({
  id,
  kind: 'image',
  savedAt,
  transferState: 'device_saved',
  waitReason: null,
  originalLost: false,
  preview,
  ...over,
});
const waiting = [
  local('p1', '와인 라벨 사진', ago(3), { waitReason: 'waiting_network' }),
  local('p2', '전시 포스터 캡처', ago(DAY), { waitReason: 'waiting_wifi' }),
  local('p3', '카페 메뉴판', ago(DAY), { transferState: 'sending' }),
];
const pending = () => <Pending />;

// 자료 상세(G5) 위 삭제 시트
const photo = (title: string): Detail => ({
  source: 'server',
  processing: 'done',
  problem: null,
  hasLocation: false,
  snapshot: { kind: 'image', title },
});
const impact = (kind: DeletionImpact['kind'], name?: string, fields: string[] = []): DeletionImpact => ({ kind, name, fields });
const preview = (impacts: DeletionImpact[], unsent = 0, count = 1): DeletePreview => ({ count, unsent, impacts });
const deleting = (title: string, deletion: Fixture['deletion']): Fixture => ({ ...on, detail: photo(title), deletion });
const detail = () => <MaterialDetail />;

const server = (id: string, title: string, savedAt: string): ServerMaterial => ({
  id,
  kind: 'image',
  title,
  savedAt,
  hasThumbnail: false,
  processing: 'done',
});
const field = (key: string, value?: string) => ({ key, conflict: false, values: value ? [{ value, sources: [] }] : [] });
const sharePage: SharePage = {
  url: 'https://repick.app/s/demo',
  createdAt: ago(7 * DAY),
  updatedAt: ago(7 * DAY),
  content: { kinds: ['장소'], includeAi: false, includeMemo: false, entries: [], includeMap: false },
  held: [],
  changes: [],
  mapHidden: false,
};

export const deletion: Record<string, Frame> = {
  // B3 · 보내지 못한 자료
  '120:1104': { fixture: { ...on, online: false, pending: waiting }, render: pending },
  // B4 · 보내지 못한 자료 지우기
  '120:1155': { fixture: { ...on, online: false, pending: waiting, pendingDelete: 'p2' }, render: pending },
  // B5 · 서버 저장 공간 부족
  '120:1211': {
    fixture: {
      ...on,
      pending: [
        local('p1', '와인 라벨 사진', ago(3), { waitReason: 'waiting_server_space' }),
        local('p3', '카페 메뉴판', ago(DAY), { waitReason: 'waiting_server_space' }),
      ],
    },
    render: pending,
  },
  // C1 · 자료 삭제 — 영향 없는 자료
  '124:1111': { fixture: deleting('카페 메뉴판', { ids: ['m1'], preview: preview([]) }), render: detail },
  // C2 · 자료 삭제 — 대표 정보·묶음·공유·보완 단서 영향
  '124:1138': {
    fixture: deleting('와인숍 진열대', {
      ids: ['m1'],
      preview: preview([
        impact('target_info', '샤토 벨몽 2015', ['산 곳 후보']),
        impact('bundle', '선물 후보'),
        impact('share', '샤토 벨몽 2015'),
        impact('supplement_clue', '와인 라벨 (흐릿함)'),
      ]),
    }),
    render: detail,
  },
  // C3 · 마지막 자료 삭제
  '124:1178': {
    fixture: deleting('책방 무사 소개 글', {
      ids: ['m1'],
      preview: preview([impact('last_material', '책방 무사'), impact('share_end', '책방 무사')]),
    }),
    render: detail,
  },
  // C4 · 대상 삭제
  '124:1212': {
    fixture: {
      ...on,
      target: {
        id: 't1',
        name: '책방 무사',
        targetType: 'place',
        names: field('이름', '책방 무사'),
        kinds: field('종류', '장소'),
        attributes: [],
        memo: '주말 오후에 조용함',
        materials: [
          server('m1', '책방 무사 소개 글', ago(8 * DAY)),
          server('m2', '책방 무사 입구 사진', ago(9 * DAY)),
          server('m3', '책방 무사 위치 캡처', ago(10 * DAY)),
        ],
      },
      share: sharePage,
      targetMap: null,
      targetDelete: true,
    },
    render: () => <Target />,
  },
  // C5b · 여러 자료 삭제 확인 (C5 선택 모드 위)
  '124:1307': {
    fixture: {
      ...library['124:1248'].fixture,
      deletion: { ids: ['m1', 'm2', 'm3'], preview: preview([impact('share', '책방 무사')], 1, 2) },
    },
    render: library['124:1248'].render,
  },
  // C6 · 삭제할 수 없음 — 연결 없음
  '124:1350': { fixture: { ...deleting('카페 메뉴판', { ids: ['m1'], failed: 'error' }), online: false }, render: detail },
  // C7 · 삭제 완료 알림
  '124:1377': {
    fixture: {
      ...on,
      notice: '자료 3개를 삭제했어요',
      materials: [
        { id: 'm4', kind: 'image', savedAt: ago(3 * DAY), preview: '와인 라벨 사진' },
        { id: 'm5', kind: 'link', savedAt: ago(8 * DAY), preview: '성수 카페 정리 글' },
        { id: 'm6', kind: 'image', savedAt: ago(14 * DAY), preview: '신발 상세 캡처' },
      ],
    },
    render: () => inTabs('library', <Library />),
  },
};
