import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useState } from 'react';
import { store } from './core/expo';
import { Chip } from './design';

// 끝낸 시각은 서버 API가 없어 이 기기에만 저장한다(대상의 진행 상태와 같은 방식, expo-secure-store).
const key = (id: string) => `bundle_finished_${id.replace(/[^A-Za-z0-9._-]/g, '')}`;

export async function readFinished(id: string): Promise<string | null> {
  try {
    return (await SecureStore.getItemAsync(key(id))) || null;
  } catch {
    return null;
  }
}

async function writeFinished(id: string, at: string | null) {
  try {
    if (at) await SecureStore.setItemAsync(key(id), at);
    else await SecureStore.deleteItemAsync(key(id));
  } catch {
    // 기기 저장에 실패해도 화면 상태는 유지한다.
  }
}

/**
 * 기능 ‘묶음 끝내기’(features.bundleFinish): 묶음마다 끝낸 시각(끝내지 않았으면 null).
 * 화면에 올 때마다 다시 읽는다(묶음 상세에서 끝내고 돌아온 묶음 탭에 바로 보인다).
 * 끝내도 묶음과 자료는 그대로다. ‘다시 열기’로 언제든 되돌린다.
 */
export function useFinished(ids: string[]) {
  const [at, setAt] = useState<Record<string, string | null>>({});
  const joined = ids.join(',');
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const list = joined ? joined.split(',') : [];
      void Promise.all(list.map(async (id) => [id, await readFinished(id)] as const)).then(
        (pairs) => current && setAt(Object.fromEntries(pairs)),
      );
      return () => {
        current = false;
      };
    }, [joined]),
  );
  function set(id: string, finished: boolean) {
    const next = finished ? new Date().toISOString() : null;
    setAt((m) => ({ ...m, [id]: next }));
    // 다 적은 뒤 알려, 묶음 제안을 읽는 곳(하단 탭의 점)이 끝낸 묶음을 빼고 다시 센다.
    void writeFinished(id, next).then(store.changed);
  }
  return { at, set };
}

/** 묶음 상세 머리 카드의 끝내기·다시 열기. ready: 남은 것이 없어 끝내기를 권할 때(강조한다) */
export function FinishAction({ finished, ready, onChange }: { finished: boolean; ready: boolean; onChange: (finished: boolean) => void }) {
  // key: 두 버튼이 같은 자리에서 바뀔 때 앞 버튼의 접근성 이름이 남지 않게 새로 그린다.
  if (finished) {
    return <Chip key="reopen" compact variant="add" label="다시 열기" onPress={() => onChange(false)} accessibilityLabel="끝낸 묶음 다시 열기" />;
  }
  return (
    <Chip
      key="finish"
      compact
      variant={ready ? 'selected' : 'add'}
      icon="check-16"
      label="이 묶음 끝내기"
      onPress={() => onChange(true)}
      accessibilityLabel="이 묶음 끝내기"
    />
  );
}
