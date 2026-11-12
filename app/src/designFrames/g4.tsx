import type { AccountView } from '../account';
import Share from '../app/share';
import SignIn from '../app/sign-in';
import type { Shared } from '../core/share';
import type { Frame } from './index';

// 시안의 받은 것: 캡처 2장과 함께 받은 링크(I9~I11), 거기에 동영상 1개(I12), 캡처 1장(A5)
const capture = (n: number) => ({ path: `file:///design/capture-${n}.jpg`, mimeType: 'image/jpeg', size: 1000 });
const video = { path: 'file:///design/clip.mp4', mimeType: 'video/mp4', size: 1000 };
const twoCaptures: Shared = { type: 'media', files: [capture(1), capture(2)], webUrl: 'instagram.com/p/○○○' };
const withVideo: Shared = { type: 'media', files: [capture(1), capture(2), video], webUrl: null };
const oneCapture: Shared = { type: 'media', files: [capture(1)], webUrl: null };
const signedOut: AccountView = { accountId: null, accounts: {}, pending: {} };

export const g4: Record<string, Frame> = {
  // I9 미리보기와 저장
  '89:1010': { fixture: { auth: 'signed_in', online: true, shareIntent: twoCaptures }, render: () => <Share /> },
  // I10 저장 완료 후 자동으로 닫힘
  '89:1045': {
    fixture: { auth: 'signed_in', online: true, shareIntent: twoCaptures, shareState: 'saved' },
    render: () => <Share />,
  },
  // I11 저장 실패
  '89:1060': {
    fixture: { auth: 'signed_in', online: true, shareIntent: { ...twoCaptures, webUrl: null }, shareState: 'failed' },
    render: () => <Share />,
  },
  // I12 저장할 수 없는 형식이 섞였을 때(거절 항목 타일은 기능 없음)
  '89:1090': { fixture: { auth: 'signed_in', online: true, shareIntent: withVideo }, render: () => <Share /> },
  // A5 로그아웃 상태(뒤는 로그인 화면)
  '115:1132': { fixture: { auth: 'signed_out', account: signedOut, shareIntent: oneCapture }, render: () => <SignIn /> },
  // B8 오프라인 — 기기에 저장(시안의 자료 수는 문구에 없다)
  '121:1107': {
    fixture: { auth: 'signed_in', online: false, shareIntent: oneCapture, shareState: 'saved' },
    render: () => <Share />,
  },
};
