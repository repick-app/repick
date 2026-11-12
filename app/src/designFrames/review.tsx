import { Fragment } from 'react';
import Camera from '../app/camera';
import Link from '../app/link/[item]';
import Material from '../app/material/[id]';
import Review from '../app/review';
import type { Detail, LinkCompared, Organization } from '../core/store';
import type { Fixture } from '../fixture';
import type { Frame } from './index';

// G6 확인할 내용·연결·단서 보완·위치(#118). 시안의 문구·데이터를 그대로 넣는다.
const now = new Date().toISOString();
type Item = Organization['items'][number];
type Value = NonNullable<Item['name']>;
type Server = Exclude<Detail, { source: 'unavailable' }>;

const v = (value: string, extra: Partial<Value> = {}): Value => ({
  key: '',
  value,
  basis: 'original',
  locationBased: false,
  evidence: [],
  ...extra,
});
const item = (id: string, name: string, extra: Partial<Item> = {}): Item => ({
  id,
  mentionNo: 1,
  name: v(name),
  status: 'identified',
  supplementNeeded: 'none',
  reason: '',
  attributes: [],
  classifications: [],
  clues: [],
  proposals: [],
  ...extra,
});
const org = (items: Item[]): Organization => ({ keywords: [], classifications: [], items, proposals: [] });
const detail = (title: string, organization: Organization, extra: Partial<Server> = {}): Detail => ({
  source: 'server',
  snapshot: { kind: 'image', title, organization },
  processing: 'done',
  problem: null,
  locationEnabled: false,
  hasLocation: false,
  supplements: [],
  ...extra,
});

// 와인 라벨(흐릿함): 보완할 항목 ‘와인 · 레드’
const wine = (extra: Partial<Item> = {}) =>
  item('w1', '와인 · 레드', {
    status: 'undeterminable',
    supplementNeeded: 'hard_to_read',
    classifications: [v('와인', { key: 'kind' })],
    attributes: [v('“Château …” 일부만 읽힘', { key: '라벨 글자' })],
    ...extra,
  });
const supplement = { materialId: 's1', itemId: 'w1', itemName: '와인 · 레드', title: '와인 라벨 정면' };
const enriching = (processing: NonNullable<Server['processing']>, items: Item[]) =>
  detail('와인 라벨 (흐릿함)', org(items), { processing, enrichItemId: 'w1', supplements: [supplement] });

const compared = (targetId: string, name: string, materialCount: number, matches: string[], differences: string[]): LinkCompared => ({
  targetId,
  name,
  materialCount,
  matches,
  differences,
  conflict: false,
});

const shelf = (locationEnabled: boolean, extra: Partial<Item> = {}) =>
  detail('와인숍 진열대', org([item('w2', '와인 · 샤토 벨몽 2015', extra)]), { hasLocation: true, locationEnabled });

const material = (fixture: Fixture): Frame => ({ fixture, render: () => <Material /> });

