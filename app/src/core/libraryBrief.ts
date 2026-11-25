/** 보관함 머리에서 에이전트가 말할 수 */
export type LibraryCounts = {
  /** 맡아 둔 자료 전체 */
  total: number;
  /** 지금 보기(kind·region·source·recent) */
  view: string;
  /** 이름 있는 카테고리 수(‘종류 없음’ 같은 ‘없음’ 그룹은 빼고 센다) */
  groups: number;
  /** 아직 정리하고 있는 자료 */
  processing: number;
  /** 종류를 정하지 못한 자료(종류별 보기의 ‘종류 없음’) */
  unsorted: number;
};

const SPLIT: Record<string, (n: number) => string> = {
  kind: (n) => `종류 ${n}가지로`,
  region: (n) => `지역 ${n}곳으로`,
  source: (n) => `출처 ${n}곳으로`,
};

/**
 * 보관함 머리의 에이전트 한마디(features.libraryBrief): 맡은 자료를 어떻게 나눠 두었는지, 아직 못 한 것이 무엇인지 말한다
 * (모델을 쓰지 않는다). 자료가 없으면 빈 글(빈 화면 안내가 대신한다).
 */
export function libraryBriefText(c: LibraryCounts): string {
  if (!c.total) return '';
  const split = c.groups > 0 ? SPLIT[c.view]?.(c.groups) : undefined;
  const parts = [split ? `자료 ${c.total}개를 ${split} 나눠 두었어요` : `자료 ${c.total}개를 저장한 순서대로 두었어요`];
  if (c.processing > 0) parts.push(`${c.processing}개는 아직 정리하고 있어요`);
  if (c.view === 'kind' && c.unsorted > 0) parts.push(`${c.unsorted}개는 종류를 정하지 못했어요`);
  return `${parts.join('. ')}.`;
}
