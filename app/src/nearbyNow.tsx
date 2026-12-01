import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { useChecks } from './bundlePlan';
import { checkKey } from './core/bundlePlan';
import type { FacetIndex } from './core/groups';
import { areaOf, nearby, type Point, type Spot } from './core/nearby';
import type { Card } from './materials';
import { openMemo } from './peek';
import {
  askPlacePermission,
  herePoint,
  type PlacePermission,
  placePermission,
  pointsOf,
  readNearbyState,
  writeNearbyOff,
  writeNearbySeen,
} from './place';
import { TimelyBand } from './timely';

type Found = { permission: PlacePermission; here: Point | null; points: Record<string, Point>; seen: string | null; off: boolean };

/**
 * 기능 ‘근처에서 꺼내기’(features.nearbyNow): 맡겨 둔 곳 근처에 오면 메모 탭 맨 위 한 줄로 꺼낸다.
 * - ‘근처에 맡겨 둔 곳 3곳 · 텐진’: 누르면 가까운 곳부터 넘겨 본다. 가 본 곳은 꺼내지 않는다.
 * - 한 번 꺼내 본 지역은 다시 꺼내지 않는다. 다른 지역에 다녀오면(그곳의 것을 꺼내 보면) 다시 꺼낸다 — 사는 동네의 메모가 늘 떠 있지 않게.
 * - 위치는 앱을 쓰는 동안에만, 메모 탭이 보일 때 읽는다. 권한을 아직 묻지 않았으면 한 줄로 먼저 묻고(닫으면 다시 묻지 않는다),
 *   허용하지 않았으면 아무것도 보이지 않는다.
 * 가까운지는 메모의 지역(동네·구는 5km, 도시는 25km 안)으로 본다(core/nearby.ts). 가게의 정확한 자리가 아니다.
 */
export function NearbyNow({ cards, facets }: { cards: Card[]; facets: FacetIndex | null }) {
  const spots: Spot<Card>[] = cards.flatMap((card) => {
    if (card.targetType !== 'place') return [];
    const area = areaOf(facets?.byId.get(card.id)?.regions[0] ?? (card.region ? { name: card.region } : null));
    return area ? [{ card, area }] : [];
  });
  const checks = useChecks(spots.map((spot) => checkKey(spot.card)));
  const [found, setFound] = useState<Found | null>(null);
  const queries = [...new Set(spots.map((spot) => spot.area.query))].sort().join('\n');

  const look = useCallback(async (permission: PlacePermission) => {
    const state = await readNearbyState();
    if (permission !== 'granted' || !queries) return { permission, here: null, points: {}, ...state };
    const here = await herePoint();
    return { permission, here, points: here ? await pointsOf(queries.split('\n')) : {}, ...state };
  }, [queries]);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      void placePermission()
        .then(look)
        .then((next) => current && setFound(next));
      return () => {
        current = false;
      };
    }, [look]),
  );

  if (!found || !spots.length) return null;
  if (found.permission === 'ask') {
    if (found.off) return null;
    return (
      <TimelyBand
        icon="map-pin"
        text="근처에 오면 맡겨 둔 곳을 꺼내 드릴까요?"
        hint="누르면 위치 권한을 물어요"
        onPress={() => void askPlacePermission().then(look).then(setFound)}
        onClose={() => {
          writeNearbyOff();
          setFound({ ...found, off: true });
        }}
        closeLabel="근처에서 꺼내기 쓰지 않기"
      />
    );
  }
  if (found.permission !== 'granted' || !found.here) return null;
  const near = nearby(
    found.here,
    spots.filter((spot) => !checks.isDone(checkKey(spot.card))),
    (query) => found.points[query],
  );
  if (!near || near.label === found.seen) return null;
  // 같은 가게의 메모가 여럿이어도 곳의 수는 하나로 센다.
  const places = new Set(near.cards.map(checkKey)).size;
  return (
    <TimelyBand
      icon="map-pin"
      text={`근처에 맡겨 둔 곳 ${places}곳 · ${near.label}`}
      hint="가까운 곳부터 꺼내 봐요"
      onPress={() => {
        writeNearbySeen(near.label);
        setFound({ ...found, seen: near.label });
        openMemo(near.cards[0].id, near.cards.map((card) => card.id));
      }}
    />
  );
}
