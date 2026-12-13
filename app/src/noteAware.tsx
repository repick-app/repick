import { AgentMark } from './agentMark';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { askItems } from './askFind';
import { findAsk, parseAsk } from './core/ask';
import { knownIn } from './core/noteAware';
import { useFacets } from './facets';
import { Icon } from './icons';
import type { Card } from './materials';
import { colors, radius, size, space, type } from './ui';

/** 찾는 말로 볼 길이. 넘거나 여러 줄이면 맡길 메모로 보고 찾지 않는다. */
const ASK_MAX = 30;

/**
 * 기능 ‘맡길 때 알아보기’(features.noteAware): 홈의 적는 칸에 적는 동안 에이전트가 맡아 둔 것을 알아본다.
 * - 적은 글에 이미 맡아 둔 이름이 있으면 ‘이미 맡아 둔 이름이에요’로 알리고, 누르면 그 대상(없으면 그 자료)을 연다.
 * - 짧게 적은 말이 맡아 둔 자료와 맞으면 ‘맡아 둔 자료 N개가 맞아요 · 찾아보기’로 다시 찾기 화면을 연다
 *   (적는 칸 하나로 맡기기도 찾기도 한다).
 * 맞는 것이 없으면 아무것도 보이지 않는다. 맡기기는 그대로 할 수 있다(막지 않는다).
 */
export function NoteAware({ text, cards }: { text: string; cards: Card[] }) {
  const facets = useFacets(true);
  const typed = text.trim();
  if (typed.length < 2) return null;
  const [known] = knownIn(
    typed,
    cards.map((c) => ({ id: c.id, name: c.targets, targetId: c.targetId })),
  );
  if (known) {
    return (
      <Line
        text={`이미 맡아 둔 이름이에요: ${known.name} · 자료 ${known.count}개`}
        onPress={() =>
          known.targetId
            ? router.push({ pathname: '/target/[id]', params: { id: known.targetId } })
            : router.push({ pathname: '/material/[id]', params: { id: known.id } })
        }
      />
    );
  }
  if (typed.length > ASK_MAX || typed.includes('\n')) return null;
  const hits = findAsk(askItems(cards, facets), parseAsk(typed, new Date(), facets?.kindGroups ?? []), typed);
  if (!hits.length) return null;
  return (
    <Line
      text={`맡아 둔 자료 ${hits.length}개가 맞아요 · 찾아보기`}
      onPress={() => router.push({ pathname: '/search', params: { q: typed } })}
    />
  );
}

function Line({ text, onPress }: { text: string; onPress: () => void }) {
  return (
    <Pressable style={styles.line} onPress={onPress} accessibilityRole="button" hitSlop={6}>
      <AgentMark small icon="spark-16" color={colors.actionPrimary} />
      <Text style={[type.label, styles.action, styles.shrink]} numberOfLines={1}>
        {text}
      </Text>
      <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  shrink: { flexShrink: 1 },
  action: { color: colors.actionPrimary },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s4,
    alignSelf: 'flex-start',
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s10,
    paddingVertical: space.s6,
  },
});
