import { percent, shares } from './board';

describe('shares', () => {
  it('큰 무더기부터 max개를 보이고 어디에도 들지 않은 메모를 그 밖으로 합친다', () => {
    const heaps = [
      { name: '카페', ids: ['c'] },
      { name: '음식점', ids: ['a', 'b'] },
      { name: '숙소', ids: ['d'] },
      { name: '빈 것', ids: [] },
    ];
    expect(shares(heaps, ['a', 'b', 'c', 'd', 'e'], 2)).toEqual([
      { name: '음식점', ids: ['a', 'b'], rest: false },
      { name: '카페', ids: ['c'], rest: false },
      { name: '그 밖', ids: ['d', 'e'], rest: true },
    ]);
  });

  it('남는 메모가 없으면 그 밖을 만들지 않는다', () => {
    expect(shares([{ name: '음식점', ids: ['a'] }], ['a'])).toEqual([{ name: '음식점', ids: ['a'], rest: false }]);
  });

  it('비율은 반올림한 정수이고 전체가 없으면 0이다', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(2, 3)).toBe(67);
    expect(percent(1, 0)).toBe(0);
  });
});
