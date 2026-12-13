/**
 * 보관함에서 챙기기(features.libraryDone)에 쓰는 계산. 화면·저장소를 모른다.
 * 챙긴 표시(가 봤어요·샀어요·봤어요)는 따로 떨어진 목록이 아니라 메모의 상태다. 보관함은 그 상태로 남은 것을 먼저 보인다.
 */
import { PLAN_WORDS, type PlanSource, planKind, planOrder, shareText } from './bundlePlan';

/** 챙긴 표시를 할 수 있는 메모: 에이전트가 장소·상품·콘텐츠로 구분한 것 */
export const canCheck = (card: PlanSource) => card.targetType === 'place' || card.targetType === 'product' || card.targetType === 'content';

/**
 * 한 카테고리의 메모를 남은 것과 챙긴 것으로 나눈다. 각각 받은 순서를 지킨다.
 * past: 챙긴 것의 구획 이름. 모두 장소면 ‘가 본 곳’, 상품이면 ‘산 것’, 섞였으면 ‘해 본 것’이다.
 */
export function doneSplit<C extends PlanSource>(cards: C[], isDone: (key: string) => boolean): { left: C[]; done: C[]; past: string } {
  const { left, done } = planOrder(cards, isDone);
  return { left, done, past: done.length ? PLAN_WORDS[planKind(done)].past : '' };
}

export type ListRow = { name: string; detail?: string; done: boolean };

/**
 * 한 카테고리의 목록을 글로 보낼 때의 내용. 같은 이름과 설명의 줄은 한 번만 적는다.
 * - 모두 갈 곳(또는 살 것·볼 것)이면 챙길 것 목록이다: ‘후쿠오카 · 갈 곳 3곳’ 아래 남은 것(☐)과 챙긴 것(☑).
 * - 섞였으면 메모 목록이다: ‘여행 · 메모 3개’ 아래 한 줄에 하나씩.
 */
export function listText(name: string, cards: PlanSource[], rows: ListRow[]): string {
  const kind = planKind(cards);
  if (kind !== 'mixed') return shareText(name, kind, rows);
  const lines = [...new Set(rows.map((r) => `· ${r.name}${r.detail ? ` (${r.detail})` : ''}`))];
  return [`${name} · 메모 ${lines.length}개`, ...lines].join('\n');
}
