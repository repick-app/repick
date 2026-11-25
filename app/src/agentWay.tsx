import { StyleSheet, Text, View } from 'react-native';
import { AgentSay } from './agentSay';
import { colors, radius, space, type } from './ui';

/**
 * 에이전트가 일하는 방식(AX 구조). 앱의 어느 화면에서든 에이전트는 이 다섯 가지대로 행동하고, 화면의 말도 여기에 맞춘다.
 * - 맡으면 알린다: 맡았어요 → 정리 중 → 방금 정리했어요(홈)
 * - 한 일은 까닭과 함께 말한다: 왜 그렇게 정리했는지(자료 상세의 근거), 왜 집었는지(종이 묶음·다시 찾기의 ‘정리한 값’)
 * - 확신이 없으면 묻는다: 확인할 내용·묶음 제안. 답하기 전에는 바꾸지 않는다(켜 둔 자동 담기만 예외)
 * - 한 일은 되돌릴 수 있다: 되돌리기·다시 열기·수정
 * - 고치면 배운다: 고친 분류와 내 정리 기준을 다음 정리에 따른다
 */
export const AGENT_WAYS: { title: string; detail: string }[] = [
  { title: '맡으면 알려요', detail: '맡은 것, 정리하는 중인 것, 방금 정리한 것을 홈에서 말해요.' },
  { title: '까닭을 함께 말해요', detail: '왜 그렇게 정리했는지, 왜 이 자료를 집었는지 자료마다 적어 둬요.' },
  { title: '헷갈리면 여쭤봐요', detail: '확신이 없으면 확인을 부탁드리고, 답하시기 전에는 바꾸지 않아요.' },
  { title: '되돌릴 수 있어요', detail: '제가 정리하거나 담은 것은 고치고, 빼고, 다시 열 수 있어요.' },
  { title: '고쳐 주시면 배워요', detail: '고친 분류와 적어 주신 정리 기준을 다음 정리부터 따라요.' },
];

/** 기능 ‘에이전트가 일하는 방식’(features.agentWay): 에이전트 화면 맨 위에 다섯 가지를 한 장에 보인다. */
export function AgentWays() {
  return (
    <View style={styles.card}>
      <Text style={[type.heading, styles.primary]} accessibilityRole="header">
        이렇게 일해요
      </Text>
      {AGENT_WAYS.map((way, i) => (
        <View key={way.title} style={styles.row}>
          <View style={styles.no}>
            <Text style={[type.label, styles.info]}>{i + 1}</Text>
          </View>
          <View style={styles.text}>
            <Text style={[type.bodyStrong, styles.primary]}>{way.title}</Text>
            <Text style={[type.caption, styles.secondary]}>{way.detail}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

/** 빈 화면에서 에이전트가 하는 말(다른 화면의 에이전트 말과 같은 모양). 화면 가운데쯤에 놓인다. */
export function AgentEmpty({ text }: { text: string }) {
  return (
    <View style={styles.empty}>
      <AgentSay text={text} />
    </View>
  );
}

const styles = StyleSheet.create({
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  info: { color: colors.statusInfoText },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s14, gap: space.s12 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s10 },
  no: {
    width: space.s24,
    height: space.s24,
    borderRadius: radius.pill,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  text: { flex: 1, gap: space.s2 },
  empty: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, padding: space.s14, marginTop: space.s24 },
});
