import { createContext, useContext } from 'react';
import type { SessionState } from './core/session';
import type { BundleCard, ReviewList, SharePage, SuggestionList, TargetDetail, TargetList, TargetMap } from './core/store';
import type { Card } from './materials';

/**
 * 디자인 확인 화면(app/design/[frame].tsx)이 넣는 고정 데이터(시안의 문구·데이터).
 * 값이 있는 항목은 훅이 저장소·네트워크를 읽지 않고 이 값을 돌려준다. 앱 화면에서는 Provider가 없어 늘 null이다.
 * 새 화면을 확인 화면에 올릴 때 그 화면의 훅이 읽는 값을 여기에 더한다.
 */
export type Fixture = {
  materials?: Card[];
  review?: ReviewList | 'unavailable' | null;
  bundles?: BundleCard[] | 'unavailable' | null;
  suggestions?: SuggestionList | 'unavailable' | null;
  quickTerms?: string[];
  online?: boolean;
  auth?: SessionState;
  /** 대상 탭 목록(store.targets) */
  targets?: TargetList | 'unavailable';
  /** 대상 탭 검색 칸에 들어 있는 말 */
  targetQuery?: string;
  /** 대상 탭 정렬 시트를 연 상태 */
  sortSheet?: boolean;
  /** 대상 탭 ‘연결된 자료가 없는 대상’ 구역을 펼친 상태 */
  emptyOpen?: boolean;
  /** 대상 상세(store.target) */
  target?: TargetDetail;
  /** 대상 상세의 활성 공유(store.shareStatus). false는 공유 없음 */
  share?: SharePage | false;
  /** 대상 상세 위치 카드(store.targetMap). null은 카드 없음 */
  targetMap?: TargetMap | null;
  /** 네이버 지도 앱을 열지 못한 상태(대체 수단 시트) */
  mapOpenFailed?: boolean;
};

const FixtureContext = createContext<Fixture | null>(null);
export const FixtureProvider = FixtureContext.Provider;
export const useFixture = () => useContext(FixtureContext);
