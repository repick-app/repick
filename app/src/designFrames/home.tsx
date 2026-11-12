import type { ReactNode } from 'react';
import { View } from 'react-native';
import Home from '../app/(tabs)/index';
import { NoticeToast } from '../app/_layout';
import { type Fixture, useFixture } from '../fixture';
import { SaveButton, TabBar } from '../tabBar';
import type { Frame } from './index';

const noop = () => {};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();

/** 루트 레이아웃이 그리는 짧은 알림. 확인 화면에서는 Fixture의 notice로 띄운다. */
function FixtureNotice() {
  const text = useFixture()?.notice;
  return text ? <NoticeToast text={text} aboveTabs /> : null;
}

/** 탭 화면은 탭 바와 ‘＋ 저장’을 함께 그린다(앱의 (tabs)/_layout과 같은 배치). 알림은 루트 레이아웃처럼 맨 위에 그린다. */
export const inTabs = (active: string, screen: ReactNode) => (
  <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>{screen}</View>
    <TabBar active={active} onPress={noop} />
    <SaveButton onPress={noop} />
    <FixtureNotice />
  </View>
);

// 홈 · 채택 (안B + 방금 저장 · 로고)
const adopted: Fixture = {
  online: true,
  auth: 'signed_in',
  review: { badge: 2, suggestionProblems: 1, materials: [] },
  quickTerms: ['제주', '카페', '와인', '서점', '신발', '선물', '비 오는 날'],
  bundles: [
    { id: 'b1', name: '제주 여행', materialCount: 12, openCount: 9, thumbnailMaterialIds: [], images: [] },
    { id: 'b2', name: '선물 후보', materialCount: 5, openCount: 4, thumbnailMaterialIds: [], images: [] },
  ],
  suggestions: {
    questions: [
      {
        id: 'q1',
        status: 'shown',
        clues: [],
        purpose: '제주 서점',
        materialCount: 3,
        applyFailed: false,
        createdAt: ago(10),
      },
    ],
    additions: [],
    dismissed: 0,
  },
  materials: [
    { id: 'm1', kind: 'image', savedAt: ago(0), preview: '새 캡처', badge: '저장됨 · 정리 중' },
    { id: 'm2', kind: 'image', savedAt: ago(60), preview: '와인 라벨 사진', badge: '기기에 보관 · 전송 대기' },
  ],
};

const homeTab = () => inTabs('index', <Home />);
// 상태 프레임(B1·A6·B9)에는 확인할 내용·묶음·제안·빠른 검색어가 없어 데이터를 비워 둔다.
const none = { review: null, bundles: [], suggestions: null, quickTerms: [] } satisfies Fixture;

export const home: Record<string, Frame> = {
  '50:438': { fixture: adopted, render: homeTab },
  // 홈 · 채택안 (스크롤 전체): 50:438과 같은 상태·데이터
  '51:474': { fixture: adopted, render: homeTab },
  // B1 · 오프라인 홈
  '120:1017': {
    fixture: {
      ...none,
      online: false,
      auth: 'signed_in',
      materials: [
        { id: 'm1', kind: 'image', savedAt: ago(3), preview: '와인 라벨 사진', badge: '기기에 보관 · 연결되면 보내요' },
      ],
    },
    render: homeTab,
  },
  // A6 · 재로그인 필요 — 홈 상단 띠
  '116:973': {
    fixture: {
      ...none,
      online: true,
      auth: 'reauth_required',
      account: { accountId: 'a1', accounts: { a1: { label: null, provider: 'google' } }, pending: {} },
      materials: [
        { id: 'm1', kind: 'image', savedAt: ago(3), preview: '와인 라벨 사진', badge: '기기에 보관 · 로그인하면 보내요' },
      ],
    },
    render: homeTab,
  },
  // B9 · 연결 복구 — 보내기 시작 알림. 알림 문구는 앱 문구다(시안 문구는 보낸 계기를 알아야 해서 남은 차이).
  '121:1121': {
    fixture: {
      ...none,
      online: true,
      auth: 'signed_in',
      notice: '보내지 못한 자료 2개를 다시 보내요.',
      materials: [
        { id: 'm1', kind: 'image', savedAt: ago(3), preview: '와인 라벨 사진', badge: '보내는 중' },
        { id: 'm2', kind: 'image', savedAt: ago(24 * 60), preview: '전시 포스터 캡처', badge: '저장됨 · 정리 중' },
      ],
    },
    render: homeTab,
  },
};
