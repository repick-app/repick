import { useEffect, useState } from 'react';
import { store } from './core/expo';

/**
 * 묶음 탭 표시(features.separate): 답하지 않은 묶음 제안이 있는지. 묶음 제안은 묶음 탭에서만 보이므로
 * 다른 탭에 있을 때는 하단 탭의 점으로만 알린다. 자료·묶음이 바뀔 때마다 다시 읽는다.
 */
export function useBundleBadge(enabled: boolean) {
  const [has, setHas] = useState(false);
  useEffect(() => {
    if (!enabled) return;
    let current = true;
    const load = () => {
      void store.suggestions().then((list) => {
        if (!current || list === 'unavailable') return;
        setHas(list.questions.some((q) => q.status === 'shown') || list.additions.length > 0);
      });
    };
    load();
    const unsubscribe = store.subscribe(load);
    return () => {
      current = false;
      unsubscribe();
    };
  }, [enabled]);
  return enabled && has;
}