const frames: Record<string, Frame> = {
  '131:1412': {
    fixture: {
      review: {
        badge: 2,
        suggestionProblems: 0,
        materials: [
          {
            material: { id: 'm1', kind: 'link', savedAt: now, title: '책방 무사 소개 글', hasThumbnail: false, processing: 'done' },
            tasks: [{ category: 'confirm', kind: 'link_needs_confirmation', itemId: 'i1', itemName: '책방 무사', count: 1, deferred: false }],
            shareHidden: true,
          },
          {
            material: { id: 'm2', kind: 'image', savedAt: now, title: '오름길 카페', hasThumbnail: false, processing: 'done' },
            tasks: [{ category: 'confirm', kind: 'map_conflict', itemId: 'i2', count: 1, deferred: false, targetId: 't2' }],
            shareHidden: false,
          },
          {
            material: { id: 'm3', kind: 'image', savedAt: now, title: '카페 메뉴판', hasThumbnail: false, processing: 'problem' },
            tasks: [{ category: 'problem', kind: 'processing_failed', count: 1, deferred: false }],
            shareHidden: false,
          },
        ],
      },
    },
    render: () => <Review />,
  },
  '34:166': {
    fixture: {
      link: {
        comparison: {
          itemId: 'b1',
          materialId: 'm1',
          name: '가방',
          clues: ['갈색 가죽', '반달 모양', '금속 버클', '로고 일부만 보임'],
          otherItems: ['신발'],
          current: null,
          needsConfirmation: false,
          candidates: [
            compared('t1', '가방 · 르메르 크루아상 백', 2, ['반달 모양', '금속 버클'], ['로고 글자를 확인할 수 없음']),
            compared('t2', '가방 · 폴렌느 뉴메로 디즈', 1, ['갈색 가죽'], ['모양·버클 위치가 다름']),
          ],
          picked: null,
          deferred: false,
        },
        selected: 't1',
      },
    },
    render: () => <Link />,
  },
  '34:212': material({
    detail: detail(
      '원본 사진 · 앱에서 촬영',
      org([
        item('n1', '신발 · 뉴발란스 530', { link: { state: 'linked', targetId: 't3', targetName: '뉴발란스 530', materialCount: 1, candidateCount: 0, needsConfirmation: false } }),
        item('b1', '가방 · 브랜드 미확인', { link: { state: 'candidates', candidateCount: 2, needsConfirmation: false } }),
      ]),
    ),
    linkWork: { b1: { state: 'failed', decision: { decision: 'link', targetId: 't1' } } },
  }),
  '108:938': material({ detail: detail('와인 라벨 (흐릿함)', org([wine()])), enrichItem: 'w1' }),
  '108:993': {
    fixture: {
      camera: { photo: { uri: '', mimeType: 'image/jpeg', fileSize: 0 }, supplementFor: 'w1', label: '와인 · 레드' },
    },
    render: () => <Camera />,
  },
  '108:1013': material({ detail: enriching('processing', [wine()]) }),
  '108:1047': material({
    detail: enriching('done', [
      item('w1', '보르도 레드', {
        name: v('보르도 레드', { basis: 'user' }),
        classifications: [v('와인', { key: 'kind' })],
        proposals: [{ id: 'p1', field: 'target_name', key: '', value: '샤토 벨몽 2015', basis: 'original', state: 'proposed', evidence: [] }],
      }),
    ]),
  }),
  '109:945': material({ detail: enriching('problem', [wine()]) }),
  '109:984': material({
    detail: enriching('done', [wine({ attributes: [v('“Château B…mont” 더 읽힘', { key: '라벨 글자' })] })]),
  }),
  '109:1024': material({
    detail: detail('와인 라벨 정면', org([item('w3', '와인 · 샤토 벨몽 2015')]), {
      supplementFor: { materialId: 'o1', itemId: 'w1', itemName: '와인 · 레드', title: '와인 라벨 (흐릿함)' },
    }),
  }),
  '109:1053': material({ detail: shelf(true), locationAsk: true }),
  '109:1100': material({
    detail: shelf(false, { attributes: [v('성수동 ○○와인숍', { key: '산 곳 후보', basis: 'inferred', locationBased: true })] }),
  }),
  '109:1139': material({
    detail: shelf(false, {
      attributes: [v('성수동 ○○와인숍', { key: '산 곳 후보', basis: 'inferred', locationBased: true })],
      proposals: [{ id: 'p2', field: 'attribute', key: '산 곳 후보', value: '', basis: 'inferred', state: 'proposed', evidence: [] }],
    }),
  }),
};

// 프레임을 바꿔 열어도 이전 프레임의 상태(열린 시트 등)를 이어 갖지 않게 프레임마다 새로 그린다.
export const review: Record<string, Frame> = Object.fromEntries(
  Object.entries(frames).map(([id, f]) => [id, { ...f, render: () => <Fragment key={id}>{f.render()}</Fragment> }]),
);
