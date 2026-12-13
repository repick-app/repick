/**
 * 메모 벽(features.memoHome)에 쓰는 계산. 화면·저장소를 모른다.
 * 메모 앱처럼 맡긴 것을 내용이 보이는 카드로 두 줄에 쌓고(카드 높이가 제각각이다), 고정한 것을 맨 위에 두고, 형식으로 거른다.
 */

/** 벽을 거르는 칩 */
export type MemoFilter = 'all' | 'pinned' | 'text' | 'link' | 'image' | 'pending';

export const MEMO_FILTERS: { key: MemoFilter; label: string }[] = [
  { key: 'all', label: '전체' },
  { key: 'pinned', label: '고정' },
  { key: 'text', label: '메모' },
  { key: 'link', label: '링크' },
  { key: 'image', label: '사진' },
  { key: 'pending', label: '정리 중' },
];

/** 벽의 카드 하나에 필요한 것 */
export type Memo = { id: string; kind: 'text' | 'link' | 'image'; pending: boolean };

/** 고정할 수 있는 수. 이 기기의 작은 저장 칸에 적어 두므로 한도를 둔다(넘으면 가장 오래 전에 고정한 것부터 풀린다). */
export const PIN_LIMIT = 30;

/** 고정을 바꾼다: 고정되어 있으면 풀고, 아니면 맨 앞에 둔다(가장 최근에 고정한 것이 먼저 보인다). */
export function togglePin(pins: string[], id: string): string[] {
  return pins.includes(id) ? pins.filter((p) => p !== id) : [id, ...pins].slice(0, PIN_LIMIT);
}

/** 고정한 것(고정한 순서)과 나머지(받은 순서)로 나눈다. 지워진 자료의 고정은 버린다. */
export function splitPinned<T extends { id: string }>(items: T[], pins: string[]): { pinned: T[]; others: T[] } {
  const byId = new Map(items.map((item) => [item.id, item]));
  const pinned = pins.map((id) => byId.get(id)).filter((item): item is T => !!item);
  const set = new Set(pins);
  return { pinned, others: items.filter((item) => !set.has(item.id)) };
}

const matches = (memo: Memo, filter: MemoFilter, pinned: Set<string>) =>
  filter === 'all' || (filter === 'pinned' ? pinned.has(memo.id) : filter === 'pending' ? memo.pending : memo.kind === filter);

export function filterMemos<T extends Memo>(items: T[], filter: MemoFilter, pins: string[]): T[] {
  const pinned = new Set(pins);
  return items.filter((item) => matches(item, filter, pinned));
}

/** 칩마다 몇 개인지. 0개인 칩은 화면이 보이지 않는다(전체는 늘 보인다). */
export function filterCounts(items: Memo[], pins: string[]): Record<MemoFilter, number> {
  const pinned = new Set(pins);
  const counts = { all: 0, pinned: 0, text: 0, link: 0, image: 0, pending: 0 };
  for (const item of items) {
    for (const { key } of MEMO_FILTERS) if (matches(item, key, pinned)) counts[key]++;
  }
  return counts;
}

/**
 * 카드에 적을 본문: 맡긴 그대로의 글에서 제목과 같은 첫 줄과 빈 줄을 뺀 것. 제목만 있으면 빈 글이다.
 * 카드에는 제목(에이전트가 붙인 이름) 아래에 내가 적은 글이 보인다.
 */
export function memoBody(given: string | undefined, title: string): string {
  if (!given) return '';
  const same = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '');
  const lines = given
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (lines.length && same(lines[0], title)) lines.shift();
  return lines.join('\n');
}

/** 카드의 대략 높이(줄 수 단위). 두 줄에 고르게 나누는 데만 쓴다. */
export function memoWeight(card: { hasImage: boolean; title: string; body: string; tags: number }): number {
  const titleLines = Math.min(2, Math.max(1, Math.ceil(card.title.length / 11)));
  const bodyLines = card.body ? Math.min(5, card.body.split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(line.length / 16)), 0)) : 0;
  return 2 + (card.hasImage ? 5 : 0) + titleLines * 1.2 + bodyLines * 0.9 + (card.tags ? 1 : 0);
}

/**
 * 카드를 n줄(세로 줄)로 나눈다: 받은 순서대로 그때 가장 짧은 줄에 놓는다(같으면 왼쪽).
 * 최근 것이 위쪽에 모이고 두 줄의 높이가 비슷해진다.
 */
export function wallColumns<T>(items: T[], weightOf: (item: T) => number, n = 2): T[][] {
  const columns: T[][] = Array.from({ length: n }, () => []);
  const heights = new Array<number>(n).fill(0);
  for (const item of items) {
    const shortest = heights.indexOf(Math.min(...heights));
    columns[shortest].push(item);
    heights[shortest] += weightOf(item);
  }
  return columns;
}

/** 벽을 놓는 순서 */
export type MemoSort = 'date' | 'name';

/**
 * 날짜 구획(features.memoDates): 맡긴 때가 같은 것끼리 묶는다(오늘·어제·이번 주·이번 달·그 전은 달마다).
 * 구획은 처음 나온 순서, 구획 안은 받은 순서를 지킨다(받은 순서가 최근순이면 가까운 날이 위다).
 */
export function dateSections<T>(items: T[], dayOf: (item: T) => string): { name: string; items: T[] }[] {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const name = dayOf(item);
    const list = map.get(name) ?? [];
    map.set(name, list);
    list.push(item);
  }
  return [...map.entries()].map(([name, list]) => ({ name, items: list }));
}

/** 이름순(가나다·ABC). 같은 이름은 받은 순서를 지킨다. */
export function sortByName<T>(items: T[], nameOf: (item: T) => string): T[] {
  return [...items].sort((a, b) => nameOf(a).localeCompare(nameOf(b), 'ko'));
}

const KICKER: Record<string, string> = { place: '📍 장소', product: '🛍️ 상품', content: '🎬 콘텐츠' };

/**
 * 카드 맨 위의 종류 표시(features.memoKinds): 에이전트가 장소·상품·콘텐츠로 본 것은 그 말을,
 * 아직 그렇게 정리되지 않은 링크는 어느 사이트인지를 적는다. 그 밖(글 메모·사진)은 비운다.
 */
export function memoKicker(memo: { kind: 'text' | 'link' | 'image'; targetType?: string; given?: string }): string {
  const known = memo.targetType ? KICKER[memo.targetType] : undefined;
  if (known) return known;
  if (memo.kind !== 'link') return '';
  const host = memo.given?.match(/^https?:\/\/(?:www\.)?([^/\s?#]+)/i)?.[1];
  return host ? `🔗 ${host}` : '🔗 링크';
}
