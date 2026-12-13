import { AgentMark } from './agentMark';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { PlanList, planOf, useChecks } from './bundlePlan';
import { checkKey } from './core/bundlePlan';
import { oldOnes, pickOld } from './core/resurface';
import { Icon } from './icons';
import type { Card } from './materials';
import { colors, size, space, type } from './ui';

/** 한 번에 다시 꺼내 보일 수 */
const SHOWN = 2;

/**
 * 기능 ‘다시 꺼내기’(features.resurface): 맡긴 지 일주일이 넘었는데 아직 표시하지 않은 곳·물건·볼거리를
 * 홈에서 두 개씩 다시 꺼내 보인다. 날이 바뀌면 다음 것으로 넘어가고 ‘다른 것 보기’로 바로 넘길 수도 있다.
 * 줄 앞의 ○를 누르면 가 본 것으로 표시하고(대상 상세·묶음과 같은 값) 다시 꺼내지 않는다. 줄을 누르면 자료를 연다.
 * 대상 종류를 아는 자료(장소·상품·콘텐츠)만 꺼낸다. 꺼낼 것이 없으면 보이지 않는다.
 */
/** 오늘 다시 꺼낼 자료와 그 표시. total: 꺼낼 수 있는 전체 수, next: 다른 것으로 넘기기 */
export function useResurface(cards: Card[]) {
  const [turn, setTurn] = useState(0);
  const actionable = cards.filter((c) => !c.badge && (c.targetType === 'place' || c.targetType === 'product' || c.targetType === 'content'));
  const checks = useChecks(actionable.map(checkKey));
  const eligible = oldOnes(
    actionable.map((card) => ({ id: card.id, savedAt: card.savedAt, key: checkKey(card), card })),
    checks.isDone,
    new Date(),
  );
  const picked = pickOld(eligible, new Date(), SHOWN, turn).map((item) => item.card);
  return { picked, total: eligible.length, more: eligible.length > SHOWN, next: () => setTurn((n) => n + 1), checks };
}

export function Resurface({ cards }: { cards: Card[] }) {
  const { picked, total, more, next, checks } = useResurface(cards);
  if (!picked.length) return null;
  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <AgentMark icon="spark" color={colors.statusInfoText} />
        <Text style={[type.heading, styles.primary, styles.flex]} accessibilityRole="header">
          다시 꺼내 봤어요
        </Text>
        {more && (
          <Pressable onPress={next} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.action]}>다른 것 보기</Text>
          </Pressable>
        )}
      </View>
      <Text style={[type.caption, styles.muted]}>
        맡긴 지 일주일이 넘었는데 아직 표시하지 않은 것이에요({total}개 중 {picked.length}개).
      </Text>
      <PlanList plan={planOf(picked, checks.isDone)} isDone={checks.isDone} onToggle={checks.toggle} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  block: { gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
});
