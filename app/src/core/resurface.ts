/**
 * 다시 꺼내기(features.resurface): 맡긴 지 오래됐는데 아직 표시하지 않은 것을 날마다 돌려 가며 고른다(모델을 쓰지 않는 규칙).
 * 화면·저장소를 모른다.
 */

export type Old = { id: string; savedAt: string; key: string };

const DAY = 86400000;
/** 다시 꺼낼 만큼 오래된 날 수 */
export const OLD_DAYS = 7;
const dayNumber = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);

/** 다시 꺼낼 수 있는 것: 맡긴 지 OLD_DAYS일이 넘었고 아직 표시하지 않았다. 같은 대상은 한 번만, 오래된 것부터. */
export function oldOnes<T extends Old>(items: T[], isDone: (key: string) => boolean, now: Date): T[] {
  const today = dayNumber(now);
  const seen = new Set<string>();
  return [...items]
    .sort((a, b) => Date.parse(a.savedAt) - Date.parse(b.savedAt))
    .filter((item) => {
      if (seen.has(item.key) || isDone(item.key) || today - dayNumber(new Date(item.savedAt)) < OLD_DAYS) return false;
      seen.add(item.key);
      return true;
    });
}

/**
 * 오늘 다시 꺼낼 것 count개. 날이 바뀌면 다음 것으로 넘어가 돌아가며 보인다(turn: ‘다른 것 보기’를 누른 횟수).
 * 모두 합쳐 count개 이하면 그대로 다 보인다.
 */
export function pickOld<T extends Old>(eligible: T[], now: Date, count: number, turn = 0): T[] {
  if (eligible.length <= count) return eligible;
  const start = ((dayNumber(now) + turn) * count) % eligible.length;
  return Array.from({ length: count }, (_, i) => eligible[(start + i) % eligible.length]);
}
