import { dateSections, filterCounts, filterMemos, memoBody, memoKicker, memoWeight, PIN_LIMIT, sortByName, splitPinned, togglePin, wallColumns } from './memoWall';

const memos = [
  { id: 'a', kind: 'text' as const, pending: false },
  { id: 'b', kind: 'link' as const, pending: true },
  { id: 'c', kind: 'image' as const, pending: false },
  { id: 'd', kind: 'text' as const, pending: false },
];

describe('togglePin', () => {
  it('고정하면 맨 앞에 두고, 다시 누르면 푼다', () => {
    expect(togglePin(['a'], 'b')).toEqual(['b', 'a']);
    expect(togglePin(['b', 'a'], 'a')).toEqual(['b']);
  });

  it('한도를 넘으면 가장 오래 전에 고정한 것부터 풀린다', () => {
    const full = Array.from({ length: PIN_LIMIT }, (_, i) => `p${i}`);
    const next = togglePin(full, 'new');
    expect(next).toHaveLength(PIN_LIMIT);
    expect(next[0]).toBe('new');
    expect(next).not.toContain(`p${PIN_LIMIT - 1}`);
  });
});

describe('splitPinned', () => {
  it('고정한 것은 고정한 순서로, 나머지는 받은 순서로 둔다', () => {
    const { pinned, others } = splitPinned(memos, ['d', 'a']);
    expect(pinned.map((m) => m.id)).toEqual(['d', 'a']);
    expect(others.map((m) => m.id)).toEqual(['b', 'c']);
  });

  it('지워진 자료의 고정은 버린다', () => {
    expect(splitPinned(memos, ['gone', 'c']).pinned.map((m) => m.id)).toEqual(['c']);
  });
});

describe('filterMemos · filterCounts', () => {
  it('형식·고정·정리 중으로 거른다', () => {
    expect(filterMemos(memos, 'text', []).map((m) => m.id)).toEqual(['a', 'd']);
    expect(filterMemos(memos, 'pinned', ['c']).map((m) => m.id)).toEqual(['c']);
    expect(filterMemos(memos, 'pending', []).map((m) => m.id)).toEqual(['b']);
    expect(filterMemos(memos, 'all', [])).toHaveLength(4);
  });

  it('칩마다 수를 센다', () => {
    expect(filterCounts(memos, ['a'])).toEqual({ all: 4, pinned: 1, text: 2, link: 1, image: 1, pending: 1 });
  });
});

describe('memoBody', () => {
  it('제목과 같은 첫 줄과 빈 줄을 뺀다', () => {
    expect(memoBody('다이치노 우동\n\n하카타역 지하, 줄 서서 먹는 곳', '다이치노 우동')).toBe('하카타역 지하, 줄 서서 먹는 곳');
  });

  it('제목과 다르면 맡긴 글을 그대로 보인다', () => {
    expect(memoBody('하카타역 지하 우동집', '다이치노 우동')).toBe('하카타역 지하 우동집');
  });

  it('제목뿐이거나 글이 없으면 비운다', () => {
    expect(memoBody('다이치노  우동', '다이치노 우동')).toBe('');
    expect(memoBody(undefined, '사진')).toBe('');
  });
});

describe('wallColumns', () => {
  it('받은 순서대로 그때 가장 짧은 줄에 놓는다', () => {
    const items = [
      { id: 'tall', w: 3 },
      { id: 's1', w: 2 },
      { id: 's2', w: 2 },
      { id: 's3', w: 2 },
    ];
    const columns = wallColumns(items, (item) => item.w);
    expect(columns.map((column) => column.map((item) => item.id))).toEqual([['tall', 's3'], ['s1', 's2']]);
  });

  it('사진이 있거나 글이 길면 더 높게 본다', () => {
    const base = { hasImage: false, title: '짧은 제목', body: '', tags: 0 };
    expect(memoWeight({ ...base, hasImage: true })).toBeGreaterThan(memoWeight(base));
    expect(memoWeight({ ...base, body: '한 줄\n두 줄\n세 줄' })).toBeGreaterThan(memoWeight(base));
  });
});

describe('dateSections · sortByName', () => {
  it('맡긴 때가 같은 것끼리 처음 나온 순서로 묶는다', () => {
    const items = [
      { id: 'a', day: '오늘' },
      { id: 'b', day: '오늘' },
      { id: 'c', day: '어제' },
      { id: 'd', day: '이번 달' },
    ];
    expect(dateSections(items, (item) => item.day).map((s) => [s.name, s.items.map((i) => i.id)])).toEqual([
      ['오늘', ['a', 'b']],
      ['어제', ['c']],
      ['이번 달', ['d']],
    ]);
  });

  it('이름순으로 놓는다', () => {
    expect(sortByName(['르템플', '온기', 'GU', '다이치노 우동'], (name) => name)).toEqual(['다이치노 우동', '르템플', '온기', 'GU'].sort((a, b) => a.localeCompare(b, 'ko')));
    expect(sortByName(['나', '가', '다'], (name) => name)).toEqual(['가', '나', '다']);
  });
});

describe('memoKicker', () => {
  it('에이전트가 본 종류를 적는다', () => {
    expect(memoKicker({ kind: 'text', targetType: 'place' })).toBe('📍 장소');
    expect(memoKicker({ kind: 'image', targetType: 'product' })).toBe('🛍️ 상품');
  });

  it('정리되지 않은 링크는 사이트를 적는다', () => {
    expect(memoKicker({ kind: 'link', given: 'https://www.example.com/a/b?c=1' })).toBe('🔗 example.com');
    expect(memoKicker({ kind: 'link' })).toBe('🔗 링크');
  });

  it('글 메모와 사진은 비운다', () => {
    expect(memoKicker({ kind: 'text' })).toBe('');
    expect(memoKicker({ kind: 'image', targetType: 'info' })).toBe('');
  });
});
