import { copyText, mapLaunch, searchClue, WEB_MAP } from './naverMap';

// #17 조사의 공식 경로만: nmap://place(lat·lng·name), nmap://search(query), 모두 appname. 웹은 확보한 링크나 네이버 지도 첫 화면.
const base = { placeName: '오름결 카페', address: null, regionText: '제주', url: null, lat: null, lng: null };

test('a confirmed map link opens the link itself, in the app and on the web', () => {
  const link = { ...base, kind: 'map_link' as const, url: 'https://naver.me/abc' };
  expect(mapLaunch(link)).toEqual({ app: 'https://naver.me/abc', web: 'https://naver.me/abc' });
});

test('a coordinate shows a marker with the official place scheme', () => {
  const point = { ...base, kind: 'coordinate' as const, lat: 33.4625, lng: 126.3093 };
  expect(mapLaunch(point)).toEqual({
    app: 'nmap://place?lat=33.4625&lng=126.3093&name=%EC%98%A4%EB%A6%84%EA%B2%B0%20%EC%B9%B4%ED%8E%98&appname=com.nebulaesthetic.repick',
    web: WEB_MAP,
  });
});

test('a search clue searches the address when known, otherwise the name and region', () => {
  const named = { ...base, kind: 'search_clue' as const };
  expect(mapLaunch(named).app).toBe(
    'nmap://search?query=%EC%98%A4%EB%A6%84%EA%B2%B0%20%EC%B9%B4%ED%8E%98%20%EC%A0%9C%EC%A3%BC&appname=com.nebulaesthetic.repick',
  );
  expect(mapLaunch(named).web).toBe('https://map.naver.com/');
  const addressed = { ...named, address: '애월해안로 1' };
  expect(mapLaunch(addressed).app).toBe(
    'nmap://search?query=%EC%95%A0%EC%9B%94%ED%95%B4%EC%95%88%EB%A1%9C%201&appname=com.nebulaesthetic.repick',
  );
});

test('a place without map info is searched by its name and region', () => {
  expect(mapLaunch(searchClue('오름결 카페', '제주')).app).toBe(
    'nmap://search?query=%EC%98%A4%EB%A6%84%EA%B2%B0%20%EC%B9%B4%ED%8E%98%20%EC%A0%9C%EC%A3%BC&appname=com.nebulaesthetic.repick',
  );
  expect(mapLaunch(searchClue('오름결 카페')).app).toBe(
    'nmap://search?query=%EC%98%A4%EB%A6%84%EA%B2%B0%20%EC%B9%B4%ED%8E%98&appname=com.nebulaesthetic.repick',
  );
  expect(copyText(searchClue('오름결 카페', undefined))).toBe('오름결 카페');
});

test('copy takes the name and address, or only the clues there are', () => {
  expect(copyText({ ...base, kind: 'search_clue', address: '제주 애월해안로 1' })).toBe('오름결 카페 · 제주 애월해안로 1');
  expect(copyText({ ...base, kind: 'search_clue' })).toBe('오름결 카페 · 제주');
  expect(copyText({ ...base, kind: 'coordinate', placeName: null, regionText: null, lat: 33.5, lng: 126.5 })).toBe('33.5, 126.5');
});
