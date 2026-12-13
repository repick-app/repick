import { useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { features } from './features';

/** 정리 중인 자료가 있을 때 목록을 다시 읽는 간격 */
export const REFRESH_MS = 4000;

/**
 * 기능 ‘정리 결과 자동 갱신’(features.autoRefresh): 정리 중인 자료가 있는 동안, 화면이 보이는 내내 목록을 다시 읽는다.
 * 정리가 끝나면 화면을 나갔다 오지 않아도 카드가 정리된 모습으로 바뀐다. 정리 중인 자료가 없으면 아무것도 하지 않는다.
 */
export function useAutoRefresh(waiting: boolean, refresh: () => void) {
  useFocusEffect(
    useCallback(() => {
      if (!features.autoRefresh || !waiting) return;
      const timer = setInterval(refresh, REFRESH_MS);
      return () => clearInterval(timer);
    }, [waiting, refresh]),
  );
}
