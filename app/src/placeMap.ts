import { setStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { Alert, Linking } from 'react-native';
import { store } from './core/expo';
import { copyText, mapLaunch, type MapInfo, searchClue } from './core/naverMap';

/** 지도에서 열 장소: 이름, 알면 지역과 연결된 대상 */
export type Place = { name: string; region?: string | null; targetId?: string | null };

/**
 * 장소를 네이버 지도에서 연다(features.placeMap의 ‘지도’ 칩, 묶음 상세 장소 줄의 ‘지도’).
 * 대상에 확인된 지도 정보가 있으면 그것으로, 없으면 이름과 지역으로 검색한다(대상 상세의 위치 카드와 같은 경로).
 * 앱을 열지 못하면 대상 상세로 가서 웹 지도·복사를 쓸 수 있게 하고, 대상이 없으면 이름을 복사하고 ‘웹 지도 열기’를 함께 알린다.
 */
export async function openPlaceMap(place: Place) {
  const map = place.targetId ? await store.targetMap(place.targetId).catch(() => 'unavailable' as const) : 'unavailable';
  const info: MapInfo = (map !== 'unavailable' && map.current) || searchClue(place.name, place.region);
  try {
    await Linking.openURL(mapLaunch(info).app);
  } catch {
    if (place.targetId) return router.push({ pathname: '/target/[id]', params: { id: place.targetId } });
    const copied = await setStringAsync(copyText(info)).catch(() => false);
    // 웹은 네이버 지도 첫 화면이다(검색 주소를 만들지 않는다, core/naverMap.ts). 복사한 이름을 붙여 넣어 찾는다.
    Alert.alert('네이버 지도 앱을 열지 못했어요', copied ? '이름을 복사했어요. 지도에서 붙여 넣어 찾아 주세요.' : undefined, [
      { text: '닫기', style: 'cancel' },
      { text: '웹 지도 열기', onPress: () => void Linking.openURL(mapLaunch(info).web).catch(() => {}) },
    ]);
  }
}
