import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AgentMark } from './agentMark';
import type { suggestionRows } from './aiSuggestions';
import { type DeskItem, deskHead } from './core/agentDesk';
import type { FacetIndex } from './core/groups';
import { features } from './features';
import { Icon } from './icons';
import { type Card, PROCESSING_BADGE } from './materials';
import { tagsOf, titleOf } from './memoWall';
import { Lively, Rise } from './motion';
import { NearbyNow } from './nearbyNow';
import { openMemo } from './peek';
import { DueSoon, InDesk, TimelyBand } from './timely';
import { colors, radius, size, space, type } from './ui';

const stateOf = (card: Card): DeskItem['state'] => (!card.badge ? 'done' : card.badge === PROCESSING_BADGE.processing ? 'working' : 'held');

/**
 * 기능 ‘에이전트 자리’(features.agentDesk): 메모 탭에서 에이전트가 하는 일을 한 자리에 모아 늘 보인다.
 * - 첫 줄: 에이전트 표시 + 에이전트가 한 일(정리하는 중 → 오늘 정리한 것 → 그동안 정리해 둔 것, core/agentDesk.ts).
 *   글을 누르면 그 메모들을 넘겨 보거나 보관함으로 가고, 표시를 누르면 에이전트가 일하는 방식·내 정리 기준이 열린다.
 * - 아래 줄: 에이전트가 꺼내 줄 것(날짜가 다가오는 메모 · 근처에 맡겨 둔 곳)과 물어볼 것(확인할 내용).
 *   따로 뜨던 띠와 같은 것이고(같은 컴포넌트), 이 자리 안에서는 바탕 없는 한 줄로 그려진다.
 * - 움직임(motion.tsx): 정리하는 동안 표시가 종이를 집듯 들썩이고, 한 일이 바뀌면 표시가 한 번 커지며 글이 떠오른다.
 *   아래 줄도 생길 때 떠오른다. 기기의 ‘동작 줄이기’가 켜져 있으면 움직이지 않는다.
 * 메모가 없으면 보이지 않는다.
 */
export function AgentDesk({ cards, facets, asked }: { cards: Card[]; facets: FacetIndex | null; asked: ReturnType<typeof suggestionRows> }) {
  const head = deskHead(
    cards.map((card) => ({ id: card.id, savedAt: card.savedAt, state: stateOf(card), name: titleOf(card), tag: tagsOf(card, facets)[0] ?? '' })),
    new Date(),
  );
  if (!head) return null;
  const toLibrary = head.open === 'library';
  return (
    <View style={styles.desk}>
      <View style={styles.head}>
        <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" accessibilityLabel="에이전트가 일하는 방식과 내 정리 기준" hitSlop={8}>
          <Lively working={head.working} beat={head.title}>
            <AgentMark icon="spark" color={colors.statusInfoText} />
          </Lively>
        </Pressable>
        <Pressable
          style={styles.say}
          onPress={() => (toLibrary ? router.navigate('/library') : openMemo(head.ids[0], head.ids))}
          accessibilityRole="button"
          accessibilityLabel={[head.title, head.detail].filter(Boolean).join(', ')}
          accessibilityHint={toLibrary ? '보관함에서 정리해 둔 것을 봐요' : '그 메모를 꺼내 봐요'}
        >
          {/* 한 일이 바뀌면(정리하는 중 → 정리했어요) 글이 새로 떠오른다. */}
          <Rise key={`${head.title}\n${head.detail}`} style={styles.flex}>
            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1} accessibilityLiveRegion="polite">
              {head.title}
            </Text>
            {head.detail ? (
              <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
                {head.detail}
              </Text>
            ) : null}
          </Rise>
          <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
        </Pressable>
      </View>
      <InDesk.Provider value>
        {features.dueSoon && <DueSoon cards={cards} />}
        {features.nearbyNow && <NearbyNow cards={cards} facets={facets} />}
        {asked.map((row) => (
          <TimelyBand key={row.key} warn icon="info" text={`${row.title} · 여쭤볼 게 있어요`} hint={row.detail} onPress={row.onPress} />
        ))}
      </InDesk.Provider>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  desk: {
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    gap: space.s10,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  say: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s8 },
});
