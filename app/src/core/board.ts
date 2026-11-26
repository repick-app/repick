/**
 * 보관함 보드(features.libraryBoard)와 묶음 보드(features.bundleBoard)가 함께 쓰는 계산. 화면·저장소를 모른다.
 */

/** 이름이 붙은 무더기(태그 하나에 딸린 메모들) */
export type Heap = { name: string; ids: string[] };

/** 구성 막대의 조각. rest: 따로 보이지 않은 나머지를 합친 조각 */
export type Share = { name: string; ids: string[]; rest: boolean };

/**
 * 무엇을 맡겼는지 보이는 구성: 큰 무더기부터 max개, 어디에도 들지 않은 메모는 ‘그 밖’ 하나로 합친다.
 * 한 메모가 여러 무더기에 들 수 있어 조각의 합이 전체보다 클 수 있다(막대 너비는 조각끼리의 비율이다).
 */
export function shares(heaps: Heap[], all: string[], max = 4, restName = '그 밖'): Share[] {
  const shown = heaps
    .filter((heap) => heap.ids.length > 0)
    .sort((a, b) => b.ids.length - a.ids.length)
    .slice(0, max)
    .map((heap) => ({ name: heap.name, ids: heap.ids, rest: false }));
  const covered = new Set(shown.flatMap((share) => share.ids));
  const rest = all.filter((id) => !covered.has(id));
  return rest.length ? [...shown, { name: restName, ids: rest, rest: true }] : shown;
}

/** 조각이 전체에서 차지하는 비율(%). 반올림한 정수 */
export const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);
