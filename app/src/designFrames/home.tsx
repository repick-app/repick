import type { ReactNode } from 'react';
import { View } from 'react-native';
import Home from '../app/(tabs)/index';
import { SaveButton, TabBar } from '../tabBar';
import type { Frame } from './index';

const noop = () => {};
const ago = (minutes: number) => new Date(Date.now() - minutes * 60000).toISOString();

/** 탭 화면은 탭 바와 ‘＋ 저장’을 함께 그린다(앱의 (tabs)/_layout과 같은 배치). */
export const inTabs = (active: string, screen: ReactNode) => (
  <View style={{ flex: 1 }}>
    <View style={{ flex: 1 }}>{screen}</View>
    <TabBar active={active} onPress={noop} />
    <SaveButton onPress={noop} />
  </View>
);

export const home: Record<string, Frame> = {
  // 홈 · 채택 (안B + 방금 저장 · 로고)
  '50:438': {
    fixture: {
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
    },
    render: () => inTabs('index', <Home />),
  },
};
