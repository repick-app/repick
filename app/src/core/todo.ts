/**
 * 할 일(features.todoTab)에 쓰는 계산. 화면·저장소를 모른다.
 * 맡긴 메모 가운데 갈 곳(장소)·살 것(상품)·볼 것(콘텐츠)을 내가 묶지 않아도 챙길 것 목록으로 만든다.
 */
import { checkKey, PLAN_WORDS, type PlanSource } from './bundlePlan';
import { regionLevels } from './groups';
import { josa } from './korean';

/** 챙길 것이 되는 대상 종류. 그 밖의 메모(일반 정보·종류 없음)는 할 일이 아니다. */
export type TodoKind = 'place' | 'product' | 'content';
export const TODO_KINDS: TodoKind[] = ['place', 'product', 'content'];

/** 할 일 한 줄. 같은 대상의 메모 여러 개는 한 줄이다(more: 그 밖의 메모 수). */
export type TodoItem<C> = { key: string; card: C; more: number };

/** 이 종류의 할 일. 받은 순서(최근에 맡긴 것부터)를 지킨다. */
export function todoItems<C extends PlanSource>(cards: C[], kind: TodoKind): TodoItem<C>[] {
  const byKey = new Map<string, TodoItem<C>>();
  for (const card of cards) {
    if (card.targetType !== kind) continue;
    const key = checkKey(card);
    const seen = byKey.get(key);
    if (seen) seen.more += 1;
    else byKey.set(key, { key, card, more: 0 });
  }
  return [...byKey.values()];
}

export const NO_AREA = '지역 모름';

/**
 * 갈 곳을 나눌 지역(area)과 그 안의 자리(spot).
 * 국내는 시·도와 시·군·구, 나라 밖은 도시와 그 안의 동네다(‘일본 후쿠오카 텐진’ → 후쿠오카 · 텐진).
 */
export function placeArea(region?: { name: string; parent?: string | null } | null): { area: string; spot: string | null } {
  const name = region?.name.trim();
  if (!region || !name) return { area: NO_AREA, spot: null };
  const [top, sub] = regionLevels(region);
  if (region.parent || !sub) return { area: top, spot: sub };
  return { area: sub, spot: name.split(/\s+/).slice(2).join(' ') || null };
}

export type TodoSection<C> = { name: string; items: TodoItem<C>[] };

/**
 * 남은 것과 챙긴 것으로 나눈다. areaOf를 주면 남은 것을 지역으로 나누고(많은 지역부터, 지역 모름은 맨 뒤),
 * 주지 않으면 이름 없는 구획 하나다.
 */
export function todoSections<C>(
  items: TodoItem<C>[],
  isDone: (key: string) => boolean,
  areaOf?: (card: C) => string,
): { left: TodoSection<C>[]; done: TodoItem<C>[] } {
  const left = items.filter((i) => !isDone(i.key));
  const done = items.filter((i) => isDone(i.key));
  if (!areaOf) return { left: left.length ? [{ name: '', items: left }] : [], done };
  const map = new Map<string, TodoItem<C>[]>();
  for (const item of left) {
    const area = areaOf(item.card);
    map.set(area, [...(map.get(area) ?? []), item]);
  }
  const sections = [...map]
    .map(([name, list]) => ({ name, items: list }))
    .sort((a, b) => Number(a.name === NO_AREA) - Number(b.name === NO_AREA) || b.items.length - a.items.length);
  return { left: sections, done };
}

export type TodoCount = { kind: TodoKind; total: number; done: number };

/** 탭 머리의 한 줄: 무엇이 얼마나 남았는지. 할 일이 하나도 없으면 빈 글 */
export function todoHeadline(counts: TodoCount[]): string {
  const any = counts.filter((c) => c.total > 0);
  if (!any.length) return '';
  const left = any.filter((c) => c.total > c.done);
  if (!left.length) return '모두 챙겼어요';
  const parts = left.map((c) => `${PLAN_WORDS[c.kind].todo} ${c.total - c.done}${PLAN_WORDS[c.kind].unit}`);
  return `${parts.join(' · ')}${josa(PLAN_WORDS[left[left.length - 1].kind].unit, '이', '가')} 남았어요`;
}
