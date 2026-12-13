import type { components } from '../api/schema';

/**
 * 네이버 지도 외부 열기. #17 조사(docs/research/naver-map-handoff.md)의 공식 경로만 쓴다:
 * 앱 URL Scheme `nmap://place`(lat·lng·name, 좌표 마커) / `nmap://search`(query, 검색 결과), 모두 appname 필수.
 * 업체 상세·웹 검색 URL은 만들지 않는다. 웹은 확보한 지도 링크, 없으면 네이버 지도 첫 화면(복사한 이름·주소를 붙여 넣는다).
 */
export type MapInfo = Pick<
  components['schemas']['MapInfo'],
  'kind' | 'url' | 'lat' | 'lng' | 'placeName' | 'address' | 'regionText'
>;

/** appname: Android application ID = iOS bundle ID(app.json) */
const APP_NAME = 'com.nebulaesthetic.repick';
export const WEB_MAP = 'https://map.naver.com/';

const join = (parts: (string | null | undefined)[], sep: string) => parts.filter((p) => p && p.trim()).join(sep);

/** 지도에서 찾을 말: 주소가 있으면 주소, 아니면 이름과 지역 */
export const searchQuery = (info: MapInfo) => info.address || join([info.placeName, info.regionText], ' ');

/** 확인된 지도 정보가 없는 장소를 찾을 검색 단서: 이름과 지역뿐이다(검색 결과가 그 장소라는 뜻은 아니다). */
export const searchClue = (name: string, region?: string | null): MapInfo => ({
  kind: 'search_clue',
  placeName: name,
  regionText: region ?? null,
  url: null,
  lat: null,
  lng: null,
  address: null,
});

/** app: 먼저 여는 주소, web: 대체 수단 ‘웹 지도’ */
export function mapLaunch(info: MapInfo): { app: string; web: string } {
  if (info.kind === 'map_link' && info.url) return { app: info.url, web: info.url };
  const appname = `appname=${APP_NAME}`;
  if (info.kind === 'coordinate' && info.lat != null && info.lng != null) {
    const name = info.placeName ? `&name=${encodeURIComponent(info.placeName)}` : '';
    return { app: `nmap://place?lat=${info.lat}&lng=${info.lng}${name}&${appname}`, web: WEB_MAP };
  }
  return { app: `nmap://search?query=${encodeURIComponent(searchQuery(info))}&${appname}`, web: WEB_MAP };
}

/** 이름·주소 복사. 주소가 없으면 있는 단서(이름·지역·좌표)만 */
export function copyText(info: MapInfo): string {
  const where = info.address || (info.kind === 'coordinate' && info.lat != null ? `${info.lat}, ${info.lng}` : info.regionText);
  return join([info.placeName, where], ' · ');
}
