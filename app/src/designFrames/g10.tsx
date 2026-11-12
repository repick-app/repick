import type { AccountView } from '../account';
import AccountDelete from '../app/account-delete';
import Settings from '../app/settings';
import SignIn from '../app/sign-in';
import type { Frame } from './index';

// 시안의 계정(A2·A3·A4는 Google nebula, A7은 그 뒤 카카오로 로그인)
const nebula = { label: 'nebula@example.com', provider: 'google' as const };
const kakao = { label: '카카오 사용자', provider: 'kakao' as const };
const signedIn: AccountView = { accountId: 'a1', accounts: { a1: nebula }, pending: { a1: 2 } };
const signedOut: AccountView = { accountId: null, accounts: { a1: nebula }, pending: { a1: 2 } };
const fresh: AccountView = { accountId: null, accounts: {}, pending: {} };
const other: AccountView = { accountId: 'a2', accounts: { a1: nebula, a2: kakao }, pending: { a1: 2 } };

export const g10: Record<string, Frame> = {
  // A1 첫 실행
  '115:957': { fixture: { auth: 'signed_out', account: fresh }, render: () => <SignIn /> },
  // A2 설정
  '115:974': { fixture: { auth: 'signed_in', account: signedIn, cellular: true }, render: () => <Settings /> },
  // A3 로그아웃 확인
  '115:1038': {
    fixture: { auth: 'signed_in', account: signedIn, cellular: true, logoutOpen: true },
    render: () => <Settings />,
  },
  // A4 로그아웃 후
  '115:1114': { fixture: { auth: 'signed_out', account: signedOut }, render: () => <SignIn /> },
  // A7 다른 계정으로 로그인
  '116:1018': { fixture: { auth: 'signed_in', account: other, cellular: true }, render: () => <Settings /> },
  // A8 계정 삭제 안내
  '116:1063': { fixture: { auth: 'signed_in', account: signedIn }, render: () => <AccountDelete /> },
  // A9 계정 삭제 최종 확인(체크함)
  '116:1095': {
    fixture: { auth: 'signed_in', account: signedIn, deleteSheet: 'confirm', deleteChecked: true },
    render: () => <AccountDelete />,
  },
  // A10 계정 삭제 완료
  '116:1138': { fixture: { auth: 'signed_out', account: fresh, accountDeleted: true }, render: () => <SignIn /> },
  // A11 인터넷 연결이 없을 때
  '116:1155': {
    fixture: { auth: 'signed_in', account: signedIn, deleteSheet: 'offline' },
    render: () => <AccountDelete />,
  },
};
