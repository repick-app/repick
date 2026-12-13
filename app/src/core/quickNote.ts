import type { NewMaterial } from './store';

/** 글 속의 웹 주소(저장할 때의 링크 검사 isWebUrl과 같은 모양) */
const URLS = /https?:\/\/[^\s/?#]+\S*/gi;
/** 링크에 붙은 글을 메모로 볼 수 있는 길이. 넘으면 글이 주인이라 메모(글 자료)로 둔다. */
const MEMO_MAX = 100;

export type Note = Extract<NewMaterial, { kind: 'text' | 'link' }>;

/**
 * 홈 ‘바로 적기’에 적은 글을 무엇으로 저장할지 정한다(모델을 쓰지 않는 규칙).
 * - 웹 주소 하나뿐이면 링크 자료.
 * - 웹 주소 하나에 짧은 한 줄이 붙어 있으면 링크 자료 + 그 글은 메모(링크 저장 화면의 ‘메모 덧붙이기’와 같다).
 * - 그 밖(주소가 없거나 여럿, 글이 길거나 여러 줄)은 글 자료. 글 속 링크는 글의 일부로 남는다(텍스트 메모 화면과 같다).
 * 빈 글은 null.
 */
export function noteToMaterial(input: string): Note | null {
  const text = input.trim();
  if (!text) return null;
  const urls = text.match(URLS) ?? [];
  if (urls.length === 1) {
    const rest = text.replace(urls[0], ' ').trim();
    if (!rest) return { kind: 'link', url: urls[0] };
    if (rest.length <= MEMO_MAX && !rest.includes('\n')) return { kind: 'link', url: urls[0], memo: rest.replace(/\s+/g, ' ') };
  }
  return { kind: 'text', text };
}
