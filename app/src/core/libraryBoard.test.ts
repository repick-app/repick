import { libraryHeadline, smartSpaces, weekCounts } from './libraryBoard';

const NOW = new Date(2026, 10, 26, 12);
const daysAgo = (n: number) => new Date(2026, 10, 26 - n, 9).toISOString();

describe('smartSpaces', () => {
  const kinds = [
    { name: '음식점', ids: ['a', 'b', 'c', 'd', 'g'] },
    { name: '카페', ids: ['e', 'f'] },
  ];
  const narrow = [
    { name: '후쿠오카', ids: ['a', 'b', 'e'] },
    { name: '오사카', ids: ['g'] },
    { name: '서울', ids: ['c', 'd', 'f'] },
  ];
  const wide = [
    { name: '일본', ids: ['a', 'b', 'e', 'g'] },
    { name: '서울', ids: ['c', 'd', 'f'] },
  ];

  it('종류와 좁은 지역이 겹치는 것을 먼저 고른다(큰 지역과는 겹쳐 만들지 않는다)', () => {
    const spaces = smartSpaces(kinds, narrow, wide);
    expect(spaces.slice(0, 2)).toEqual([
      { names: ['후쿠오카', '음식점'], ids: ['a', 'b'] },
      { names: ['서울', '음식점'], ids: ['c', 'd'] },
    ]);
    expect(spaces.some((s) => s.names.join(' ') === '일본 음식점')).toBe(false);
  });

  it('모자라면 종류와 큰 지역 하나짜리로 채우고, 두 개 미만은 뺀다', () => {
    const names = smartSpaces(kinds, narrow, wide).map((s) => s.names.join(' '));
    expect(names).toEqual(['후쿠오카 음식점', '서울 음식점', '음식점', '일본', '서울', '카페']);
  });

  it('담긴 메모가 앞의 것과 똑같으면 뺀다', () => {
    const same = smartSpaces([{ name: '음식점', ids: ['a', 'b'] }], [{ name: '후쿠오카', ids: ['a', 'b'] }], [{ name: '일본', ids: ['a', 'b'] }]);
    expect(same).toEqual([{ names: ['후쿠오카', '음식점'], ids: ['a', 'b'] }]);
  });

  it('limit개까지만 고른다', () => {
    expect(smartSpaces(kinds, narrow, wide, 2)).toHaveLength(2);
  });
});

describe('보관함 요약', () => {
  it('지난 7일과 그 전 7일에 맡긴 수를 센다', () => {
    expect(weekCounts([daysAgo(0), daysAgo(6), daysAgo(7), daysAgo(13), daysAgo(14)], NOW)).toEqual({ week: 2, before: 2 });
  });

  it('수에 뜻을 붙여 말한다', () => {
    expect(libraryHeadline(17, 11, 6)).toEqual({ title: '메모 17개를 맡고 있어요', line: '지난 7일 동안 11개를 맡겼어요. 그 전 7일보다 5개 많아요.' });
    expect(libraryHeadline(17, 2, 6).line).toBe('지난 7일 동안 2개를 맡겼어요. 그 전 7일보다 4개 적어요.');
    expect(libraryHeadline(5, 3, 3).line).toBe('지난 7일 동안 3개를 맡겼어요. 그 전 7일과 같아요.');
    expect(libraryHeadline(5, 3, 0).line).toBe('지난 7일 동안 3개를 맡겼어요.');
    expect(libraryHeadline(5, 0, 2).line).toBe('지난 7일 동안은 새로 맡긴 것이 없어요.');
    expect(libraryHeadline(0, 0, 0).title).toBe('아직 맡긴 메모가 없어요');
  });
});
