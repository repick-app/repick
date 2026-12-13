/**
 * 하나씩 다시 보기(features.libraryRevisit)에 쓰는 계산. 화면·저장소를 모른다. 모델을 쓰지 않는 규칙이다.
 */

const DAY = 86400000;
const dayNumber = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / DAY);

/** 다시 볼 만큼 오래된 날 수 */
export const REVISIT_DAYS = 7;
/** 한 번에 다시 보는 수 */
export const REVISIT_LIMIT = 8;

/**
 * 하나씩 다시 볼 메모: 맡긴 지 REVISIT_DAYS일이 넘은 것을 오래된 것부터 limit개. skip인 것(고정했거나 정리 중)은 뺀다.
 * limit개보다 많으면 날이 바뀔 때마다 다음 것으로 넘어가 돌아가며 보인다.
 */
export function revisitDeck<T extends { id: string; savedAt: string }>(items: T[], skip: (id: string) => boolean, now: Date, limit = REVISIT_LIMIT): T[] {
  const today = dayNumber(now);
  const old = items
    .filter((item) => !skip(item.id) && today - dayNumber(new Date(item.savedAt)) >= REVISIT_DAYS)
    .sort((a, b) => Date.parse(a.savedAt) - Date.parse(b.savedAt));
  if (old.length <= limit) return old;
  const start = (today * limit) % old.length;
  return Array.from({ length: limit }, (_, i) => old[(start + i) % old.length]);
}

/** 다시 보기에서 한 일 */
export type RevisitTally = { seen: number; pinned: number; removed: number };

/** 다시 보기를 마쳤을 때의 정리 말 */
export function revisitDone({ seen, pinned, removed }: RevisitTally): string {
  const did = [pinned ? `${pinned}개는 맨 위에 고정했어요` : '', removed ? `${removed}개는 지웠어요` : ''].filter(Boolean);
  return `메모 ${seen}개를 다시 봤어요.${did.length ? ` ${did.join('. ')}.` : ' 모두 그대로 남겨 두었어요.'}`;
}
