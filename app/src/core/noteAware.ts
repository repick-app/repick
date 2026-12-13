/**
 * 맡길 때 알아보기(features.noteAware): 적는 글에 이미 맡아 둔 이름이 들어 있는지 본다(모델을 쓰지 않는 규칙).
 * 화면·저장소를 모른다.
 */

export type Known = { id: string; name: string; count: number; targetId?: string | null };

const squash = (text: string) => text.toLowerCase().replace(/\s+/g, '');
/** 이름으로 볼 최소 길이. 영문·숫자뿐인 이름은 짧으면 다른 낱말 속에 우연히 들어가므로 더 길어야 한다. */
const MIN_NAME = 2;
const MIN_ASCII_NAME = 4;

/**
 * 적은 글에 이름이 들어 있는, 이미 맡아 둔 대상. 긴 이름부터, 같은 이름은 한 번만(그 이름의 자료 수와 함께).
 * 띄어쓰기와 대소문자는 가리지 않는다.
 */
export function knownIn(text: string, items: { id: string; name?: string | null; targetId?: string | null }[]): Known[] {
  const typed = squash(text);
  if (!typed) return [];
  const found = new Map<string, Known>();
  for (const item of items) {
    const name = item.name?.trim();
    if (!name) continue;
    const key = squash(name);
    const min = /^[\x00-\x7f]+$/.test(key) ? MIN_ASCII_NAME : MIN_NAME;
    if (key.length < min || !typed.includes(key)) continue;
    const known = found.get(key);
    if (known) known.count += 1;
    else found.set(key, { id: item.id, name, count: 1, targetId: item.targetId });
  }
  return [...found.values()].sort((a, b) => squash(b.name).length - squash(a.name).length);
}
