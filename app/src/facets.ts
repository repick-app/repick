import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { store } from './core/expo';
import { type FacetIndex, indexFacets } from './core/groups';
import { useFixture } from './fixture';

/**
 * 보관함 묶어 보기에 쓰는 자료별 정리 값. 화면에 올 때와 자료가 바뀔 때 다시 읽는다.
 * 못 읽었거나 서버 기능(material-facets)이 꺼져 있으면 null이고, 화면은 예전 방식으로 동작한다.
 * 디자인 확인 화면(고정 데이터)에서는 읽지 않는다.
 * version: 이 값이 바뀌면 다시 읽는다(예: 정리 중인 자료 수 — 정리가 끝난 자료의 값을 바로 받는다).
 */
export function useFacets(active: boolean, version: number = 0): FacetIndex | null {
  const fixture = useFixture();
  const [facets, setFacets] = useState<FacetIndex | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (!active || fixture) return;
      let current = true;
      // 늦게 온 이전 응답이 새 응답을 덮지 않게 마지막 요청만 반영한다.
      let latest = 0;
      const load = () => {
        const request = ++latest;
        void store.materialFacets().then((result) => {
          // 잠깐 못 읽었을 때는 마지막으로 읽은 값을 그대로 쓴다.
          if (current && request === latest && result !== 'unavailable') setFacets(indexFacets(result));
        });
      };
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [active, fixture, version]),
  );
  return fixture ? null : facets;
}
