/**
 * 에이전트 자리(features.agentDesk)의 첫 줄에 쓰는 계산. 화면·저장소를 모른다.
 * 에이전트가 지금 하고 있는 일, 오늘 한 일, 그동안 해 둔 일 가운데 가장 새로운 것 하나를 말한다.
 */

/**
 * 메모 한 장.
 * state: working(정리하는 중) · done(정리가 끝남) · held(아직 정리하지 못함: 보내는 중·정리 대기·정리 문제)
 * name: 메모의 이름, tag: 에이전트가 붙인 가장 큰 분류(없으면 빈 글)
 */
export type DeskItem = { id: string; savedAt: string; state: 'working' | 'done' | 'held'; name: string; tag: string };

/**
 * open: 누르면 열 것. memos면 ids의 메모를 넘겨 보고, library면 보관함으로 간다.
 * fresh: 지금 하는 일이거나 방금(FRESH_MS 안에) 맡긴 것의 일이다(방금 한 행동의 답). 오늘 맡긴 것이라도 그보다 오래되면 fresh가 아니다.
 */
export type DeskHead = { title: string; detail: string; open: 'memos' | 'library'; ids: string[]; working: boolean; fresh: boolean };

/** 맡긴 지 이만큼 안이면 ‘방금 한 일’로 보고 꺼내 줄 것보다 먼저 말한다(30분) */
export const FRESH_MS = 30 * 60 * 1000;

/** 첫 줄 아래에 적는 분류·이름 수 */
const SHOWN = 3;

const sameDay = (a: Date, b: Date) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();

/** ‘음식점 2 · 쇼핑 1’: 많이 든 분류부터. 분류가 없는 메모는 세지 않는다. */
export function tally(tags: string[], shown = SHOWN): string {
  const counts = new Map<string, number>();
  for (const tag of tags) if (tag) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts]
    .sort((a, b) => b[1] - a[1])
    .slice(0, shown)
    .map(([tag, count]) => `${tag} ${count}`)
    .join(' · ');
}

/** ‘르템플 · 라멘 단보 외 2개’ */
function names(items: DeskItem[], shown = 2): string {
  const head = items.slice(0, shown).map((item) => item.name);
  return items.length > shown ? `${head.join(' · ')} 외 ${items.length - shown}개` : head.join(' · ');
}

/**
 * 에이전트 자리의 첫 줄. 메모가 없으면 없다.
 * - 정리하는 중인 메모가 있으면 그것을 말한다(‘2개를 정리하고 있어요’ · 그 메모의 이름).
 * - 오늘 맡긴 것을 정리했으면 어디에 두었는지 말한다(‘오늘 맡긴 3개를 정리했어요’ · ‘음식점 2 · 쇼핑 1’, 하나면 ‘르템플 → 술집·바’).
 * - 그 밖에는 그동안 정리해 둔 것을 말한다(‘메모 17개를 정리해 두었어요’ · 많이 든 분류).
 * - 정리가 끝난 것이 하나도 없으면 맡아 두고 있다는 것만 말한다.
 */
export function deskHead(items: DeskItem[], now: Date): DeskHead | null {
  if (!items.length) return null;
  const working = items.filter((item) => item.state === 'working');
  if (working.length) {
    return { title: `${working.length}개를 정리하고 있어요`, detail: names(working), open: 'memos', ids: working.map((item) => item.id), working: true, fresh: true };
  }
  const done = items.filter((item) => item.state === 'done');
  const today = done.filter((item) => sameDay(new Date(item.savedAt), now));
  if (today.length) {
    // 하나면 그 메모를 어디에 두었는지(‘르템플 → 술집·바’), 여럿이면 어디에 몇 개씩 두었는지 적는다.
    const [one] = today;
    const detail = today.length === 1 ? (one.tag ? `${one.name} → ${one.tag}` : one.name) : tally(today.map((item) => item.tag)) || names(today);
    return { title: `오늘 맡긴 ${today.length}개를 정리했어요`, detail, open: 'memos', ids: today.map((item) => item.id), working: false, fresh: today.some((item) => now.getTime() - new Date(item.savedAt).getTime() < FRESH_MS) };
  }
  if (done.length) {
    return { title: `메모 ${done.length}개를 정리해 두었어요`, detail: tally(done.map((item) => item.tag)), open: 'library', ids: [], working: false, fresh: false };
  }
  return { title: `메모 ${items.length}개를 맡아 두고 있어요`, detail: '', open: 'memos', ids: items.map((item) => item.id), working: false, fresh: false };
}

/** 에이전트 자리에 올 수 있는 말 */
export type DeskLine = 'lead' | 'head' | 'due' | 'near' | 'rec' | 'asked' | 'setup';

/**
 * 한 번에 한 가지만 말하기(features.deskOne): 에이전트 자리에 놓을 말 하나를 고른다.
 * 알아서 담은 일(lead) → 방금 승인한 추천의 결과(approved) → 지금 하는 일·방금 맡긴 것의 일(방금 한 행동의 답)
 * → 날짜가 다가온 메모 → 근처에 맡겨 둔 곳 → 에이전트의 추천(rec, 승인·거절) → 확인할 내용(asked)
 * → 근처에서 꺼내기를 켤지 묻기(setup) → 그동안 해 둔 일의 요약 순서다.
 * has: 지금 말할 거리가 있는 것. 첫 줄(head)은 늘 있다.
 */
export function deskPick(head: DeskHead, has: Partial<Record<Exclude<DeskLine, 'head'> | 'approved', boolean>>): DeskLine {
  if (has.lead) return 'lead';
  if (has.approved) return 'rec';
  if (head.fresh) return 'head';
  for (const line of ['due', 'near', 'rec', 'asked', 'setup'] as const) if (has[line]) return line;
  return 'head';
}
