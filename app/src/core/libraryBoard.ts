/**
 * 보관함 보드(features.libraryBoard)에 쓰는 계산: 스마트 스페이스 고르기와 맨 위의 요약. 화면·저장소를 모른다. 모델을 쓰지 않는 규칙이다.
 */
import type { Heap } from './board';

/** 스마트 스페이스: 조건(태그 하나 또는 종류 × 지역)에 맞는 메모가 저절로 모이는 곳 */
export type Space = { names: string[]; ids: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * 스마트 스페이스를 고른다. 종류와 지역이 겹치는 것(‘후쿠오카 음식점’)이 먼저이고, 모자라면 태그 하나짜리로 채운다.
 * 겹치는 것은 좁은 지역(narrow: 도시·구, 작은 지역이 없는 곳은 큰 지역)으로만 만든다(‘일본 음식점’과 ‘후쿠오카 음식점’이 함께 나오지 않게).
 * 하나짜리는 종류와 큰 지역(wide)이다. min개 미만이거나 앞에 고른 것과 담긴 메모가 똑같은 것은 뺀다.
 */
export function smartSpaces(kinds: Heap[], narrow: Heap[], wide: Heap[], limit = 6, min = 2): Space[] {
  const picked: Space[] = [];
  const add = (space: Space) => {
    if (space.ids.length >= min && !picked.some((p) => sameSet(p.ids, space.ids))) picked.push(space);
  };
  const pairs: Space[] = [];
  for (const region of narrow) {
    const inside = new Set(region.ids);
    for (const kind of kinds) pairs.push({ names: [region.name, kind.name], ids: kind.ids.filter((id) => inside.has(id)) });
  }
  // 정렬은 순서를 지키므로(stable) 같은 수면 앞에 준 것이 먼저다.
  [...pairs].sort((a, b) => b.ids.length - a.ids.length).forEach(add);
  [...kinds, ...wide]
    .map((heap) => ({ names: [heap.name], ids: heap.ids }))
    .sort((a, b) => b.ids.length - a.ids.length)
    .forEach(add);
  return picked.slice(0, limit);
}

const DAY = 86400000;
const dayNumber = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);

/** 지난 7일 동안 맡긴 수와 그 전 7일 동안 맡긴 수 */
export function weekCounts(savedAts: string[], now: Date): { week: number; before: number } {
  const today = dayNumber(now);
  const ages = savedAts.map((iso) => today - dayNumber(new Date(iso)));
  return { week: ages.filter((age) => age < 7).length, before: ages.filter((age) => age >= 7 && age < 14).length };
}

/** 보관함 맨 위의 요약. 수에는 뜻을 붙인다(얼마나 맡겼는지, 그 전과 견주어 어떤지). */
export function libraryHeadline(total: number, week: number, before: number): { title: string; line: string } {
  if (!total) return { title: '아직 맡긴 메모가 없어요', line: '메모 탭에서 적거나 다른 앱에서 맡기면 여기에 모여요.' };
  const title = `메모 ${total}개를 맡고 있어요`;
  if (!week) return { title, line: '지난 7일 동안은 새로 맡긴 것이 없어요.' };
  const compare =
    before === 0 ? '' : week > before ? ` 그 전 7일보다 ${week - before}개 많아요.` : week < before ? ` 그 전 7일보다 ${before - week}개 적어요.` : ' 그 전 7일과 같아요.';
  return { title, line: `지난 7일 동안 ${week}개를 맡겼어요.${compare}` };
}
