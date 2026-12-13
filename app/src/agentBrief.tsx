import { AgentMark } from './agentMark';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type BriefCounts, briefText } from './core/brief';
import { Icon } from './icons';
import { type Card, dayGroup, PROCESSING_BADGE } from './materials';
import { colors, size, space, type } from './ui';

/** 자료 카드의 배지로 에이전트가 말할 수를 센다. 배지가 없으면 정리가 끝난 자료다. */
export function briefCounts(cards: Card[]): BriefCounts {
  const badge = (b: string | undefined) => cards.filter((c) => c.badge === b).length;
  const processing = badge(PROCESSING_BADGE.processing);
  const waiting = badge(PROCESSING_BADGE.waiting_budget);
  const problem = badge(PROCESSING_BADGE.problem);
  return {
    total: cards.length,
    today: cards.filter((c) => dayGroup(c.savedAt) === '오늘').length,
    processing,
    waiting,
    problem,
    // 서버 배지가 아닌 배지는 모두 기기에만 있는 자료다(보내는 중·기기에 보관 …).
    unsent: cards.filter((c) => c.badge).length - processing - waiting - problem,
  };
}

/**
 * 기능 ‘에이전트 한마디’(features.agentBrief): 홈 제목(‘무엇을 다시 찾을까요?’)과 앱 설명 두 줄 자리에
 * 에이전트가 지금 맡고 있는 것과 하고 있는 일을 말한다(‘자료 17개를 맡아 두고 있어요’ · ‘오늘 2개를 받았어요. 1개를 정리하고 있어요.’).
 * 아래 ‘내 정리 기준 · 배운 것’을 누르면 에이전트 화면(정리할 때 따르는 기준, 고친 것에서 배운 것)으로 간다.
 */
export function AgentBrief({ cards }: { cards: Card[] }) {
  const { title, line } = briefText(briefCounts(cards));
  return (
    <View style={styles.brief}>
      <Text style={[type.title, styles.primary]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[type.caption, styles.secondary]} accessibilityLiveRegion="polite">
        {line}
      </Text>
      <Pressable
        style={styles.link}
        onPress={() => router.navigate('/agent')}
        accessibilityRole="button"
        accessibilityLabel="에이전트의 정리 기준과 배운 것 보기"
        hitSlop={8}
      >
        <AgentMark small icon="spark-16" color={colors.actionPrimary} />
        <Text style={[type.label, styles.action]}>내 정리 기준 · 배운 것</Text>
        <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  brief: { gap: space.s6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.s4, alignSelf: 'flex-start', paddingTop: space.s2 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  action: { color: colors.actionPrimary },
});
