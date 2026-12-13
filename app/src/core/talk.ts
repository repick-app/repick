/**
 * 대화 홈(features.talkHome)에 쓰는 계산. 화면·저장소를 모른다.
 * 홈을 에이전트와 주고받는 대화 한 줄기로 그린다: 내가 맡긴 것(오른쪽) ↔ 에이전트가 한 일(왼쪽)이 시간순으로 쌓인다.
 * 대화는 따로 저장하지 않는다. 맡긴 자료 목록에서 다시 만들고, 물어본 것(찾기)만 앱을 쓰는 동안 기억한다.
 */

/** 맡긴 자료의 지금 상태(에이전트가 그 자료에 대해 할 말을 정한다) */
export type ReplyState = 'done' | 'processing' | 'waiting' | 'problem' | 'sending' | 'device';

/** 에이전트가 자료 하나에 답하는 말 */
export const REPLY: Record<ReplyState, string> = {
  done: '정리해 두었어요',
  processing: '맡았어요. 정리하고 있어요',
  waiting: '맡았어요. 정리할 차례를 기다리고 있어요',
  problem: '정리하지 못했어요. 눌러서 확인해 주세요',
  sending: '맡았어요. 서버로 보내고 있어요',
  device: '기기에 두었어요. 연결되면 보낼게요',
};

export type Turn<M, E> =
  | { type: 'day'; key: string; label: string }
  | { type: 'material'; key: string; material: M }
  | { type: 'event'; key: string; event: E };

/**
 * 대화에 놓을 차례: 최근에 맡긴 자료 limit개와 그 사이에 있었던 일(물어본 것)을 시간순(오래된 것이 위)으로 놓고,
 * 날이 바뀌는 곳에 날짜 줄을 넣는다. dayOf: 시각 → 날짜 묶음 이름(오늘·어제·이번 주 …)
 */
export function threadOf<M extends { id: string; savedAt: string }, E extends { key: string; at: number }>(
  materials: M[],
  events: E[],
  limit: number,
  dayOf: (at: number) => string,
): Turn<M, E>[] {
  const recent = [...materials].sort((a, b) => Date.parse(a.savedAt) - Date.parse(b.savedAt)).slice(-limit);
  const items = [
    ...recent.map((material) => ({ at: Date.parse(material.savedAt), material, event: undefined as E | undefined })),
    ...events.map((event) => ({ at: event.at, material: undefined as M | undefined, event })),
  ].sort((a, b) => a.at - b.at);
  const turns: Turn<M, E>[] = [];
  let day = '';
  for (const item of items) {
    const label = dayOf(item.at);
    if (label !== day) {
      day = label;
      turns.push({ type: 'day', key: `day:${label}:${item.at}`, label });
    }
    if (item.material) turns.push({ type: 'material', key: item.material.id, material: item.material });
    else if (item.event) turns.push({ type: 'event', key: item.event.key, event: item.event });
  }
  return turns;
}
