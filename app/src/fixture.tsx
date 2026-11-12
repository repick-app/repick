import { useLocalSearchParams } from 'expo-router';
import { createContext, useContext } from 'react';
import type { AccountView } from './account';
import type { SessionState } from './core/session';
import type { Shared } from './core/share';
import type {
  BundleCandidate,
  BundleCard,
  BundleChoices,
  BundleDetail,
  Detail,
  ReviewList,
  SuggestionDetail,
  SuggestionList,
} from './core/store';
import type { Card } from './materials';
import type { PickedPhoto } from './photos';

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
  /** 라우트 매개변수(id·name 등). 확인 화면 주소에는 화면 매개변수가 없다. */
  params?: Record<string, string>;
  /** 묶음 상세(M2~M4)와 추가 후보(M9) */
  bundle?: BundleDetail | 'unavailable';
  bundleCandidates?: BundleCandidate[] | 'unavailable';
  /** 묶음 상세에서 사용자가 연 상태: 관리 메뉴(M3), 이름 바꾸기 실패와 삭제 실패(M4) */
  bundleView?: { menu?: 'menu' | 'delete'; renaming?: { name: string; failed: boolean }; failure?: string };
  /** 보관함 선택 모드(M5·M6): 고른 자료, 찾기 입력과 결과 */
  librarySelect?: { selected: string[]; query?: string; hits?: Card[] };
  /** 연 채로 시작하는 ‘묶음에 담기’ 시트(M6) */
  bundleChoices?: { choices: BundleChoices; picked: string | 'new' | null };
  /** 목적 질문·검토(M7·M8). picked는 검토에서 고른 자료다. */
  suggestion?: SuggestionDetail | 'unavailable';
  suggestionPicked?: string[];
  /** 계정 표시 정보와 계정별 보내지 못한 자료 수(G10) */
  account?: AccountView;
  /** 설정의 ‘모바일 데이터로도 원본 보내기’ */
  cellular?: boolean;
  /** 로그인 화면이 계정 삭제 완료 띠를 보이는 상태(A10) */
  accountDeleted?: boolean;
  /** 연 채로 시작하는 로그아웃 확인 시트(A3) */
  logoutOpen?: boolean;
  /** 계정 삭제 안내에서 연 시트(A9 최종 확인·A11 인터넷 없음)와 확인 체크 */
  deleteSheet?: 'confirm' | 'offline';
  deleteChecked?: boolean;
  /** 다른 앱에서 공유로 받은 것(G4). 있으면 로그아웃 상태의 시트(A5)도 연 채로 시작한다. */
  share?: Shared;
  /** 공유 받기 화면의 저장 결과(I10·I11·B8) */
  shareState?: 'saved' | 'failed';
  /** 저장 입력 화면(G3)의 입력값·고른 사진·저장 실패(I1~I3, C, B6) */
  saveInput?: { url?: string; text?: string; photos?: PickedPhoto[]; failure?: 'retry' | 'device_full' };
  /** 앱 내 카메라: 찍은 사진(D11)과 경로 값(보완할 항목·이름), 권한(I6), 촬영 실패(I7), 저장 실패(B6) */
  camera?: {
    photo?: PickedPhoto;
    supplementFor?: string;
    label?: string;
    granted?: boolean;
    shotFailed?: boolean;
    failure?: 'retry' | 'device_full';
  };
  /** 자료 상세·정리 정보 수정이 읽는 자료(G5). 있으면 store.detail을 읽지 않는다. */
  detail?: Detail;
  /** 자료 상세 ••• 메뉴를 연 상태와 사진첩 저장 결과 알림(I8 89:969) */
  materialMenu?: { open: boolean; toast?: 'saved' | 'failed' };
};

const FixtureContext = createContext<Fixture | null>(null);
export const FixtureProvider = FixtureContext.Provider;
export const useFixture = () => useContext(FixtureContext);

/** 화면 라우트 매개변수. 확인 화면에서는 고정 데이터의 params를 쓴다. */
export function useScreenParams<T extends Record<string, string | undefined>>(): T {
  const params = useLocalSearchParams<T>();
  const fixture = useFixture();
  return (fixture?.params ?? params) as T;
}
