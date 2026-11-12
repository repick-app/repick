import Library from '../app/(tabs)/library';
import Search from '../app/search';
import type { ConditionCandidates, ServerMaterial } from '../core/store';
import type { Filters } from '../narrow';
import { View } from 'react-native';
import { TabBar } from '../tabBar';
import { inTabs } from './home';
import type { Frame } from './index';

const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();
const DAY = 24 * 60;
const libraryTab = () => inTabs('library', <Library />);
// 선택 모드에서는 앱이 ‘＋ 저장’을 숨긴다(useHideSave).
const selecting = () => (
  <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>
      <Library />
    </View>
    <TabBar active="library" onPress={() => {}} />
  </View>
);

// 제주(지역)·서점(종류)을 고른 좁혀 찾기(안1)
const jejuBookstore: Filters = {
  kinds: [],
  period: 'all',
  conditions: [
    { type: 'class', id: 'c-jeju', label: '제주' },
    { type: 'class', id: 'c-bookstore', label: '서점' },
  ],
};
const candidates: ConditionCandidates = {
  classes: [
    { id: 'c-bookstore', axis: 'kind', name: '서점', materials: 4 },
    { id: 'c-cafe', axis: 'kind', name: '카페', materials: 7 },
    { id: 'c-wine', axis: 'kind', name: '와인', materials: 3 },
    { id: 'c-gift', axis: 'topic', name: '선물', materials: 3 },
    { id: 'c-rain', axis: 'topic', name: '비 오는 날', materials: 2 },
    { id: 'c-jeju', axis: 'region', name: '제주', materials: 6 },
    { id: 'c-seoul', axis: 'region', name: '서울', materials: 9 },
  ],
  attributes: [{ name: '색상', value: '검정', materials: 2 }],
};
const material = (id: string, kind: ServerMaterial['kind'], title: string, savedAt: string): ServerMaterial => ({
  id,
  kind,
  title,
  savedAt,
  hasThumbnail: false,
  processing: 'done',
});
const searchScreen = () => <Search />;

export const library: Record<string, Frame> = {
  // D1 · 보관함 홈
  '130:1218': {
    fixture: {
      online: true,
      auth: 'signed_in',
      quickTerms: ['제주', '카페', '와인', '서점', '신발', '선물', '비 오는 날'],
      materials: [
        { id: 'm1', kind: 'image', savedAt: ago(3), preview: '와인 라벨 사진', badge: '저장됨 · 정리 중' },
        { id: 'm2', kind: 'image', savedAt: ago(DAY), preview: '전시 포스터 캡처' },
        { id: 'm3', kind: 'link', savedAt: ago(8 * DAY), preview: '책방 무사 소개 글' },
      ],
    },
    render: libraryTab,
  },
  // D2 · 검색 결과 없음 — 검색어 + 좁혀 찾기 조건, 다른 항목에만 맞는 자료 1개
  '130:1297': {
    fixture: {
      online: true,
      quickTerms: ['우산', '비 오는 날', '선물'],
      search: {
        q: '노란 우산',
        filters: { kinds: [], period: 'all', conditions: [{ type: 'class', id: 'c-jeju', label: '제주' }] },
        result: { hits: [], excluded: [material('x1', 'image', '제주 우산 가게', ago(DAY))] },
      },
    },
    render: searchScreen,
  },
  // 안1-1 · 좁혀 찾기 조건 (옵션 A: 다시 찾기 화면 안 패널)
  '43:207': {
    fixture: {
      online: true,
      search: { filters: jejuBookstore, panelOpen: true, candidates, result: { hits: [], excluded: [] } },
    },
    render: searchScreen,
  },
  // 안1-3 · 조건 적용 결과
  '43:309': {
    fixture: {
      online: true,
      search: {
        filters: jejuBookstore,
        result: {
          hits: [
            {
              ...material('r1', 'image', '책방 무사 캡처', ago(40 * DAY)),
              conditionMatch: { item: '책방 무사', values: ['제주', '서점'] },
            },
            {
              ...material('r2', 'link', '제주 독립서점 3곳 링크', ago(41 * DAY)),
              conditionMatch: { item: '소리소문', values: ['제주', '서점'] },
            },
            {
              ...material('r3', 'text', '여행 메모: 구좌 일정', ago(42 * DAY)),
              conditionMatch: { item: '이듬해 여름', values: ['제주', '서점'] },
            },
          ],
          excluded: [material('x1', 'image', '제주 카페와 서울 서점', ago(DAY))],
        },
      },
    },
    render: searchScreen,
  },
  // C5 · 보관함 선택 모드 — 여러 자료 삭제 (헤더·간격만 C5, 체크·하단은 M5 기준 G8)
  '124:1248': {
    fixture: {
      online: true,
      auth: 'signed_in',
      selected: ['m1', 'm2', 'm3'],
      materials: [
        { id: 'm1', kind: 'image', savedAt: ago(DAY), preview: '카페 메뉴판' },
        { id: 'm2', kind: 'image', savedAt: ago(DAY + 1), preview: '전시 포스터 캡처', badge: 'Wi-Fi 연결을 기다려요' },
        { id: 'm3', kind: 'link', savedAt: ago(8 * DAY), preview: '책방 무사 소개 글' },
        { id: 'm4', kind: 'image', savedAt: ago(3 * DAY), preview: '와인 라벨 사진' },
      ],
    },
    render: selecting,
  },
};
