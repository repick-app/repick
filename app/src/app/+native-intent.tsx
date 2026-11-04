import { getShareExtensionKey } from 'expo-share-intent';

/** iOS 공유 확장이 여는 딥링크(repick://dataUrl=…)를 공유 수신 화면으로 보낸다. */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/share';
  } catch {
    // 공유 확장 키를 읽지 못하면 받은 경로 그대로 둔다.
  }
  return path;
}
