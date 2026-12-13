/**
 * 기능 ‘메모 속 글도 바로 찾기’(features.textFind): 메모 탭에서 적는 대로 찾을 때, 정리한 값에서 못 찾으면
 * 기기에 이미 있는 메모 글(미리보기·맡긴 그대로의 글)에서 한 번 더 찾는다. 서버에 묻지 않는다.
 * 낱말이 여럿이면 모든 낱말이 들어 있는 메모만 고른다. 대소문자는 가리지 않는다.
 */
export function findInText<C extends { preview: string; given?: string }>(cards: C[], query: string): C[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return cards.filter((card) => {
    const text = `${card.preview}\n${card.given ?? ''}`.toLowerCase();
    return words.every((word) => text.includes(word));
  });
}
