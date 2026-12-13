/**
 * 보관함 보드(features.libraryBoard)에 쓰는 계산: 스마트 스페이스 고르기와 맨 위의 요약. 화면·저장소를 모른다. 모델을 쓰지 않는 규칙이다.
 */

/** 이름이 붙은 무더기(태그 하나에 딸린 메모들) */
export type Heap = { name: string; ids: string[] };

/** 스마트 스페이스: 종류와 지역이 겹치는 메모가 저절로 모이는 곳 */
export type Space = { names: string[]; ids: string[] };

const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((id) => b.includes(id));

/**
 * 스마트 스페이스를 고른다: 종류와 지역이 겹치는 것(‘후쿠오카 음식점’)을 많이 든 순서로 limit개.
 * 지역은 좁은 지역(도시·구, 작은 지역이 없는 곳은 큰 지역)으로 준다(‘일본 음식점’과 ‘후쿠오카 음식점’이 함께 나오지 않게).
 * min개 미만이거나 앞에 고른 것과 담긴 메모가 똑같은 것은 뺀다. 태그 하나짜리는 고르지 않는다(태그 목록에 이미 있다).
 */
export function smartSpaces(kinds: Heap[], regions: Heap[], limit = 4, min = 2): Space[] {
  const pairs: Space[] = [];
  for (const region of regions) {
    const inside = new Set(region.ids);
    for (const kind of kinds) pairs.push({ names: [region.name, kind.name], ids: kind.ids.filter((id) => inside.has(id)) });
  }
  const picked: Space[] = [];
  // 정렬은 순서를 지키므로(stable) 같은 수면 앞에 준 것이 먼저다.
  for (const space of [...pairs].sort((a, b) => b.ids.length - a.ids.length)) {
    if (space.ids.length >= min && !picked.some((p) => sameSet(p.ids, space.ids))) picked.push(space);
  }
  return picked.slice(0, limit);
}

const DAY = 86400000;
const dayNumber = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);

/** 오늘을 포함해 지난 7일 동안 맡긴 수 */
export function weekCount(savedAts: string[], now: Date): number {
  const today = dayNumber(now);
  return savedAts.filter((iso) => today - dayNumber(new Date(iso)) < 7).length;
}

/** 보관함 맨 위의 요약: 몇 개를 맡고 있는지와 요즘 얼마나 맡겼는지 한 줄씩 */
export function libraryHeadline(total: number, week: number): { title: string; line: string } {
  if (!total) return { title: '아직 맡긴 메모가 없어요', line: '메모 탭에서 적거나 다른 앱에서 맡기면 여기에 모여요.' };
  return { title: `메모 ${total}개를 맡고 있어요`, line: week ? `지난 7일 동안 ${week}개를 맡겼어요.` : '지난 7일 동안은 새로 맡긴 것이 없어요.' };
}
