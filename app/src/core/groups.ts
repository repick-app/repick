/**
 * 보관함 묶어 보기: 서버의 자료별 정리 값(/api/material-facets)으로 자료를 그룹으로 나눈다.
 * 화면·저장소를 모르는 계산만 둔다(보기 목록은 app/src/groupViews.ts, 그리기는 app/src/groupRows.tsx).
 */

/** 서버가 주는 자료별 정리 값 */
export type Facet = {
  id: string;
  kinds: string[];
  topics: string[];
  /** parent: 상위 지역(시·군·구의 시·도). 상위가 없으면 null */
  regions: { name: string; parent: string | null }[];
  source: string | null;
  targets: { id: string; name: string | null }[];
  bundles: { id: string; name: string }[];
};

export type Facets = { kindGroups: string[]; materials: Facet[] };

/** 자료 ID로 찾는 정리 값. kindGroups: 큰 종류 목록(서버 기능 ‘큰 종류’가 꺼져 있으면 비어 있다) */
export type FacetIndex = { kindGroups: string[]; byId: Map<string, Facet> };

export const indexFacets = (facets: Facets): FacetIndex => ({
  kindGroups: facets.kindGroups,
  byId: new Map(facets.materials.map((f) => [f.id, f])),
});

/** 묶을 자료 한 줄. 보관함 카드가 이 모양을 채운다. */
export type GroupCard = { id: string; region?: string; targetKind?: string };

/** 그룹 안의 작은 묶음(예: 서울특별시 안의 중구) */
export type Section<C> = { name: string; cards: C[] };

/** sections가 있으면 자료를 작은 묶음으로 나눠 보인다(cards는 그 그룹의 모든 자료다). */
export type Group<C> = { name: string; cards: C[]; note?: string; sections?: Section<C>[] };

// 나라 이름으로 시작하는 지역 글은 ‘나라 > 도시’로 읽는다(국내 지역은 서버가 시·도 > 시·군·구로 준다).
// shortcut: 서버가 나라·도시를 따로 주지 않아 낱말로 읽는다. 목록에 없는 나라는 글 전체가 한 지역이 된다.
const COUNTRIES = new Set([
  '일본', '미국', '중국', '대만', '홍콩', '태국', '베트남', '싱가포르', '필리핀', '인도네시아', '말레이시아',
  '프랑스', '영국', '이탈리아', '스페인', '독일', '스위스', '포르투갈', '캐나다', '호주', '뉴질랜드', '튀르키예',
]);

/** 지역 하나의 두 단계: [큰 지역, 그 안의 지역(없으면 null)] */
export function regionLevels(region: { name: string; parent?: string | null }): [string, string | null] {
  const name = region.name.trim();
  if (region.parent) return [region.parent, name];
  const words = name.split(/\s+/);
  return COUNTRIES.has(words[0]) && words[1] ? [words[0], words[1]] : [name, null];
}

// 큰 종류가 붙기 전에 정리된 자료는 자세한 종류의 낱말로 큰 종류를 고른다.
// shortcut: 낱말 규칙이라 틀릴 수 있다. 다시 정리되면 모델이 고른 큰 종류를 쓴다.
const KIND_HINTS: [string, RegExp][] = [
  ['술집·바', /술집|바$|바·|펍|이자카야|포차/],
  ['카페·디저트', /카페|디저트|베이커리|빵집/],
  ['음식점', /식당|레스토랑|라멘|맛집|요리|분식|음식/],
  ['숙소', /호텔|숙소|게스트하우스|리조트|펜션/],
  ['관광·명소', /명소|관광|전망|공원|박물관|미술관/],
  ['매장·쇼핑', /매장|상점|백화점|마트|쇼핑|드럭|편의점|기념품/],
  ['패션', /재킷|자켓|의류|옷|신발|아우터|가방|니트|코트|모자/],
  ['뷰티', /마스크팩|화장품|스킨|향수|립|세럼/],
  ['식품', /식품|과자|음료|간식/],
  ['생활·주방', /조리도구|주방|가구|그릇|냄비|생활/],
  ['가전·디지털', /가전|전자|디지털|카메라|노트북|휴대폰/],
  ['책·글', /책|기사|블로그/],
  ['영상·음악', /영상|채널|팟캐스트|음악|영화|드라마/],
  ['행사·공연', /행사|공연|전시|축제|콘서트/],
];

