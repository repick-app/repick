import { useEffect, useState } from 'react';
import { readFinished } from './bundleFinish';
import { store } from './core/expo';
import { features } from './features';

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
      void store.suggestions().then(async (list) => {
        if (!current || list === 'unavailable') return;
        // 묶음 탭 한마디(features.bundleBrief): 끝낸 묶음에 넣을 자료 제안은 묶음 탭에 보이지 않으므로 점에서도 뺀다.
        const hidden = features.bundleBrief && features.bundleFinish;
        const finished = hidden ? await Promise.all(list.additions.map((a) => readFinished(a.bundleId))) : [];
        if (!current) return;
        setHas(list.questions.some((q) => q.status === 'shown') || list.additions.some((_, i) => !finished[i]));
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
