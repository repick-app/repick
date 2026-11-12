import { View } from 'react-native';
import Collections from '../app/(tabs)/collections';
import Library from '../app/(tabs)/library';
import Bundle from '../app/bundle/[id]';
import BundleCandidates from '../app/bundle-candidates/[id]';
import Suggestion from '../app/suggestion/[id]';
import Suggestions from '../app/suggestions';
import type { BundleCard, BundleDetail, ServerMaterial, SuggestionDetail, SuggestionList } from '../core/store';
import type { Card } from '../materials';
import { TabBar } from '../tabBar';
import type { Frame } from './index';
import { inTabs } from './home';

const DAY = 86400000;
const ago = (days: number) => new Date(Date.now() - days * DAY).toISOString();
const on = (month: number, day: number) => new Date(2026, month - 1, day, 12).toISOString();

// 시안의 자료(M2·M5·M7·M8 공통)
const material = (id: string, kind: ServerMaterial['kind'], title: string, savedAt: string): ServerMaterial => ({
  id,
  kind,
  title,
  savedAt,
  hasThumbnail: false,
  processing: 'done',
});
const bookshop = material('m1', 'image', '책방 무사 캡처', on(9, 12));
const shops = material('m2', 'link', '제주 독립서점 3곳 링크', on(10, 3));
const memo = material('m3', 'text', '여행 메모: 구좌 일정', on(8, 30));
const cafe = material('m4', 'image', '카페 공백 사진', on(10, 1));
const tangerine = material('m5', 'link', '귤 선물 상자 링크', on(10, 20));
const card = (m: ServerMaterial): Card => ({ id: m.id, kind: m.kind, savedAt: m.savedAt, preview: m.title ?? '' });

const bundleCard = (id: string, name: string, materialCount: number, addedDaysAgo: number | null): BundleCard => ({
  id,
  name,
  materialCount,
  openCount: 1,
  lastAddedAt: addedDaysAgo === null ? null : ago(addedDaysAgo),
  thumbnailMaterialIds: [],
  images: [],
});

const region = (id: string, name: string) => ({ id, axis: 'region' as const, name });
const topic = (id: string, name: string) => ({ id, axis: 'topic' as const, name });

const jeju: BundleDetail = { id: 'b1', name: '제주 여행', origin: 'manual', materials: [bookshop, shops, memo, cafe] };
const candidates = [
  { material: material('c1', 'image', '핸드크림 세트 캡처', ago(0)), clues: [topic('t1', '선물')], applyFailed: false },
  { material: material('c2', 'link', '향초 브랜드 링크', ago(1)), clues: [topic('t1', '선물')], applyFailed: false },
];
const choices = {
  count: 4,
  unsent: 0,
  bundles: [
    { id: 'b1', name: '제주 여행', materialCount: 12, alreadyIn: 2 },
    { id: 'b2', name: '선물 후보', materialCount: 5, alreadyIn: 0 },
    { id: 'b3', name: '작업하기 좋은 카페', materialCount: 7, alreadyIn: 0 },
  ],
};
const question = (d: Partial<SuggestionDetail>): SuggestionDetail => ({
  id: 'q1',
  status: 'shown',
  clues: [region('r1', '제주'), topic('t2', '서점')],
  purpose: '제주 여행',
  suggestedName: '제주 여행',
  applyFailed: false,
  materials: [bookshop, shops, memo, cafe],
  ...d,
});
const listQuestion = (d: Partial<SuggestionList['questions'][number]>): SuggestionList['questions'][number] => ({
  id: 'q1',
  status: 'shown',
  clues: [],
  purpose: '',
  materialCount: 0,
  applyFailed: false,
  createdAt: ago(1),
  ...d,
});

/** 묶음 상세는 탭 밖 화면이라 탭 바 없이 그린다(시안 M2·M4의 탭 바는 남은 차이). */
const bundleFrame = (fixture: Frame['fixture']): Frame => ({
  fixture: { online: true, auth: 'signed_in', params: { id: 'b1' }, bundleCandidates: candidates, ...fixture },
  render: () => <Bundle />,
});

/** 보관함 선택 모드: 앱에서는 탭 바가 보이고 ‘＋ 저장’만 숨는다. */
const selecting = (fixture: Frame['fixture']): Frame => ({
  fixture: { online: true, auth: 'signed_in', params: {}, materials: [bookshop, shops, tangerine, memo, cafe].map(card), ...fixture },
  render: () => (
    <View style={{ flex: 1 }}>
      <View style={{ flex: 1 }}>
        <Library />
      </View>
      <TabBar active="library" onPress={() => {}} />
    </View>
  ),
});

