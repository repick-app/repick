import * as SecureStore from 'expo-secure-store';
import { createContext, useContext, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { dueLine, dueSoon } from './core/when';
import { Icon, type IconName } from './icons';
import type { Card } from './materials';
import { titleOf } from './memoWall';
import { Rise } from './motion';
import { openMemo } from './peek';
import { colors, radius, size, space, type } from './ui';

/**
 * 제때 꺼내 주기: 맡겨 두면 필요한 때에 에이전트가 먼저 꺼낸다. 찾으러 들어가지 않아도 메모 탭 맨 위 한 줄로 보인다.
 * - 때맞춰 꺼내기(features.dueSoon): 메모에 적힌 날짜가 사흘 안으로 다가오면 꺼낸다(이 파일의 DueSoon).
 * - 근처에서 꺼내기(features.nearbyNow): 맡겨 둔 곳 근처에 오면 꺼낸다(nearbyNow.tsx).
 * 앱 안의 한 줄이다(푸시 알림이 아니다). 누르면 그 메모들을 꺼내 보기로 연다.
 */

/** 에이전트 자리(features.agentDesk, agentDesk.tsx) 안에 놓였는가. 그 안에서는 띠가 바탕 없는 한 줄이 된다(자리의 바탕을 같이 쓴다). */
export const InDesk = createContext(false);

/**
 * 꺼내 주는 한 줄: 까닭을 알리는 그림 · 글 · 화살표. onClose를 주면 화살표 자리에 닫기(×)가 온다(먼저 묻는 줄).
 * warn이면 답을 기다리는 줄의 색으로 그린다(에이전트 자리의 ‘확인할 내용’).
 */
export function TimelyBand({
  icon,
  text,
  hint,
  onPress,
  onClose,
  closeLabel,
  warn,
}: {
  icon: IconName;
  text: string;
  hint?: string;
  onPress: () => void;
  onClose?: () => void;
  closeLabel?: string;
  warn?: boolean;
}) {
  const inDesk = useContext(InDesk);
  const color = warn ? colors.statusWarnText : colors.statusInfoText;
  const band = (
    <Pressable style={inDesk ? styles.row : styles.band} onPress={onPress} accessibilityRole="button" accessibilityLabel={text} accessibilityHint={hint}>
      <Icon name={icon} color={color} size={size.iconSmall} />
      <Text style={[type.label, styles.text, { color }]} numberOfLines={1}>
        {text}
      </Text>
      {onClose ? (
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel ?? '닫기'} hitSlop={10}>
          <Icon name="x" color={color} size={size.icon14} />
        </Pressable>
      ) : (
        <Icon name="chev-alt" color={color} size={size.icon14} />
      )}
    </Pressable>
  );
  // 에이전트 자리 안에서는 줄이 생길 때 떠오른다(에이전트가 방금 꺼내 놓았다는 것).
  return inDesk ? <Rise>{band}</Rise> : band;
}

/**
 * 기능 ‘때맞춰 꺼내기’(features.dueSoon): 메모에 적힌 날짜(예약·마감·기간)가 사흘 안으로 다가오면 그 메모를 꺼낸다.
 * ‘내일이에요 · 르템플’처럼 가장 가까운 것 하나를 적고, 누르면 다가오는 메모를 가까운 날부터 넘겨 본다.
 * 날짜는 맡긴 글과 에이전트가 붙인 이름에서 읽는다(core/when.ts, 모델을 쓰지 않는다). 그날이 지나면 저절로 내려간다.
 */
export function DueSoon({ cards }: { cards: Card[] }) {
  const due = dueOf(cards);
  if (!due) return null;
  return <TimelyBand icon="clock" text={due.text} hint="날짜가 다가오는 메모를 꺼내 봐요" onPress={due.open} />;
}

/**
 * 날짜가 다가오는 메모 가운데 가장 가까운 것의 한 줄과 여는 방법. 없으면 null(에이전트 자리가 한 가지만 고를 때도 쓴다).
 * closed: 닫은 알림(dueKey). 그 메모의 그 날짜로는 다시 꺼내지 않는다.
 */
export function dueOf(cards: Card[], closed: string[] = []): { text: string; key: string; open: () => void } | null {
  const due = dueSoon(
    cards.map((card) => ({ id: card.id, text: [card.given, card.preview].filter(Boolean).join('\n'), savedAt: card.savedAt })),
    new Date(),
  ).filter((d) => !closed.includes(dueKey(d)));
  const first = due[0] && cards.find((card) => card.id === due[0].id);
  if (!first) return null;
  return { text: dueLine(due[0], titleOf(first), due.length), key: dueKey(due[0]), open: () => openMemo(first.id, due.map((d) => d.id)) };
}

/** 닫은 날짜 알림을 가리키는 값: 메모와 그 날짜 */
const dueKey = (due: { id: string; date: Date }) => `${due.id}@${due.date.toISOString().slice(0, 10)}`;

const CLOSED_KEY = 'due_closed';
/** 기억해 두는 닫은 알림 수(이 기기의 작은 저장 칸이라 오래된 것부터 버린다) */
const CLOSED_LIMIT = 50;

/**
 * 에이전트 자리의 날짜 알림(바로 고르기, features.deskChoice): 가장 가까운 것 하나와 ‘꺼내 보기’·‘닫기’.
 * 닫은 것은 이 기기에 적어 두고 그 날짜로는 다시 꺼내지 않는다.
 */
export function useDue(cards: Card[]): { text: string; open: () => void; close: () => void } | null {
  const [closed, setClosed] = useState<string[]>([]);
  useEffect(() => {
    let current = true;
    void SecureStore.getItemAsync(CLOSED_KEY)
      .then((text) => {
        const parsed: unknown = JSON.parse(text ?? '[]');
        if (current && Array.isArray(parsed)) setClosed(parsed.filter((key): key is string => typeof key === 'string'));
      })
      .catch(() => {});
    return () => {
      current = false;
    };
  }, []);
  const due = dueOf(cards, closed);
  if (!due) return null;
  return {
    text: due.text,
    open: due.open,
    close: () => {
      const next = [...closed.filter((key) => key !== due.key), due.key].slice(-CLOSED_LIMIT);
      setClosed(next);
      void SecureStore.setItemAsync(CLOSED_KEY, JSON.stringify(next)).catch(() => {});
    },
  };
}

const styles = StyleSheet.create({
  band: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  // 에이전트 자리 안의 한 줄: 그림이 자리 첫 줄의 에이전트 표시(26) 가운데에 오고 글이 첫 줄의 글과 같은 자리에서 시작한다.
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s11, paddingLeft: space.s3 },
  text: { flex: 1 },
});
