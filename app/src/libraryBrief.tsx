import { AgentMark } from './agentMark';
import { AgentSay } from './agentSay';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { type FacetIndex, type Group, NO_REGION, NO_SOURCE, NO_TARGET } from './core/groups';
import { libraryBriefText } from './core/libraryBrief';
import { features } from './features';
import { Icon } from './icons';
import { type Card, PROCESSING_BADGE } from './materials';
import { colors, size, space, type } from './ui';

const NONE = new Set([NO_REGION, NO_TARGET, NO_SOURCE]);

/**
 * 기능 ‘보관함 한마디’(features.libraryBrief): 보관함 머리에서 에이전트가 맡은 자료를 어떻게 나눠 두었는지 말한다
 * (‘자료 17개를 종류 6가지로 나눠 두었어요. 1개는 종류를 정하지 못했어요.’).
 * 아직 어느 묶음에도 없는 자료가 있으면 ‘묶음에 없는 자료 N개 골라 담기’로 그 자료만 모아 고르게 한다(보관함 → 묶음으로 잇는 길).
 */
export function LibraryBrief({
  cards,
  groups,
  view,
  facets,
  onPick,
}: {
  cards: Card[];
  /** 지금 보기의 그룹(날짜순 보기면 쓰지 않는다) */
  groups: Group<Card>[];
  view: string;
  /** 서버의 자료별 정리 값. 없으면 묶음에 없는 자료를 알 수 없어 그 줄을 보이지 않는다. */
  facets: FacetIndex | null;
  /** 묶음에 없는 자료만 모아 고르기 */
  onPick: (ids: string[]) => void;
}) {
  const grouped = view !== 'recent' && view !== 'purpose';
  const line = libraryBriefText({
    total: cards.length,
    view,
    groups: grouped ? groups.filter((g) => !NONE.has(g.name)).length : 0,
    processing: cards.filter((c) => c.badge === PROCESSING_BADGE.processing).length,
    unsorted: grouped ? (groups.find((g) => g.name === NO_TARGET)?.cards.length ?? 0) : 0,
  });
  // 서버에 있는 자료만 묶음에 담을 수 있다(정리 값이 있는 자료 = 서버에 있는 자료).
  const loose = facets ? cards.filter((c) => facets.byId.get(c.id)?.bundles.length === 0).map((c) => c.id) : [];
  if (!line) return null;
  const pick = loose.length > 0 && (
    <Pressable style={styles.link} onPress={() => onPick(loose)} accessibilityRole="button" hitSlop={8}>
      <Text style={[type.label, styles.action]}>묶음에 없는 자료 {loose.length}개 골라 담기</Text>
      <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
    </Pressable>
  );
  // 에이전트 말 통일(features.agentSay): 표시 + 굵은 한 문장 + 덧붙이는 말 + 이어서 할 일.
  if (features.agentSay) return <AgentSay text={line}>{pick}</AgentSay>;
  return (
    <View style={styles.brief}>
      <Text style={[type.body, styles.secondary]} accessibilityLiveRegion="polite">
        {line}
      </Text>
      {loose.length > 0 && (
        <Pressable style={styles.link} onPress={() => onPick(loose)} accessibilityRole="button" hitSlop={8}>
          <AgentMark small icon="spark-16" color={colors.actionPrimary} />
          <Text style={[type.label, styles.action]}>묶음에 없는 자료 {loose.length}개 골라 담기</Text>
          <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  brief: { gap: space.s6 },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.s4, alignSelf: 'flex-start' },
  secondary: { color: colors.textSecondary },
  action: { color: colors.actionPrimary },
});
