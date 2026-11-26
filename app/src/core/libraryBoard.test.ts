import { libraryHeadline, smartSpaces, weekCount } from './libraryBoard';

const NOW = new Date(2026, 10, 26, 12);
const daysAgo = (n: number) => new Date(2026, 10, 26 - n, 9).toISOString();

describe('smartSpaces', () => {
  const kinds = [
    { name: '음식점', ids: ['a', 'b', 'c', 'd', 'g'] },
    { name: '카페', ids: ['e', 'f', 'h'] },
  ];
  const regions = [
    { name: '후쿠오카', ids: ['a', 'b', 'e'] },
    { name: '오사카', ids: ['g'] },
    { name: '서울', ids: ['c', 'd', 'f', 'h'] },
  ];

  it('종류와 지역이 겹치는 것을 많이 든 순서로 고르고, 두 개 미만은 뺀다', () => {
    expect(smartSpaces(kinds, regions)).toEqual([
      { names: ['후쿠오카', '음식점'], ids: ['a', 'b'] },
      { names: ['서울', '음식점'], ids: ['c', 'd'] },
      { names: ['서울', '카페'], ids: ['f', 'h'] },
    ]);
  });

  it('담긴 메모가 앞의 것과 똑같으면 뺀다', () => {
    const same = smartSpaces(
      [{ name: '음식점', ids: ['a', 'b'] }],
      [
        { name: '후쿠오카', ids: ['a', 'b'] },
        { name: '일본', ids: ['a', 'b'] },
      ],
    );
    expect(same).toEqual([{ names: ['후쿠오카', '음식점'], ids: ['a', 'b'] }]);
  });

  it('limit개까지만 고른다', () => {
    expect(smartSpaces(kinds, regions, 2)).toHaveLength(2);
  });
});

describe('보관함 요약', () => {
  it('오늘을 포함해 지난 7일 동안 맡긴 수를 센다', () => {
    expect(weekCount([daysAgo(0), daysAgo(6), daysAgo(7), daysAgo(13)], NOW)).toBe(2);
  });

  it('몇 개를 맡고 있는지와 요즘 얼마나 맡겼는지 말한다', () => {
    expect(libraryHeadline(17, 11)).toEqual({ title: '메모 17개를 맡고 있어요', line: '지난 7일 동안 11개를 맡겼어요.' });
    expect(libraryHeadline(5, 0).line).toBe('지난 7일 동안은 새로 맡긴 것이 없어요.');
    expect(libraryHeadline(0, 0).title).toBe('아직 맡긴 메모가 없어요');
  });
});
