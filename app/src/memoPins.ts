import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { togglePin } from './core/memoWall';

/**
 * 고정한 메모(features.memoHome). 서버에 고정 API가 없어 이 기기에만 적어 둔다(챙긴 표시·끝낸 묶음과 같은 방식).
 * 앱을 지우거나 다른 기기에서 로그인하면 보이지 않는다. 화면 여러 곳(메모 벽·보관함)이 같은 값을 함께 본다.
 */
const KEY = 'memo_pins';

let pins: string[] | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());

async function load() {
  if (pins) return;
  try {
    const parsed: unknown = JSON.parse((await SecureStore.getItemAsync(KEY)) ?? '[]');
    pins = Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    pins = [];
  }
  tell();
}

export type Pins = { pins: string[]; isPinned: (id: string) => boolean; toggle: (id: string) => void };

export function usePins(): Pins {
  const [, bump] = useState(0);
  useEffect(() => {
    const listener = () => bump((n) => n + 1);
    listeners.add(listener);
    void load();
    return () => {
      listeners.delete(listener);
    };
  }, []);
  const list = pins ?? [];
  return {
    pins: list,
    isPinned: (id) => list.includes(id),
    toggle: (id) => {
      pins = togglePin(list, id);
      tell();
      // 기기 저장에 실패해도 화면 상태는 유지한다.
      void SecureStore.setItemAsync(KEY, JSON.stringify(pins)).catch(() => {});
    },
  };
}
