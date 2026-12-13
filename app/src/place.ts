import { requireOptionalNativeModule } from 'expo';
import * as SecureStore from 'expo-secure-store';
import type { Point } from './core/nearby';

/**
 * 기기의 위치(근처에서 꺼내기, features.nearbyNow). expo-location을 감싼다.
 * - 앱을 쓰는 동안의 위치만 읽는다(백그라운드 위치·푸시를 쓰지 않는다). 읽은 위치는 서버로 보내지 않는다.
 * - 지역 이름의 자리는 기기의 지오코더(Android는 구글, iOS는 애플)에 지역 이름만 물어 찾고, 찾은 자리는 이 기기에 적어 둔다.
 * - 위치 모듈이 없는 예전 개발 빌드에서는 ‘unavailable’이다(앱은 그대로 돌고, 근처에서 꺼내기만 보이지 않는다).
 */

type Location = typeof import('expo-location');
let loaded: Location | null | undefined;

function location(): Location | null {
  if (loaded === undefined) {
    // 네이티브 모듈이 없는 빌드(위치 모듈을 넣기 전의 개발 빌드)에서는 expo-location을 불러오지 않는다.
    // 불러오면 모듈이 던지는데, Metro가 그 오류를 잡아 치명 오류로 알려 버려서(빨간 화면) try/catch로는 막지 못한다.
    try {
      loaded = requireOptionalNativeModule('ExpoLocation') ? (require('expo-location') as Location) : null;
    } catch {
      loaded = null;
    }
  }
  return loaded;
}

/** ask: 아직 묻지 않았다(물을 수 있다), denied: 허용하지 않았다, unavailable: 이 빌드·기기에서는 쓸 수 없다 */
export type PlacePermission = 'granted' | 'ask' | 'denied' | 'unavailable';

const permissionOf = (p: { granted: boolean; canAskAgain: boolean }): PlacePermission => (p.granted ? 'granted' : p.canAskAgain ? 'ask' : 'denied');

export async function placePermission(): Promise<PlacePermission> {
  const loc = location();
  if (!loc) return 'unavailable';
  try {
    return permissionOf(await loc.getForegroundPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

/** 위치 권한을 묻는다(OS의 창이 뜬다). */
export async function askPlacePermission(): Promise<PlacePermission> {
  const loc = location();
  if (!loc) return 'unavailable';
  try {
    return permissionOf(await loc.requestForegroundPermissionsAsync());
  } catch {
    return 'unavailable';
  }
}

/** 방금 알던 위치를 이만큼까지는 그대로 쓴다 */
const FRESH_MS = 10 * 60 * 1000;
/** 새로 재는 것을 이만큼씩만 기다린다 */
const WAIT_MS = 5000;

const pointOf = (o: { coords: { latitude: number; longitude: number } } | null): Point | null =>
  o ? { lat: o.coords.latitude, lon: o.coords.longitude } : null;

/** 지금 있는 곳. 권한이 없거나 알 수 없으면 null */
export async function herePoint(): Promise<Point | null> {
  const loc = location();
  if (!loc) return null;
  try {
    const last = pointOf(await loc.getLastKnownPositionAsync({ maxAge: FRESH_MS }));
    if (last) return last;
    // 와이파이·기지국으로 먼저 재고, 안 되면(기기의 ‘위치 정확도’가 꺼져 있으면) GPS로 잰다.
    // 기기 설정을 켜 달라는 창은 띄우지 않는다(mayShowUserSettingsDialog) — 꺼내 주려고 설정을 바꾸게 하지 않는다.
    for (const accuracy of [loc.Accuracy.Balanced, loc.Accuracy.High]) {
      const wait = new Promise<null>((resolve) => setTimeout(() => resolve(null), WAIT_MS));
      const now = loc.getCurrentPositionAsync({ accuracy, mayShowUserSettingsDialog: false }).catch(() => null);
      const point = pointOf(await Promise.race([now, wait]));
      if (point) return point;
    }
    return null;
  } catch {
    return null;
  }
}

const POINTS_KEY = 'nearby_points';
/** 이 기기에 적어 두는 자리 수(기기 저장 한 칸의 크기를 넘지 않게) */
const KEPT = 40;
/** 한 번에 새로 찾는 지역 수(지오코더를 몰아서 부르지 않는다) */
const ASK_AT_ONCE = 8;

let points: Record<string, [number, number]> | null = null;
/** 이번에 앱을 쓰는 동안 찾지 못한 지역(다시 묻지 않는다) */
const missing = new Set<string>();

async function readPoints() {
  if (points) return points;
  try {
    const parsed: unknown = JSON.parse((await SecureStore.getItemAsync(POINTS_KEY)) ?? '{}');
    points = parsed && typeof parsed === 'object' ? (parsed as Record<string, [number, number]>) : {};
  } catch {
    points = {};
  }
  return points;
}

/**
 * 지역 이름들의 자리. 적어 둔 것은 그대로 쓰고, 모르는 것만 지오코더에 묻는다(위치 권한이 있어야 한다).
 * 찾지 못한 지역은 결과에 없다.
 */
export async function pointsOf(queries: string[]): Promise<Record<string, Point>> {
  const loc = location();
  const known = await readPoints();
  let added = false;
  if (loc) {
    for (const query of [...new Set(queries)].filter((q) => !known[q] && !missing.has(q)).slice(0, ASK_AT_ONCE)) {
      try {
        const [hit] = await loc.geocodeAsync(query);
        if (hit) {
          // 소수 셋째 자리(100m쯤)면 지역의 가운데를 적기에 충분하다.
          known[query] = [Math.round(hit.latitude * 1000) / 1000, Math.round(hit.longitude * 1000) / 1000];
          added = true;
        } else missing.add(query);
      } catch {
        missing.add(query);
      }
    }
  }
  if (added) {
    const kept = Object.fromEntries(Object.entries(known).slice(-KEPT));
    points = kept;
    void SecureStore.setItemAsync(POINTS_KEY, JSON.stringify(kept)).catch(() => {});
  }
  return Object.fromEntries(queries.filter((q) => known[q]).map((q) => [q, { lat: known[q][0], lon: known[q][1] }]));
}

const SEEN_KEY = 'nearby_seen';
const OFF_KEY = 'nearby_off';

/** 마지막으로 꺼내 본 근처 지역의 이름, 묻는 줄을 닫았는지 */
export async function readNearbyState(): Promise<{ seen: string | null; off: boolean }> {
  try {
    const [seen, off] = await Promise.all([SecureStore.getItemAsync(SEEN_KEY), SecureStore.getItemAsync(OFF_KEY)]);
    return { seen: seen || null, off: off === '1' };
  } catch {
    return { seen: null, off: false };
  }
}

export const writeNearbySeen = (label: string) => void SecureStore.setItemAsync(SEEN_KEY, label).catch(() => {});
export const writeNearbyOff = () => void SecureStore.setItemAsync(OFF_KEY, '1').catch(() => {});
