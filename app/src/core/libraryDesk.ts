/**
 * 보관함의 에이전트 자리(features.libraryDesk)에 쓰는 계산. 화면·저장소를 모른다.
 * 에이전트가 메모를 어디에 넣어 두었는지를 보관함에서 말한다: 정리하는 중 → 새로 넣어 둔 것 → 그동안 나눠 둔 것.
 */
import { NO_REGION, NO_TARGET } from './groups';

/** 보관함의 카테고리 하나: 고를 때 쓰는 키, 이름, 든 메모의 ID */
export type DeskGroup = { key: string; name: string; ids: string[] };

/** jump: 누르면 고를 카테고리의 키(없으면 누를 것이 없다) */
export type LibraryHead = { title: string; detail: string; jump: string | null; working: boolean };

/** 첫 줄 아래에 적는 카테고리·이름 수 */
const SHOWN = 3;
const NAMES = 2;

/** ‘지금 본 것’으로 적어 둘 때. 아직 정리하는 중인 메모는 다음에 새것으로 보이게, 그 메모를 맡긴 때 바로 앞까지만 본 것으로 한다. */
export function seenUntil(now: number, workingSavedAt: number[]): number {
  return Math.min(now, ...workingSavedAt.map((at) => at - 1));
}

/** 마지막으로 본 뒤에 맡겨 정리가 끝난 메모 */
export function freshIds(items: { id: string; savedAt: string; organized: boolean }[], seen: number): Set<string> {
  return new Set(items.filter((item) => item.organized && Date.parse(item.savedAt) > seen).map((item) => item.id));
}

/** 카테고리마다 새로 든 메모 수(없는 카테고리는 넣지 않는다) */
export function freshCounts(groups: DeskGroup[], fresh: Set<string>): Map<string, number> {
  const counts = new Map<string, number>();
  for (const group of groups) {
    const count = group.ids.filter((id) => fresh.has(id)).length;
    if (count) counts.set(group.key, count);
  }
  return counts;
}

/**
 * 보관함 에이전트 자리의 한 줄. 메모가 없으면 없다.
 * - 정리하는 중인 메모가 있으면 그것을 말한다(‘1개를 정리하고 있어요’ · 그 메모의 이름).
 * - 새로 넣어 둔 메모가 있으면 어디에 넣었는지 말한다(‘새 메모 3개를 넣어 두었어요’ · ‘음식점 2 · 술집·바 1’). 누르면 그 카테고리로 간다.
 * - 그 밖에는 어떻게 나눠 두었는지 말한다(‘메모 17개를 종류 5가지로 나눠 두었어요’).
 */
export function libraryHead(axis: 'kind' | 'region', groups: DeskGroup[], fresh: Set<string>, working: string[], total: number): LibraryHead | null {
  if (!total) return null;
  if (working.length) {
    const head = working.slice(0, NAMES).join(' · ');
    return {
      title: `${working.length}개를 정리하고 있어요`,
      detail: working.length > NAMES ? `${head} 외 ${working.length - NAMES}개` : head,
      jump: null,
      working: true,
    };
  }
  const counts = freshCounts(groups, fresh);
  if (counts.size) {
    const landed = groups.filter((group) => counts.has(group.key)).sort((a, b) => counts.get(b.key)! - counts.get(a.key)!);
    const memos = new Set(landed.flatMap((group) => group.ids.filter((id) => fresh.has(id)))).size;
    return {
      title: `새 메모 ${memos}개를 넣어 두었어요`,
      detail: landed
        .slice(0, SHOWN)
        .map((group) => `${group.name} ${counts.get(group.key)}`)
        .join(' · '),
      jump: landed[0].key,
      working: false,
    };
  }
  // 종류·지역을 찾지 못해 모아 둔 칸(‘종류 없음’·‘지역 없음’)은 나눈 가짓수로 세지 않는다.
  const named = groups.filter((group) => group.name !== NO_TARGET && group.name !== NO_REGION).length;
  // ‘가지로’ · ‘곳으로’: 받침에 따라 조사가 다르다.
  const by = axis === 'kind' ? `종류 ${named}가지로` : `지역 ${named}곳으로`;
  return { title: `메모 ${total}개를 ${by} 나눠 두었어요`, detail: '', jump: null, working: false };
}