export const NO_REGION = '지역 없음';
export const NO_TARGET = '대상 없음';
export const OTHER_KIND = '그 밖의 종류';
export const NO_SOURCE = '출처 없음';
const LAST = new Set([NO_REGION, NO_TARGET, OTHER_KIND, NO_SOURCE]);

/** 이 자료가 들어갈 큰 종류들. 모델이 고른 큰 종류가 먼저이고, 없으면 자세한 종류의 낱말로 고른다. */
export function kindGroupsOf(kinds: string[], kindGroups: string[]): string[] {
  if (!kinds.length) return [NO_TARGET];
  const broad = kinds.filter((k) => kindGroups.includes(k));
  if (broad.length) return [...new Set(broad)];
  const hinted = new Set<string>();
  for (const kind of kinds) {
    const hint = kindHint(kind, kindGroups);
    if (hint) hinted.add(hint);
  }
  return hinted.size ? [...hinted] : [OTHER_KIND];
}

/** 자세한 종류 하나의 낱말로 고른 큰 종류(목록에 있는 것만). 못 고르면 undefined */
function kindHint(kind: string, kindGroups: string[]) {
  return KIND_HINTS.find(([name, re]) => kindGroups.includes(name) && re.test(kind))?.[0];
}

type Bucket<C> = { cards: C[]; subs: Map<string, C[]>; notes: Set<string> };

function put<C>(map: Map<string, Bucket<C>>, name: string, card: C, sub?: string | null, note?: string) {
  const bucket = map.get(name) ?? { cards: [], subs: new Map<string, C[]>(), notes: new Set<string>() };
  map.set(name, bucket);
  if (!bucket.cards.includes(card)) bucket.cards.push(card);
  const key = sub ?? '';
  const list = bucket.subs.get(key) ?? [];
  bucket.subs.set(key, list);
  if (!list.includes(card)) list.push(card);
  if (note) bucket.notes.add(note);
}

/** 자료가 많은 그룹부터, ‘없음’ 그룹은 맨 뒤. 그룹 안의 자료는 받은 순서(최근 저장순)를 지킨다. */
function finish<C>(map: Map<string, Bucket<C>>, sectioned: boolean): Group<C>[] {
  return [...map.entries()]
    .map(([name, b]): Group<C> => {
      const named = [...b.subs.entries()].filter(([sub]) => sub).sort((x, y) => y[1].length - x[1].length);
      const rest = b.subs.get('') ?? [];
      // 작은 묶음이 둘 이상일 때만 나눠 보인다. 하나뿐이면 이름만 그룹 아래에 적는다.
      if (sectioned && named.length + (rest.length ? 1 : 0) >= 2) {
        const sections = named.map(([sub, cards]) => ({ name: sub, cards }));
        if (rest.length) sections.push({ name: '그 밖', cards: rest });
        return { name, cards: b.cards, sections };
      }
      const note = sectioned ? named.map(([sub]) => sub).join(' · ') : [...b.notes].join(' · ');
      return { name, cards: b.cards, note: note || undefined };
    })
    .sort((a, b) => Number(LAST.has(a.name)) - Number(LAST.has(b.name)) || b.cards.length - a.cards.length);
}

/**
 * 지역으로 묶기: 큰 지역(시·도, 나라) 그룹 안을 그 안의 지역(시·군·구, 도시)으로 나눈다.
 * 한 자료가 여러 지역을 가지면 지역마다 들어간다. 정리 값이 없는 자료(정리 전)는 카드의 지역 글로 읽는다.
 */
export function groupByRegion<C extends GroupCard>(cards: C[], facets: FacetIndex): Group<C>[] {
  const map = new Map<string, Bucket<C>>();
  for (const card of cards) {
    const facet = facets.byId.get(card.id);
    const regions = facet ? facet.regions : card.region ? [{ name: card.region, parent: null }] : [];
    if (!regions.length) put(map, NO_REGION, card);
    for (const region of regions) {
      const [top, sub] = regionLevels(region);
      put(map, top, card, sub);
    }
  }
  return finish(map, true);
}

