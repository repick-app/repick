/**
 * 에이전트의 카테고리(features.agentCategories)에 쓰는 계산. 화면·저장소를 모른다.
 * 에이전트가 보관함 ‘종류별’에 더할 만한 카테고리를 찾는다. 더한 뒤의 일(메모가 들어가고 빠지는 것)은 core/myCategories.ts와 같다.
 */
import { norm } from './myCategories';
import { hasFinal } from './recommend';

/** 에이전트가 더하자는 카테고리 하나. from: 어느 카테고리가 늘어서 나누자는 것인지(맞는 카테고리가 없던 메모면 없다) */
export type Sprout = { name: string; ids: string[]; from?: { name: string; count: number } };

/** 같은 종류의 메모가 이만큼 모이면 카테고리로 더할 만하다 */
export const SPROUT_MIN = 2;
/** 원래 카테고리가 이만큼 늘면 그 안의 자세한 종류로 나눌 만하다 */
export const CROWDED = 6;

/** 원래 카테고리 하나와 그 안의 메모(kinds: 그 메모의 자세한 종류). loose: 맞는 카테고리가 없어 모아 둔 칸(‘그 밖의 종류’·‘종류 없음’) */
export type SproutGroup = { name: string; loose: boolean; memos: { id: string; kinds: string[] }[] };

/**
 * 에이전트가 더할 만한 카테고리를 찾는다(모델을 쓰지 않는다. 에이전트가 정리하며 붙인 자세한 종류를 센다).
 * - 맞는 카테고리가 없어 모아 둔 메모 가운데 같은 종류가 둘 이상이면 그 종류를 카테고리로.
 * - 여섯 개 넘게 늘어난 카테고리 안에 같은 자세한 종류가 둘 이상이면 그 종류를 따로(그 카테고리의 절반을 넘으면 같은 것이라 나누지 않는다).
 * taken: 이미 있는 카테고리 이름, off: 거절했거나 되돌린 이름(다시 꺼내지 않는다). 맞는 곳이 없던 것이 먼저, 그다음은 메모가 많은 순서다.
 */
export function sprouts(groups: SproutGroup[], taken: string[], off: string[]): Sprout[] {
  const no = new Set([...taken, ...off].map(norm));
  const found: (Sprout & { loose: boolean })[] = [];
  for (const group of groups) {
    if (!group.loose && group.memos.length < CROWDED) continue;
    const by = new Map<string, { name: string; ids: string[] }>();
    for (const memo of group.memos) {
      for (const kind of new Set(memo.kinds.map((k) => k.trim()))) {
        const key = norm(kind);
        if (!key || no.has(key)) continue;
        const entry = by.get(key) ?? { name: kind, ids: [] };
        by.set(key, entry);
        entry.ids.push(memo.id);
      }
    }
    for (const [key, entry] of by) {
      if (entry.ids.length < SPROUT_MIN) continue;
      if (!group.loose && entry.ids.length * 2 > group.memos.length) continue;
      // 여러 칸에서 같은 종류가 나오면 먼저 찾은 것 하나만 둔다.
      if (found.some((other) => norm(other.name) === key)) continue;
      found.push({ ...entry, loose: group.loose, from: group.loose ? undefined : { name: group.name, count: group.memos.length } });
    }
  }
  return found
    .sort((a, b) => Number(b.loose) - Number(a.loose) || b.ids.length - a.ids.length)
    .map(({ loose: _loose, ...sprout }) => sprout);
}

/**
 * 카테고리를 만들자는 까닭 한 줄(알기 쉬운 추천, features.clearAsk).
 * ‘‘음식점’ 8개 가운데 2개가 ‘라멘집’이에요’ · ‘맞는 카테고리가 없던 메모 2개가 ‘카페’예요’
 */
export function sproutWhy(sprout: Sprout): string {
  const be = hasFinal(sprout.name) ? '이에요' : '예요';
  return sprout.from
    ? `‘${sprout.from.name}’ ${sprout.from.count}개 가운데 ${sprout.ids.length}개가 ‘${sprout.name}’${be}`
    : `맞는 카테고리가 없던 메모 ${sprout.ids.length}개가 ‘${sprout.name}’${be}`;
}
