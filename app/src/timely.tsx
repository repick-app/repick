import { Pressable, StyleSheet, Text } from 'react-native';
import { dueLine, dueSoon } from './core/when';
import { Icon, type IconName } from './icons';
import type { Card } from './materials';
import { titleOf } from './memoWall';
import { openMemo } from './peek';
import { colors, radius, size, space, type } from './ui';

/**
 * 제때 꺼내 주기: 맡겨 두면 필요한 때에 에이전트가 먼저 꺼낸다. 찾으러 들어가지 않아도 메모 탭 맨 위 한 줄로 보인다.
 * - 때맞춰 꺼내기(features.dueSoon): 메모에 적힌 날짜가 사흘 안으로 다가오면 꺼낸다(이 파일의 DueSoon).
 * - 근처에서 꺼내기(features.nearbyNow): 맡겨 둔 곳 근처에 오면 꺼낸다(nearbyNow.tsx).
 * 앱 안의 한 줄이다(푸시 알림이 아니다). 누르면 그 메모들을 꺼내 보기로 연다.
 */

/** 꺼내 주는 한 줄: 까닭을 알리는 그림 · 글 · 화살표. onClose를 주면 화살표 자리에 닫기(×)가 온다(먼저 묻는 줄). */
export function TimelyBand({
  icon,
  text,
  hint,
  onPress,
  onClose,
  closeLabel,
}: {
  icon: IconName;
  text: string;
  hint?: string;
  onPress: () => void;
  onClose?: () => void;
  closeLabel?: string;
}) {
  return (
    <Pressable style={styles.band} onPress={onPress} accessibilityRole="button" accessibilityLabel={text} accessibilityHint={hint}>
      <Icon name={icon} color={colors.statusInfoText} size={size.iconSmall} />
      <Text style={[type.label, styles.text]} numberOfLines={1}>
        {text}
      </Text>
      {onClose ? (
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel={closeLabel ?? '닫기'} hitSlop={10}>
          <Icon name="x" color={colors.statusInfoText} size={size.icon14} />
        </Pressable>
      ) : (
        <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
      )}
    </Pressable>
  );
}

/**
 * 기능 ‘때맞춰 꺼내기’(features.dueSoon): 메모에 적힌 날짜(예약·마감·기간)가 사흘 안으로 다가오면 그 메모를 꺼낸다.
 * ‘내일이에요 · 르템플’처럼 가장 가까운 것 하나를 적고, 누르면 다가오는 메모를 가까운 날부터 넘겨 본다.
 * 날짜는 맡긴 글과 에이전트가 붙인 이름에서 읽는다(core/when.ts, 모델을 쓰지 않는다). 그날이 지나면 저절로 내려간다.
 */
export function DueSoon({ cards }: { cards: Card[] }) {
  const due = dueSoon(
    cards.map((card) => ({ id: card.id, text: [card.given, card.preview].filter(Boolean).join('\n'), savedAt: card.savedAt })),
    new Date(),
  );
  const first = due[0] && cards.find((card) => card.id === due[0].id);
  if (!first) return null;
  return (
    <TimelyBand
      icon="clock"
      text={dueLine(due[0], titleOf(first), due.length)}
      hint="날짜가 다가오는 메모를 꺼내 봐요"
      onPress={() => openMemo(first.id, due.map((d) => d.id))}
    />
  );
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
  text: { flex: 1, color: colors.statusInfoText },
});
