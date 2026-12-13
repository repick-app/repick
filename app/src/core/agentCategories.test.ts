import { sproutWhy, sprouts } from './agentCategories';

describe('sprouts', () => {
  const memo = (id: string, ...kinds: string[]) => ({ id, kinds });
  const loose = { name: '그 밖의 종류', loose: true, memos: [memo('김치찌개', '레시피'), memo('된장국', '레시피'), memo('메모', '할 일')] };
  const food = {
    name: '음식점',
    loose: false,
    memos: [memo('단보', '라멘집'), memo('신신', '라멘집'), memo('다이치', '우동집'), memo('쿠쿠루', '타코야키 가게'), memo('테츠나베', '교자집'), memo('양식', '양식 레스토랑')],
  };

  it('맞는 카테고리가 없던 메모 가운데 같은 종류가 둘 이상이면 카테고리로 더한다', () => {
    expect(sprouts([loose], [], [])).toEqual([{ name: '레시피', ids: ['김치찌개', '된장국'] }]);
  });

  it('여섯 개 넘게 늘어난 카테고리는 그 안의 같은 종류로 나눈다', () => {
    expect(sprouts([food], [], [])).toEqual([{ name: '라멘집', ids: ['단보', '신신'], from: { name: '음식점', count: 6 } }]);
  });

  it('아직 많지 않은 카테고리는 나누지 않는다', () => {
    expect(sprouts([{ ...food, memos: food.memos.slice(0, 5) }], [], [])).toEqual([]);
  });

  it('카테고리의 절반을 넘는 종류는 같은 것이라 나누지 않는다', () => {
    const bars = { name: '술집·바', loose: false, memos: ['a', 'b', 'c', 'd'].map((id) => memo(id, '바·술집')).concat([memo('e', '이자카야'), memo('f', '이자카야')]) };
    expect(sprouts([bars], [], []).map((s) => s.name)).toEqual(['이자카야']);
  });

  it('이미 있는 이름과 거절했거나 되돌린 이름은 다시 꺼내지 않는다', () => {
    expect(sprouts([loose, food], ['레시피'], ['라멘 집'])).toEqual([]);
  });

  it('맞는 곳이 없던 것이 먼저다', () => {
    expect(sprouts([food, loose], [], []).map((s) => s.name)).toEqual(['레시피', '라멘집']);
  });
});

describe('sproutWhy', () => {
  it('늘어난 카테고리를 나누자는 까닭을 적는다', () => {
    expect(sproutWhy({ name: '라멘집', ids: ['a', 'b'], from: { name: '음식점', count: 8 } })).toBe('‘음식점’ 8개 가운데 2개가 ‘라멘집’이에요');
  });

  it('맞는 카테고리가 없던 메모를 모으자는 까닭을 적는다', () => {
    expect(sproutWhy({ name: '카페', ids: ['a', 'b', 'c'] })).toBe('맞는 카테고리가 없던 메모 3개가 ‘카페’예요');
  });
});
