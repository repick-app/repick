import { type MyCategory, categoryKey, fits, inCategory, putIn, sameName, takeOut, withMine } from './myCategories';

const mine = (name: string, more: Partial<MyCategory> = {}): MyCategory => ({ name, by: 'me', add: [], drop: [], ...more });

describe('fits', () => {
  it('종류·주제·이름에 카테고리 이름이 들어 있으면 맞는다', () => {
    expect(fits('라멘', ['라멘집', '음식점'])).toBe(true);
    expect(fits('맛집', ['음식점', '후쿠오카 맛집'])).toBe(true);
    expect(fits('라멘', ['우동집', '음식점'])).toBe(false);
  });

  it('띄어쓰기·가운뎃점·대소문자는 가리지 않는다', () => {
    expect(fits('술집 바', ['술집·바'])).toBe(true);
    expect(fits('BIFL', ['오래 쓰는 물건(bifl)'])).toBe(true);
    expect(sameName('카페 · 디저트', '카페·디저트')).toBe(true);
  });

  it('한 글자 이름은 똑같은 낱말만 맞는다', () => {
    expect(fits('바', ['바나나 우유'])).toBe(false);
    expect(fits('바', ['바'])).toBe(true);
  });

  it('빈 이름은 아무것도 맞지 않는다', () => {
    expect(fits(' ', ['음식점'])).toBe(false);
  });
});

describe('inCategory', () => {
  const ramen = { id: '단보', words: ['라멘집', '음식점'] };
  const udon = { id: '다이치', words: ['우동집', '음식점'] };

  it('이름이 맞는 메모는 저절로 든다', () => {
    expect(inCategory(mine('라멘'), ramen)).toBe(true);
    expect(inCategory(mine('라멘'), udon)).toBe(false);
  });

  it('손으로 넣은 메모는 이름이 맞지 않아도 든다', () => {
    expect(inCategory(putIn(mine('라멘'), '다이치'), udon)).toBe(true);
  });

  it('손으로 뺀 메모는 이름이 맞아도 들지 않고, 다시 넣으면 든다', () => {
    const out = takeOut(mine('라멘'), '단보');
    expect(inCategory(out, ramen)).toBe(false);
    expect(inCategory(putIn(out, '단보'), ramen)).toBe(true);
  });

  it('넣고 빼기를 되풀이해도 같은 메모를 두 번 적지 않는다', () => {
    const twice = putIn(putIn(mine('라멘'), '다이치'), '다이치');
    expect(twice.add).toEqual(['다이치']);
    expect(takeOut(takeOut(twice, '다이치'), '다이치')).toEqual(mine('라멘', { drop: ['다이치'] }));
  });
});

describe('withMine', () => {
  const cards = [
    { id: '단보', words: ['라멘집', '음식점'] },
    { id: '신신', words: ['라멘집'] },
    { id: '다이치', words: ['우동집', '음식점'] },
    { id: '르템플', words: ['바·술집', '술집·바'] },
  ];
  const groups = [
    { name: '음식점', cards: cards.slice(0, 3), note: '라멘집 · 우동집' },
    { name: '술집·바', cards: cards.slice(3) },
  ];
  const wordsOf = (card: (typeof cards)[number]) => card.words;
  const shape = (list: ReturnType<typeof withMine<(typeof cards)[number]>>) => list.map((g) => [g.name, g.cards.map((c) => c.id)]);

  it('더한 카테고리가 없으면 그대로다', () => {
    expect(withMine(groups, [], cards, wordsOf)).toBe(groups);
  });

  it('더한 카테고리가 앞에 놓이고, 거기에 든 메모는 원래 카테고리에서 빠진다', () => {
    expect(shape(withMine(groups, [mine('라멘')], cards, wordsOf))).toEqual([
      ['라멘', ['단보', '신신']],
      ['음식점', ['다이치']],
      ['술집·바', ['르템플']],
    ]);
  });

  it('다 옮겨 가서 빈 원래 카테고리는 놓지 않고, 빈 더한 카테고리는 놓는다', () => {
    expect(shape(withMine(groups, [mine('술집'), mine('레시피')], cards, wordsOf))).toEqual([
      ['술집', ['르템플']],
      ['레시피', []],
      ['음식점', ['단보', '신신', '다이치']],
    ]);
  });

  it('더한 카테고리는 이름이 아니라 따로 지은 키로 고른다', () => {
    const [first] = withMine(groups, [mine('라멘')], cards, wordsOf);
    expect('id' in first && first.id).toBe(categoryKey('라멘'));
    expect(categoryKey('술집 · 바')).toBe(categoryKey('술집·바'));
  });

  it('손으로 뺀 메모는 원래 카테고리로 돌아간다', () => {
    expect(shape(withMine(groups, [takeOut(mine('라멘'), '신신')], cards, wordsOf))).toEqual([
      ['라멘', ['단보']],
      ['음식점', ['신신', '다이치']],
      ['술집·바', ['르템플']],
    ]);
  });
});
