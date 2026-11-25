/** 묶음 하나의 지금 상태(묶음 탭 머리의 한마디에 쓴다) */
export type BundleState = {
  name: string;
  /** 담긴 자료 수 */
  materials: number;
  /** 챙길 것(같은 대상의 자료는 하나)과 그중 챙긴 것 */
  total: number;
  done: number;
  finished: boolean;
};

/**
 * 묶음 탭 머리의 에이전트 한마디(features.bundleBrief): 쓰고 있는 묶음이 몇 개이고 어디까지 챙겼는지,
 * 남은 것이 없어 끝내도 되는 묶음이 있는지 말한다(모델을 쓰지 않는다). 묶음이 없으면 빈 글(쓰는 법 안내가 대신한다).
 * 끝낸 묶음은 진행에서 빼고, 수는 아래 ‘끝낸 묶음’ 구획이 보인다.
 */
export function bundleBriefText(bundles: BundleState[]): string {
  if (!bundles.length) return '';
  const active = bundles.filter((b) => !b.finished);
  const finished = bundles.length - active.length;
  if (!active.length) return `쓰고 있는 묶음이 없어요. 끝낸 묶음 ${finished}개는 아래에 있어요.`;
  const parts = [`묶음 ${active.length}개에 자료 ${sum(active, (b) => b.materials)}개를 모아 두었어요`];
  const done = sum(active, (b) => b.done);
  if (done > 0) parts.push(`챙길 것 ${sum(active, (b) => b.total)}개 중 ${done}개를 챙겼어요`);
  const ready = active.filter((b) => b.total > 0 && b.done >= b.total);
  if (ready.length) parts.push(`‘${ready[0].name}’${ready.length > 1 ? ` 등 ${ready.length}개` : ''} 묶음은 다 챙겨서 끝내도 돼요`);
  return `${parts.join('. ')}.`;
}

const sum = (list: BundleState[], of: (b: BundleState) => number) => list.reduce((n, b) => n + of(b), 0);
