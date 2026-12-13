/**
 * 더한 카테고리(features.myCategories)에 쓰는 계산. 화면·저장소를 모른다.
 * 보관함 ‘종류별’의 카테고리는 서버가 정해 둔 큰 종류다. 여기에 내가 더한 카테고리와 에이전트가 더한 카테고리를 얹는다.
 * - 더한 카테고리에는 이름과 맞는 메모가 저절로 들어가고(종류·주제·이름에 그 낱말이 있는 메모), 손으로 넣거나 뺄 수도 있다.
 * - 더한 카테고리에 든 메모는 원래 카테고리에서 빠진다(한 메모는 한 곳에만 놓는다). 카테고리를 지우면 원래 자리로 돌아간다.
 */
import type { Group } from './groups';

/** 더한 카테고리 하나. by: 만든 쪽, add: 손으로 넣은 메모, drop: 손으로 뺀 메모(이름이 맞아도 넣지 않는다) */
export type MyCategory = { name: string; by: 'me' | 'agent'; add: string[]; drop: string[] };

/** 더한 카테고리를 보관함의 그룹으로 놓은 것. id는 고를 때 쓰는 키다(같은 이름의 원래 카테고리와 겹치지 않게). */
export type MyGroup<C> = Group<C> & { id: string; mine: MyCategory };

export const categoryKey = (name: string) => `my:${norm(name)}`;

/** 이름을 견줄 때: 대소문자·띄어쓰기·가운뎃점을 무시한다(‘술집 · 바’ = ‘술집·바’). */
export function norm(text: string): string {
  return text.toLowerCase().replace(/[\s·.,/]+/g, '');
}

export const sameName = (a: string, b: string) => norm(a) === norm(b);

/** 메모의 낱말(종류·주제·이름) 가운데 카테고리 이름이 들어 있는 것이 있다. 한 글자 이름은 똑같은 낱말만 맞는다(‘바’가 ‘바나나’에 맞지 않게). */
export function fits(name: string, words: string[]): boolean {
  const want = norm(name);
  if (!want) return false;
  return words.some((word) => (want.length < 2 ? norm(word) === want : norm(word).includes(want)));
}

/** 이 메모가 이 카테고리에 든다: 손으로 넣었거나, 빼지 않았고 이름이 맞는다. */
export function inCategory(category: MyCategory, memo: { id: string; words: string[] }): boolean {
  if (category.add.includes(memo.id)) return true;
  return !category.drop.includes(memo.id) && fits(category.name, memo.words);
}

/** 손으로 넣는다(전에 뺀 기록은 지운다). */
export const putIn = (category: MyCategory, id: string): MyCategory => ({
  ...category,
  add: category.add.includes(id) ? category.add : [...category.add, id],
  drop: category.drop.filter((other) => other !== id),
});

/** 손으로 뺀다(이름이 맞아도 다시 넣지 않게 적어 둔다). */
export const takeOut = (category: MyCategory, id: string): MyCategory => ({
  ...category,
  add: category.add.filter((other) => other !== id),
  drop: category.drop.includes(id) ? category.drop : [...category.drop, id],
});

/**
 * 종류별 그룹에 더한 카테고리를 얹는다. 더한 카테고리가 앞(만든 순서), 원래 카테고리가 뒤다.
 * 더한 카테고리에 든 메모는 원래 카테고리에서 빼고, 그래서 비게 된 원래 카테고리는 놓지 않는다.
 * 더한 카테고리는 비어 있어도 놓는다(만든 것이 보여야 한다).
 */
export function withMine<C extends { id: string }>(
  groups: Group<C>[],
  mine: MyCategory[],
  cards: C[],
  wordsOf: (card: C) => string[],
): (Group<C> | MyGroup<C>)[] {
  if (!mine.length) return groups;
  const own: MyGroup<C>[] = mine.map((category) => ({
    id: categoryKey(category.name),
    name: category.name,
    mine: category,
    cards: cards.filter((card) => inCategory(category, { id: card.id, words: wordsOf(card) })),
  }));
  const moved = new Set(own.flatMap((group) => group.cards.map((card) => card.id)));
  const rest = groups
    .map((group): Group<C> => ({ name: group.name, note: group.note, cards: group.cards.filter((card) => !moved.has(card.id)) }))
    .filter((group) => group.cards.length);
  return [...own, ...rest];
}
