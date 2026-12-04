import { freshCounts, freshIds, libraryHead, seenUntil } from './libraryDesk';

const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const seen = new Date(2026, 11, 3, 12).getTime();
const groups = [
  { key: '음식점', name: '음식점', ids: ['단보', '신신', '쿠쿠루'] },
  { key: '술집·바', name: '술집·바', ids: ['르템플'] },
  { key: '카페·디저트', name: '카페·디저트', ids: ['온기'] },
];

describe('seenUntil', () => {
  it('정리하는 중인 메모가 없으면 지금까지 본 것이다', () => {
    expect(seenUntil(1000, [])).toBe(1000);
  });

  it('정리하는 중인 메모가 있으면 그 메모를 맡긴 때 바로 앞까지만 본 것이다', () => {
    expect(seenUntil(1000, [700, 400])).toBe(399);
  });
});

describe('freshIds', () => {
  it('마지막으로 본 뒤에 맡겨 정리가 끝난 메모만 새것이다', () => {
    const items = [
      { id: '예전', savedAt: at(2), organized: true },
      { id: '새것', savedAt: at(4), organized: true },
      { id: '정리 중', savedAt: at(4), organized: false },
    ];
    expect([...freshIds(items, seen)]).toEqual(['새것']);
  });
});

describe('freshCounts', () => {
  it('새 메모가 든 카테고리만 센다', () => {
    expect([...freshCounts(groups, new Set(['단보', '신신', '르템플']))]).toEqual([
      ['음식점', 2],
      ['술집·바', 1],
    ]);
  });
});

describe('libraryHead', () => {
  it('메모가 없으면 없다', () => {
    expect(libraryHead('kind', [], new Set(), [], 0)).toBeNull();
  });

  it('정리하는 중인 메모를 먼저 말한다', () => {
    expect(libraryHead('kind', groups, new Set(['단보']), ['라멘 메모'], 6)).toEqual({
      title: '1개를 정리하고 있어요',
      detail: '라멘 메모',
      jump: null,
      working: true,
    });
    expect(libraryHead('kind', groups, new Set(), ['가', '나', '다'], 8)?.detail).toBe('가 · 나 외 1개');
  });

  it('새로 넣어 둔 메모가 있으면 어디에 넣었는지 말하고 많이 든 곳으로 보낸다', () => {
    expect(libraryHead('kind', groups, new Set(['르템플', '단보', '신신']), [], 5)).toEqual({
      title: '새 메모 3개를 넣어 두었어요',
      detail: '음식점 2 · 술집·바 1',
      jump: '음식점',
      working: false,
    });
  });

  it('한 메모가 두 카테고리에 들어도 메모는 한 번만 센다', () => {
    const both = [
      { key: '음식점', name: '음식점', ids: ['단보'] },
      { key: '술집·바', name: '술집·바', ids: ['단보'] },
    ];
    expect(libraryHead('kind', both, new Set(['단보']), [], 1)?.title).toBe('새 메모 1개를 넣어 두었어요');
  });

  it('새것이 없으면 어떻게 나눠 두었는지 말한다', () => {
    expect(libraryHead('kind', groups, new Set(), [], 5)).toEqual({ title: '메모 5개를 종류 3가지로 나눠 두었어요', detail: '', jump: null, working: false });
    expect(libraryHead('region', groups.slice(0, 2), new Set(), [], 5)?.title).toBe('메모 5개를 지역 2곳으로 나눠 두었어요');
  });

  it('종류·지역을 찾지 못해 모아 둔 칸은 가짓수로 세지 않는다', () => {
    const none = [...groups, { key: '종류 없음', name: '종류 없음', ids: ['메모'] }];
    expect(libraryHead('kind', none, new Set(), [], 6)?.title).toBe('메모 6개를 종류 3가지로 나눠 두었어요');
  });
});
