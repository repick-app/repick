import { router } from 'expo-router';
import { features } from './features';

// 꺼내 보기(features.memoPeek)가 넘겨 볼 메모 목록과 처음 보일 자리. 여는 쪽이 정하고 화면(app/peek.tsx)이 들어올 때 한 번 읽는다.
let list: string[] = [];
let start = 0;

/**
 * 메모 하나를 연다.
 * 꺼내 보기가 켜져 있으면 around(같은 목록에 놓인 메모들, 보이는 순서)를 옆으로 넘겨 볼 수 있는 화면으로 열고,
 * 꺼져 있으면 자료 상세를 연다.
 */
export function openMemo(id: string, around: string[] = [id]) {
  if (!features.memoPeek) {
    router.push({ pathname: '/material/[id]', params: { id } });
    return;
  }
  list = around.includes(id) ? around : [id];
  start = list.indexOf(id);
  router.push('/peek');
}

export const peekList = () => ({ ids: list, start });