export const g8: Record<string, Frame> = {
  // M1 · 묶음 목록
  '52:526': {
    fixture: {
      online: true,
      auth: 'signed_in',
      bundles: [
        bundleCard('b1', '제주 여행', 12, 1),
        bundleCard('b2', '선물 후보', 5, 3),
        bundleCard('b3', '작업하기 좋은 카페', 7, 10),
        bundleCard('b4', '언젠가 살 신발', 3, 40),
        bundleCard('b5', '비어 있는 묶음', 0, null),
      ],
      suggestions: {
        questions: [
          listQuestion({ clues: [region('r1', '제주'), topic('t2', '서점')], purpose: '제주 여행', materialCount: 4 }),
        ],
        additions: [{ bundleId: 'b2', bundleName: '선물 후보', count: 2, applyFailed: false }],
        dismissed: 0,
      },
    },
    render: () => inTabs('collections', <Collections />),
  },
  // M2 · 묶음 상세
  '52:596': bundleFrame({ bundle: jeju }),
  // M3 · 묶음 관리 메뉴(삭제 안내까지 연 상태)
  '52:663': bundleFrame({ bundle: jeju, bundleView: { menu: 'delete' } }),
  // M4 · 이름 변경·삭제 실패
  '52:683': bundleFrame({
    bundle: { ...jeju, materials: [bookshop, shops] },
    bundleView: { renaming: { name: '제주 여행 (11월)', failed: true }, failure: '묶음을 삭제하지 못했어요' },
  }),
  // M5 · 보관함 선택 모드: ‘제주’ 결과 6개 중 3개, 결과 밖 1개(카페 공백 사진)
  '53:622': selecting({
    librarySelect: {
      selected: ['m1', 'm2', 'm3', 'm4'],
      query: '제주',
      hits: [
        bookshop,
        shops,
        tangerine,
        memo,
        material('m6', 'link', '협재 해변 지도 링크', on(10, 5)),
        material('m7', 'text', '제주 맛집 메모', on(9, 20)),
      ].map(card),
    },
  }),
  // M6 · 묶음에 담기
  '53:681': selecting({
    librarySelect: { selected: ['m1', 'm2', 'm3', 'm4'] },
    bundleChoices: { choices, picked: 'b1' },
  }),
  // M7 · 목적 확인
  '53:710': {
    fixture: { online: true, auth: 'signed_in', params: { id: 'q1' }, suggestion: question({}) },
    render: () => <Suggestion />,
  },
  // M8 · 묶음 만들기 검토
  '53:754': {
    fixture: {
      online: true,
      auth: 'signed_in',
      params: { id: 'q1' },
      suggestion: question({ status: 'accepted' }),
      suggestionPicked: ['m1', 'm2', 'm3'],
    },
    render: () => <Suggestion />,
  },
  // M9 · 기존 묶음 추가 후보
  '53:816': {
    fixture: { online: true, auth: 'signed_in', params: { id: 'b2', name: '선물 후보' }, bundleCandidates: candidates },
    render: () => <BundleCandidates />,
  },
  // D3 · 묶음 제안 적용 실패
  '130:1351': {
    fixture: {
      online: true,
      auth: 'signed_in',
      suggestions: {
        questions: [
          listQuestion({ status: 'accepted', clues: [region('r1', '제주')], purpose: '제주 여행', materialCount: 12, applyFailed: true }),
        ],
        additions: [{ bundleId: 'b2', bundleName: '선물 후보', count: 2, applyFailed: false }],
        dismissed: 0,
      },
    },
    render: () => <Suggestions />,
  },
  // D4 · 넘긴 제안과 보류한 제안
  '130:1380': {
    fixture: {
      online: true,
      auth: 'signed_in',
      suggestions: {
        questions: [
          listQuestion({ id: 'q2', clues: [region('r2', '성수'), topic('t3', '카페')], purpose: '성수 카페', materialCount: 5 }),
          listQuestion({ id: 'q3', status: 'deferred', clues: [topic('t4', '비')], purpose: '비 오는 날', materialCount: 3 }),
        ],
        additions: [],
        dismissed: 2,
      },
    },
    render: () => <Suggestions />,
  },
};
