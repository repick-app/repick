import {
  browseChips,
  type Facet,
  foldTargets,
  groupByKind,
  groupByRegion,
  groupBySource,
  indexFacets,
  kindGroupsOf,
  regionLevels,
} from './groups';

const KINDS = ['음식점', '술집·바', '매장·쇼핑', '패션', '뷰티'];
const facet = (id: string, over: Partial<Facet> = {}): Facet => ({
  id,
  kinds: [],
  topics: [],
  regions: [],
  source: null,
  targets: [],
  bundles: [],
  ...over,
});
const cards = (...ids: string[]) => ids.map((id) => ({ id }));
const index = (...materials: Facet[]) => indexFacets({ kindGroups: KINDS, materials });
const shape = (groups: { name: string; cards: { id: string }[]; note?: string; sections?: { name: string; cards: { id: string }[] }[] }[]) =>
  groups.map((g) => ({
    name: g.name,
    ids: g.cards.map((c) => c.id).join(','),
    ...(g.note ? { note: g.note } : {}),
    ...(g.sections ? { sections: g.sections.map((s) => `${s.name}:${s.cards.map((c) => c.id).join(',')}`) } : {}),
  }));

test('지역은 시·도 > 시·군·구, 나라 > 도시 두 단계로 읽는다', () => {
  expect(regionLevels({ name: '중구', parent: '서울특별시' })).toEqual(['서울특별시', '중구']);
  expect(regionLevels({ name: '서울특별시', parent: null })).toEqual(['서울특별시', null]);
  expect(regionLevels({ name: '일본 후쿠오카 텐진', parent: null })).toEqual(['일본', '후쿠오카']);
  expect(regionLevels({ name: '일본', parent: null })).toEqual(['일본', null]);
  // 나라 목록에 없는 글은 나누지 않는다.
  expect(regionLevels({ name: '홍대 앞', parent: null })).toEqual(['홍대 앞', null]);
});

test('지역으로 묶으면 큰 지역 안을 작은 지역으로 나누고 지역 없는 자료는 맨 뒤에 둔다', () => {
  const groups = groupByRegion(
    cards('a', 'b', 'c', 'd', 'e', 'f'),
    index(
      facet('a', { regions: [{ name: '중구', parent: '서울특별시' }] }),
      facet('b', { regions: [{ name: '마포구', parent: '서울특별시' }] }),
      facet('c', { regions: [{ name: '중구', parent: '서울특별시' }] }),
      facet('d', { regions: [{ name: '일본 후쿠오카', parent: null }] }),
      facet('e'),
      facet('f', { regions: [{ name: '일본 후쿠오카 텐진', parent: null }] }),
    ),
  );
  expect(shape(groups)).toEqual([
    { name: '서울특별시', ids: 'a,b,c', sections: ['중구:a,c', '마포구:b'] },
    // 작은 지역이 하나뿐이면 나누지 않고 이름만 적는다.
    { name: '일본', ids: 'd,f', note: '후쿠오카' },
    { name: '지역 없음', ids: 'e' },
  ]);
});

test('큰 지역만 있는 자료는 ‘그 밖’에 모으고, 여러 지역을 가진 자료는 지역마다 들어간다', () => {
  const groups = groupByRegion(
    cards('a', 'b', 'c'),
    index(
      facet('a', { regions: [{ name: '서울특별시', parent: null }] }),
      facet('b', { regions: [{ name: '중구', parent: '서울특별시' }, { name: '일본 오사카', parent: null }] }),
      // 한 자료의 두 항목이 같은 지역이면 한 번만 들어간다.
      facet('c', { regions: [{ name: '중구', parent: '서울특별시' }, { name: '중구', parent: '서울특별시' }] }),
    ),
  );
  expect(shape(groups)).toEqual([
    { name: '서울특별시', ids: 'a,b,c', sections: ['중구:b,c', '그 밖:a'] },
    { name: '일본', ids: 'b', note: '오사카' },
  ]);
});

test('정리 값이 없는 자료는 카드의 지역 글로 묶는다', () => {
  const groups = groupByRegion([{ id: 'a', region: '일본 후쿠오카' }, { id: 'b' }], index());
  expect(shape(groups)).toEqual([
    { name: '일본', ids: 'a', note: '후쿠오카' },
    { name: '지역 없음', ids: 'b' },
  ]);
});

test('큰 종류는 모델이 고른 값이 먼저이고, 없으면 자세한 종류의 낱말로 고른다', () => {
  expect(kindGroupsOf(['음식점', '타코야키 가게'], KINDS)).toEqual(['음식점']);
  expect(kindGroupsOf(['라멘 체인'], KINDS)).toEqual(['음식점']);
  expect(kindGroupsOf(['의류 매장'], KINDS)).toEqual(['매장·쇼핑']);
  expect(kindGroupsOf(['바·술집', '이자카야'], KINDS)).toEqual(['술집·바']);
  expect(kindGroupsOf(['커뮤니티'], KINDS)).toEqual(['그 밖의 종류']);
  expect(kindGroupsOf([], KINDS)).toEqual(['종류 없음']);
  // 큰 종류 목록에 없는 이름으로는 고르지 않는다.
  expect(kindGroupsOf(['조리도구'], KINDS)).toEqual(['그 밖의 종류']);
});

