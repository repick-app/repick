/**
 * 묶음 보드(features.bundleBoard)에 쓰는 계산. 화면·저장소를 모른다.
 */
import type { BundleState } from './bundleBrief';

/** 묶음 탭 맨 위의 요약: 지금 남은 일을 먼저 말한다. */
export function bundleHeadline(bundles: BundleState[]): { title: string; line: string } {
  if (!bundles.length) return { title: '', line: '' };
  const active = bundles.filter((b) => !b.finished);
  if (!active.length) return { title: '쓰고 있는 묶음이 없어요', line: `끝낸 묶음 ${bundles.length}개는 아래에 있어요.` };
  const sum = (of: (b: BundleState) => number) => active.reduce((n, b) => n + of(b), 0);
  const total = sum((b) => b.total);
  const done = sum((b) => b.done);
  const held = `묶음 ${active.length}개에 메모 ${sum((b) => b.materials)}개를 담아 두었어요`;
  if (!total) return { title: held, line: '' };
  if (done >= total) return { title: '챙길 것을 다 챙겼어요', line: `${held}. 챙길 것 ${total}개를 모두 챙겨서 끝내셔도 돼요.` };
  return {
    title: `챙길 것이 ${total - done}개 남았어요`,
    line: done ? `${held}. 챙길 것 ${total}개 중 ${done}개를 챙겼어요.` : `${held}. 아직 챙긴 것은 없어요.`,
  };
}
