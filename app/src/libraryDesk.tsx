import { useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { type ReactNode, useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { DeskSay, deskStyle } from './agentDesk';
import { type DeskGroup, freshIds, libraryHead, seenUntil } from './core/libraryDesk';
import { type Card, PROCESSING_BADGE } from './materials';
import { titleOf } from './memoWall';
import { Glow } from './motion';
import { colors, radius, space } from './ui';

const SEEN_KEY = 'library_seen_at';
/** 마지막으로 보관함을 본 때(ms). undefined: 아직 읽지 않았다 */
let seenAt: number | undefined;

async function readSeen(): Promise<number> {
  if (seenAt === undefined) {
    const stored = Number(await SecureStore.getItemAsync(SEEN_KEY).catch(() => null));
    // 처음 여는 보관함에서는 지금까지의 메모를 모두 본 것으로 한다(전부 새것으로 표시하지 않는다).
    seenAt = stored > 0 ? stored : Date.now();
    if (!(stored > 0)) writeSeen(seenAt);
  }
  return seenAt;
}

function writeSeen(at: number) {
  seenAt = at;
  void SecureStore.setItemAsync(SEEN_KEY, String(at)).catch(() => {});
}

const NONE = new Set<string>();

/**
 * 마지막으로 보관함을 본 뒤에 에이전트가 새로 넣어 둔 메모(맡긴 뒤 정리가 끝난 것).
 * 보관함을 보는 동안에는 표시가 그대로 있고, 보관함을 떠나면 본 것으로 적는다(이 기기에만 적는다).
 */
export function useFresh(cards: Card[], on: boolean): Set<string> {
  const [seen, setSeen] = useState<number | null>(null);
  const latest = useRef(cards);
  latest.current = cards;
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      let current = true;
      void readSeen().then((at) => current && setSeen(at));
      return () => {
        current = false;
        const working = latest.current.filter((card) => card.badge === PROCESSING_BADGE.processing).map((card) => Date.parse(card.savedAt));
        writeSeen(seenUntil(Date.now(), working));
      };
    }, [on]),
  );
  if (!on || seen === null) return NONE;
  return freshIds(
    cards.map((card) => ({ id: card.id, savedAt: card.savedAt, organized: !card.badge })),
    seen,
  );
}

/**
 * 기능 ‘보관함의 에이전트 자리’(features.libraryDesk): 보관함의 기준 칩 아래에 에이전트가 메모를 어디에 넣어 두었는지 한 줄로 말한다.
 * 메모 탭의 에이전트 자리와 같은 모습이다(agentDesk.tsx의 DeskSay). 새로 넣어 둔 것이 있으면 누를 수 있고, 누르면 그 카테고리가 골라진다.
 * 묶음별에서는 보이지 않는다(묶음은 내가 묶은 것이다. 에이전트의 제안은 그 자리의 띠가 말한다).
 * children: 같은 자리 안에 이어 놓을 것(추천과 승인, recommend.tsx). 있으면 한 줄이 없어도 자리를 그린다.
 */
export function LibraryDesk({
  axis,
  groups,
  cards,
  fresh,
  onJump,
  children,
}: {
  axis: 'kind' | 'region';
  groups: DeskGroup[];
  cards: Card[];
  fresh: Set<string>;
  onJump: (key: string) => void;
  children?: ReactNode;
}) {
  const working = cards.filter((card) => card.badge === PROCESSING_BADGE.processing).map(titleOf);
  const head = libraryHead(axis, groups, fresh, working, cards.length);
  if (!head && !children) return null;
  const jump = head?.jump;
  return (
    <View style={deskStyle}>
      {head && <DeskSay head={head} onPress={jump ? () => onJump(jump) : undefined} hint="새로 넣어 둔 카테고리를 봐요" />}
      {children}
    </View>
  );
}

/** 새로 넣어 둔 줄의 바탕: 줄의 첫 자식으로 넣는다(두 번 반짝이고 사라진다) */
export function FreshGlow() {
  return <Glow style={styles.glow} />;
}

const styles = StyleSheet.create({
  // 줄의 좌우 여백(목록 바탕의 안쪽 여백)까지 조금 넘어가 칠한다.
  glow: { left: -space.s8, right: -space.s8, backgroundColor: colors.statusInfoBg, borderRadius: radius.thumb },
});
