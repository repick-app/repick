/**
 * 근처에서 꺼내기(features.nearbyNow)에 쓰는 계산. 화면·기기 위치·저장소를 모른다.
 * 맡겨 둔 곳의 지역(‘서울특별시 마포구’ · ‘일본 후쿠오카 텐진’)이 지금 있는 곳에서 가까운지 본다.
 */
import { regionLevels } from './groups';

export type Point = { lat: number; lon: number };

/** 두 곳 사이의 거리(km). 지구를 공으로 본다. */
export function distanceKm(a: Point, b: Point): number {
  const rad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 맡겨 둔 곳의 지역 하나.
 * query: 지도에서 그 지역의 자리를 찾을 말, label: 띠에 적을 이름, fine: 동네·구 수준인가(아니면 도시 수준)
 */
export type Area = { query: string; label: string; fine: boolean };

/**
 * 메모의 지역을 찾을 수 있는 모양으로 바꾼다.
 * 국내는 ‘시·도 + 시·군·구’(동네 수준), 나라 밖은 ‘나라 도시 동네’면 동네 수준, ‘나라 도시’면 도시 수준이다.
 */
export function areaOf(region?: { name: string; parent?: string | null } | null): Area | null {
  const name = region?.name.trim();
  if (!region || !name) return null;
  if (region.parent) return { query: `${region.parent} ${name}`, label: name, fine: true };
  const [, city] = regionLevels(region);
  const spot = name.split(/\s+/).slice(2).join(' ');
  if (city && spot) return { query: name, label: spot, fine: true };
  return { query: name, label: city ?? name, fine: false };
}

/** 이 거리 안이면 근처다(km). 지역의 가운데까지의 거리라 넉넉하게 잡는다. */
export const NEAR_KM = { fine: 5, coarse: 25 };

export type Spot<C> = { card: C; area: Area };

/**
 * 지금 있는 곳 근처에 맡겨 둔 메모. 동네 수준으로 가까운 것이 앞, 그다음이 같은 도시의 것이고 각각 가까운 순서다.
 * label은 가장 가까운 동네(없으면 도시)의 이름이다. 자리를 아직 모르는 지역(pointOf가 없다고 한 것)은 빼고 본다.
 */
export function nearby<C>(here: Point, spots: Spot<C>[], pointOf: (query: string) => Point | null | undefined): { cards: C[]; label: string } | null {
  const near = spots
    .map((spot) => {
      const point = pointOf(spot.area.query);
      return point ? { ...spot, km: distanceKm(here, point) } : null;
    })
    .filter((s): s is Spot<C> & { km: number } => !!s && s.km <= (s.area.fine ? NEAR_KM.fine : NEAR_KM.coarse))
    .sort((a, b) => Number(b.area.fine) - Number(a.area.fine) || a.km - b.km);
  return near.length ? { cards: near.map((s) => s.card), label: near[0].area.label } : null;
}
