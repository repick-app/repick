/**
 * 묶음 방(features.talkBundles·talkBundleRoom)에 쓰는 계산. 화면·저장소를 모른다.
 * 묶음은 목적 하나를 두고 에이전트와 이어 가는 대화방이다. 묶음 탭은 방 목록이고, 방마다 에이전트의 마지막 말이 한 줄 보인다.
 */
import { type PlanKind, progressText } from './bundlePlan';

/** 방 하나의 지금 상태 */
export type Room = {
  /** 담긴 자료 수 */
  materials: number;
  /** 챙길 것(같은 대상의 자료는 하나)과 그중 챙긴 것 */
  total: number;
  done: number;
  kind: PlanKind;
  /** 아직 챙기지 않은 것의 이름(앞의 것부터) */
  left: string[];
  /** 담긴 자료 이름 몇 개(최근 저장순) */
  names: string[];
  /** 에이전트가 넣을 만하다고 본 새 자료 수(답하지 않은 것) */
  additions: number;
  finished: boolean;
};

/** tone — info: 답을 기다리는 말, plain: 지금 상태, muted: 조용한 말(빈 방·끝낸 방) */
export type RoomLine = { text: string; tone: 'info' | 'plain' | 'muted' };

/**
 * 방 목록에 보이는 에이전트의 마지막 말. 답을 기다리는 말이 먼저다:
 * 끝낸 방 → 넣을 만한 새 자료 → 빈 방 → 다 챙겼다 → 어디까지 챙겼고 다음은 무엇인지 → 담긴 자료 이름
 */
export function roomLine(room: Room): RoomLine {
  const progress = progressText(room, room.kind);
  if (room.finished) return { text: progress ? `끝냈어요 · ${progress}` : '끝낸 묶음이에요', tone: 'muted' };
  if (room.additions > 0) return { text: `넣을 만한 새 자료 ${room.additions}개가 있어요. 살펴보실래요?`, tone: 'info' };
  if (!room.materials) return { text: '아직 담은 것이 없어요. 들어와서 담아 보세요', tone: 'muted' };
  if (room.total > 0 && room.done >= room.total) return { text: `${progress}. 끝내셔도 돼요`, tone: 'info' };
  if (room.done > 0) return { text: room.left.length ? `${progress}. 다음은 ${room.left[0]}` : progress, tone: 'plain' };
  return { text: room.names.length ? room.names.join(' · ') : `자료 ${room.materials}개를 모아 두었어요`, tone: 'plain' };
}

/** 방에서 챙긴 표시를 바꿨을 때 내 말풍선에 놓을 말. doneWord: ‘가 봤어요’·‘샀어요’ 같은 말 */
export const checkSaid = (name: string, doneWord: string, checked: boolean) => (checked ? `‘${name}’ ${doneWord}` : `‘${name}’ 아직이에요`);

/**
 * 챙긴 표시를 바꿨을 때 에이전트의 답. total·done은 바꾼 뒤의 수, next는 그 뒤에 남은 것 가운데 맨 앞의 이름.
 * 다 챙겼으면 끝내도 된다고 말한다.
 */
export function checkReply(p: { total: number; done: number; kind: PlanKind; checked: boolean; next?: string }): string {
  const progress = progressText(p, p.kind);
  if (!p.checked) return `다시 남겨 두었어요.${progress ? ` ${progress}.` : ''}`;
  if (p.done >= p.total) return `표시해 두었어요. ${progress}. 남은 것이 없으니 끝내셔도 돼요.`;
  return `표시해 두었어요. ${progress}.${p.next ? ` 다음은 ‘${p.next}’ 어때요?` : ''}`;
}