test('종류로 묶으면 큰 종류 그룹 아래에 자세한 종류를 적고 ‘없음’ 그룹은 맨 뒤에 둔다', () => {
  const groups = groupByKind(
    cards('a', 'b', 'c', 'd', 'e', 'f'),
    index(
      facet('a', { kinds: ['음식점', '타코야키 가게'] }),
      facet('b', { kinds: ['라멘집'] }),
      facet('c', { kinds: ['커뮤니티'] }),
      facet('d'),
      facet('e', { kinds: ['레더 재킷'] }),
      // 한 자료에 대상이 둘이면 큰 종류마다 들어가고, 자세한 종류는 자기 그룹 아래에만 적는다.
      facet('f', { kinds: ['라멘 체인', '마스크팩'] }),
    ),
  );
  expect(shape(groups)).toEqual([
    { name: '음식점', ids: 'a,b,f', note: '타코야키 가게 · 라멘집 · 라멘 체인' },
    { name: '패션', ids: 'e', note: '레더 재킷' },
    { name: '뷰티', ids: 'f', note: '마스크팩' },
    { name: '그 밖의 종류', ids: 'c' },
    { name: '종류 없음', ids: 'd' },
  ]);
});

test('출처로 묶으면 같은 작성자·채널·사이트끼리 모으고 출처 없는 자료는 맨 뒤에 둔다', () => {
  const groups = groupBySource(
    cards('a', 'b', 'c', 'd', 'e'),
    index(facet('a'), facet('b', { source: '네이버 블로그' }), facet('c', { source: 'youtube.com' }), facet('d', { source: '네이버 블로그' })),
  );
  expect(shape(groups)).toEqual([
    { name: '네이버 블로그', ids: 'b,d' },
    { name: 'youtube.com', ids: 'c' },
    // 정리 값이 없는 자료(e)도 ‘출처 없음’에 들어간다.
    { name: '출처 없음', ids: 'a,e' },
  ]);
});

test('같은 대상의 자료가 둘 이상이면 맨 앞 자료의 자리에 한 줄로 접는다', () => {
  const t = (id: string) => ({ id, name: `대상 ${id}` });
  const rows = foldTargets(
    cards('a', 'b', 'c', 'd', 'e'),
    index(
      facet('a', { targets: [t('x')] }),
      facet('b', { targets: [t('y')] }),
      // 대상이 여럿이면 첫 대상으로 접는다.
      facet('c', { targets: [t('x'), t('y')] }),
      facet('d'),
      facet('e', { targets: [t('x')] }),
    ),
  );
  expect(rows.map((r) => [r.card.id, r.more.map((c) => c.id).join(','), r.target?.name ?? null])).toEqual([
    ['a', 'c,e', '대상 x'],
    // 이 목록에 하나뿐인 대상은 접지 않는다.
    ['b', '', null],
    ['d', '', null],
  ]);
});

test('정리 값이 없으면 접지 않는다', () => {
  expect(foldTargets(cards('a', 'b'), null)).toEqual([
    { card: { id: 'a' }, more: [] },
    { card: { id: 'b' }, more: [] },
  ]);
});

test('홈의 거르기 칩은 자료가 둘 이상인 종류·지역 그룹을 많은 순으로 준다', () => {
  const chips = browseChips(
    cards('a', 'b', 'c', 'd', 'e'),
    index(
      facet('a', { kinds: ['음식점'], regions: [{ name: '일본 후쿠오카', parent: null }] }),
      facet('b', { kinds: ['라멘집'], regions: [{ name: '일본 오사카', parent: null }] }),
      facet('c', { kinds: ['음식점'], regions: [{ name: '일본 후쿠오카 텐진', parent: null }] }),
      facet('d', { kinds: ['레더 재킷'] }),
      facet('e'),
    ),
  );
  // 자료가 하나뿐인 그룹(패션)과 ‘없음’ 그룹(지역 없음·종류 없음)은 칩으로 내지 않는다. 같은 수면 종류가 먼저다.
  expect(chips.map((c) => `${c.key}=${c.group.cards.map((x) => x.id).join(',')}`)).toEqual(['kind:음식점=a,b,c', 'region:일본=a,b,c']);
  // 지역 칩의 그룹은 작은 지역으로 나뉜다.
  expect(chips[1].group.sections?.map((s) => s.name)).toEqual(['후쿠오카', '오사카']);
});

test('정리 값이 없으면 칩이 없고, 개수를 넘으면 자른다', () => {
  expect(browseChips(cards('a', 'b'), null)).toEqual([]);
  const many = index(
    facet('a', { kinds: ['음식점'], regions: [{ name: '일본 후쿠오카', parent: null }] }),
    facet('b', { kinds: ['음식점'], regions: [{ name: '일본 오사카', parent: null }] }),
  );
  expect(browseChips(cards('a', 'b'), many, 1).map((c) => c.key)).toEqual(['kind:음식점']);
});