/** 종류로 묶기: 큰 종류 그룹. 그룹 아래에 그 안의 자세한 종류를 적는다. */
export function groupByKind<C extends GroupCard>(cards: C[], facets: FacetIndex): Group<C>[] {
  const map = new Map<string, Bucket<C>>();
  for (const card of cards) {
    const kinds = facets.byId.get(card.id)?.kinds ?? (card.targetKind ? [card.targetKind] : []);
    const detail = kinds.filter((k) => !facets.kindGroups.includes(k));
    const names = kindGroupsOf(kinds, facets.kindGroups);
    for (const name of names) {
      put(map, name, card);
      if (LAST.has(name)) continue;
      // 한 자료가 여러 큰 종류에 들어가면 자세한 종류는 낱말이 가리키는 그룹에만 적는다(‘라멘 체인’을 뷰티 아래에 적지 않는다).
      for (const k of detail) {
        const hint = kindHint(k, facets.kindGroups);
        if (hint ? hint === name : names.length === 1) map.get(name)!.notes.add(k);
      }
    }
  }
  return finish(map, false);
}

/** 출처로 묶기: 자료에서 읽은 작성자·채널, 없으면 링크의 사이트 주소. 둘 다 없으면 ‘출처 없음’. */
export function groupBySource<C extends GroupCard>(cards: C[], facets: FacetIndex): Group<C>[] {
  const map = new Map<string, Bucket<C>>();
  for (const card of cards) put(map, facets.byId.get(card.id)?.source?.trim() || NO_SOURCE, card);
  return finish(map, false);
}

/** 목록의 한 줄. target이 있으면 같은 대상의 자료 여러 개를 접은 줄이다(card는 그 가운데 맨 앞 자료, more는 나머지). */
export type Row<C> = { card: C; more: C[]; target?: { id: string; name: string | null } };

/**
 * 같은 대상에 연결된 자료가 이 목록에 둘 이상이면 한 줄로 접는다. 접은 줄은 그 가운데 맨 앞 자료의 자리에 둔다.
 * 자료에 대상이 여럿이면 첫 대상(먼저 나온 항목)으로 접는다. 정리 값이 없으면 접지 않는다.
 */
export function foldTargets<C extends GroupCard>(cards: C[], facets: FacetIndex | null): Row<C>[] {
  const target = (card: C) => facets?.byId.get(card.id)?.targets[0];
  const counts = new Map<string, number>();
  for (const card of cards) {
    const t = target(card);
    if (t) counts.set(t.id, (counts.get(t.id) ?? 0) + 1);
  }
  const rows: Row<C>[] = [];
  const folded = new Map<string, Row<C>>();
  for (const card of cards) {
    const t = target(card);
    if (!t || counts.get(t.id)! < 2) {
      rows.push({ card, more: [] });
      continue;
    }
    const row = folded.get(t.id);
    if (row) {
      row.more.push(card);
    } else {
      const first: Row<C> = { card, more: [], target: t };
      folded.set(t.id, first);
      rows.push(first);
    }
  }
  return rows;
}

/** 홈에서 한 번 눌러 거르는 칩 하나(종류·지역 그룹) */
export type BrowseChip<C> = { key: string; label: string; group: Group<C> };

/**
 * 홈의 거르기 칩: 자료가 둘 이상인 종류·지역 그룹을 자료가 많은 순으로 준다(‘없음’ 그룹은 뺀다).
 * 사용자가 따로 고르거나 만들지 않아도 자기 보관함에 많은 것부터 나온다. 정리 값이 없으면 칩도 없다.
 */
export function browseChips<C extends GroupCard>(cards: C[], facets: FacetIndex | null, limit = 8): BrowseChip<C>[] {
  if (!facets) return [];
  const kinds = facets.kindGroups.length ? groupByKind(cards, facets) : [];
  return [
    ...kinds.map((group) => ({ key: `kind:${group.name}`, label: group.name, group })),
    ...groupByRegion(cards, facets).map((group) => ({ key: `region:${group.name}`, label: group.name, group })),
  ]
    .filter((chip) => !LAST.has(chip.label) && chip.group.cards.length >= 2)
    .sort((a, b) => b.group.cards.length - a.group.cards.length)
    .slice(0, limit);
}
