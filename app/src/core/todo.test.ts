import { NO_AREA, placeArea, todoHeadline, todoItems, todoSections } from './todo';

const card = (id: string, targetType?: string, targetId?: string) => ({ id, targetType, targetId });

describe('todoItems', () => {
  it('그 종류의 메모만 받은 순서대로 고른다', () => {
    const cards = [card('m1', 'place'), card('m2', 'product'), card('m3'), card('m4', 'place')];
    expect(todoItems(cards, 'place').map((i) => i.card.id)).toEqual(['m1', 'm4']);
    expect(todoItems(cards, 'product').map((i) => i.key)).toEqual(['m2']);
    expect(todoItems(cards, 'content')).toEqual([]);
  });

  it('같은 대상의 메모 여러 개는 한 줄이다', () => {
    const items = todoItems([card('m1', 'place', 't1'), card('m2', 'place', 't1'), card('m3', 'place')], 'place');
    expect(items.map((i) => [i.key, i.card.id, i.more])).toEqual([
      ['t1', 'm1', 1],
      ['m3', 'm3', 0],
    ]);
  });
});

describe('placeArea', () => {
  it('국내는 시·도로 나누고 시·군·구를 자리로 적는다', () => {
    expect(placeArea({ name: '마포구', parent: '서울특별시' })).toEqual({ area: '서울특별시', spot: '마포구' });
  });

  it('나라 밖은 도시로 나누고 그 안의 동네를 자리로 적는다', () => {
    expect(placeArea({ name: '일본 후쿠오카 텐진', parent: null })).toEqual({ area: '후쿠오카', spot: '텐진' });
    expect(placeArea({ name: '일본 후쿠오카', parent: null })).toEqual({ area: '후쿠오카', spot: null });
  });

  it('나눌 수 없는 지역 글은 그대로 한 지역이다', () => {
    expect(placeArea({ name: '제주', parent: null })).toEqual({ area: '제주', spot: null });
  });

  it('지역이 없으면 지역 모름이다', () => {
    expect(placeArea(null)).toEqual({ area: NO_AREA, spot: null });
    expect(placeArea({ name: ' ' })).toEqual({ area: NO_AREA, spot: null });
  });
});

describe('todoSections', () => {
  const items = todoItems(
    [card('a', 'place'), card('b', 'place'), card('c', 'place'), card('d', 'place'), card('e', 'place')],
    'place',
  );
  const area: Record<string, string> = { a: '서울특별시', b: '후쿠오카', c: NO_AREA, d: '후쿠오카', e: '후쿠오카' };

  it('남은 것을 지역으로 나눈다: 많은 지역부터, 지역 모름은 맨 뒤', () => {
    const { left, done } = todoSections(items, (key) => key === 'e', (c) => area[c.id]);
    expect(left.map((s) => [s.name, s.items.map((i) => i.key)])).toEqual([
      ['후쿠오카', ['b', 'd']],
      ['서울특별시', ['a']],
      [NO_AREA, ['c']],
    ]);
    expect(done.map((i) => i.key)).toEqual(['e']);
  });

  it('지역으로 나누지 않으면 이름 없는 구획 하나다', () => {
    expect(todoSections(items, () => false).left).toEqual([{ name: '', items }]);
    expect(todoSections(items, () => true).left).toEqual([]);
  });
});

describe('todoHeadline', () => {
  it('남은 것을 종류마다 적는다', () => {
    expect(
      todoHeadline([
        { kind: 'place', total: 10, done: 1 },
        { kind: 'product', total: 1, done: 0 },
        { kind: 'content', total: 0, done: 0 },
      ]),
    ).toBe('갈 곳 9곳 · 살 것 1개가 남았어요');
    expect(todoHeadline([{ kind: 'place', total: 2, done: 0 }])).toBe('갈 곳 2곳이 남았어요');
  });

  it('다 챙긴 종류는 적지 않고, 모두 챙겼으면 그렇게 말한다', () => {
    expect(
      todoHeadline([
        { kind: 'place', total: 2, done: 2 },
        { kind: 'content', total: 3, done: 1 },
      ]),
    ).toBe('볼 것 2개가 남았어요');
    expect(todoHeadline([{ kind: 'place', total: 2, done: 2 }])).toBe('모두 챙겼어요');
  });

  it('할 일이 없으면 빈 글이다', () => {
    expect(todoHeadline([{ kind: 'place', total: 0, done: 0 }])).toBe('');
    expect(todoHeadline([])).toBe('');
  });
});
