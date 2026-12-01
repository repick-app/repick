import { areaOf, distanceKm, nearby } from './nearby';

const TENJIN = { lat: 33.5911, lon: 130.3987 };
const HAKATA = { lat: 33.5902, lon: 130.4207 };
const FUKUOKA = { lat: 33.5902, lon: 130.4017 };
const NAMBA = { lat: 34.6659, lon: 135.5013 };
const MAPO = { lat: 37.5638, lon: 126.9084 };

describe('distanceKm', () => {
  it('가까운 두 곳과 먼 두 곳의 거리를 잰다', () => {
    expect(distanceKm(TENJIN, TENJIN)).toBe(0);
    expect(distanceKm(TENJIN, HAKATA)).toBeGreaterThan(1.5);
    expect(distanceKm(TENJIN, HAKATA)).toBeLessThan(2.5);
    expect(Math.round(distanceKm(TENJIN, NAMBA))).toBeGreaterThan(450);
    expect(Math.round(distanceKm(TENJIN, NAMBA))).toBeLessThan(500);
  });
});

describe('areaOf', () => {
  it('국내는 시·도와 시·군·구로 찾고 시·군·구 이름으로 부른다', () => {
    expect(areaOf({ name: '마포구', parent: '서울특별시' })).toEqual({ query: '서울특별시 마포구', label: '마포구', fine: true });
  });

  it('나라 밖은 동네까지 있으면 동네, 없으면 도시다', () => {
    expect(areaOf({ name: '일본 후쿠오카 텐진' })).toEqual({ query: '일본 후쿠오카 텐진', label: '텐진', fine: true });
    expect(areaOf({ name: '일본 후쿠오카' })).toEqual({ query: '일본 후쿠오카', label: '후쿠오카', fine: false });
  });

  it('한 단계뿐인 지역은 도시 수준으로 본다', () => {
    expect(areaOf({ name: '서울특별시', parent: null })).toEqual({ query: '서울특별시', label: '서울특별시', fine: false });
  });

  it('지역이 없으면 없다', () => {
    expect(areaOf(null)).toBeNull();
    expect(areaOf({ name: '  ' })).toBeNull();
  });
});

describe('nearby', () => {
  const spot = (card: string, name: string, parent?: string) => ({ card, area: areaOf({ name, parent })! });
  const points: Record<string, typeof TENJIN> = {
    '일본 후쿠오카 텐진': TENJIN,
    '일본 후쿠오카 하카타': HAKATA,
    '일본 후쿠오카': FUKUOKA,
    '일본 오사카 난바': NAMBA,
    '서울특별시 마포구': MAPO,
  };
  const pointOf = (query: string) => points[query];
  const spots = [
    spot('신신라멘', '일본 후쿠오카'),
    spot('쿠쿠루', '일본 오사카 난바'),
    spot('다이치노 우동', '일본 후쿠오카 하카타'),
    spot('온기', '마포구', '서울특별시'),
    spot('라멘 단보', '일본 후쿠오카 텐진'),
  ];

  it('가까운 동네의 메모가 앞, 같은 도시의 메모가 뒤다', () => {
    expect(nearby(TENJIN, spots, pointOf)).toEqual({ cards: ['라멘 단보', '다이치노 우동', '신신라멘'], label: '텐진' });
    expect(nearby(HAKATA, spots, pointOf)?.label).toBe('하카타');
  });

  it('다른 도시에 있으면 그 도시의 것만 꺼낸다', () => {
    expect(nearby(MAPO, spots, pointOf)).toEqual({ cards: ['온기'], label: '마포구' });
    expect(nearby(NAMBA, spots, pointOf)).toEqual({ cards: ['쿠쿠루'], label: '난바' });
  });

  it('동네 수준으로 가까운 곳이 없으면 도시 이름으로 부른다', () => {
    const far = { lat: 33.66, lon: 130.44 };
    expect(nearby(far, spots, pointOf)).toEqual({ cards: ['신신라멘'], label: '후쿠오카' });
  });

  it('근처에 없거나 자리를 모르면 없다', () => {
    expect(nearby({ lat: 35.1796, lon: 129.0756 }, spots, pointOf)).toBeNull();
    expect(nearby(TENJIN, spots, () => null)).toBeNull();
  });
});
