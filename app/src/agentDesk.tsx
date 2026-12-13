import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AgentMark } from './agentMark';
import type { suggestionRows } from './aiSuggestions';
import { type DeskItem, deskHead, deskPick } from './core/agentDesk';
import type { FacetIndex } from './core/groups';
import { features } from './features';
import { Icon } from './icons';
import { namesLine } from './core/recommend';
import { type Card, PROCESSING_BADGE } from './materials';
import { tagsOf, titleOf } from './memoWall';
import { Lively, Rise } from './motion';
import { NearbyNow, useNearby } from './nearbyNow';
import { openMemo } from './peek';
import { DueSoon, dueOf, InDesk, TimelyBand, useDue } from './timely';
import { colors, disabledOpacity, radius, size, space, type } from './ui';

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
 * lead: 첫 줄 자리에 대신 놓을 것(에이전트 자리의 배치, features.oneDesk — 알아서 담은 일을 먼저 말한다).
 * recommend: 에이전트의 추천 카드(승인·거절, recommend.tsx의 Recommend — 이 파일을 불러 쓰므로 부르는 쪽이 만들어 넘긴다).
 * approved: 방금 승인한 추천의 결과가 그 카드에 떠 있다(되돌릴 수 있게 먼저 보인다).
 */
export function AgentDesk({
  cards,
  facets,
  asked,
  lead,
  recommend,
  approved,
}: {
  cards: Card[];
  facets: FacetIndex | null;
  asked: ReturnType<typeof suggestionRows>;
  lead?: ReactNode;
  recommend?: ReactNode;
  approved?: boolean;
}) {
  const head = deskHead(
    cards.map((card) => ({ id: card.id, savedAt: card.savedAt, state: stateOf(card), name: titleOf(card), tag: tagsOf(card, facets)[0] ?? '' })),
    new Date(),
  );
  // 한 번에 한 가지만 말하기(features.deskOne): 근처에서 꺼낼 것은 위치를 읽어야 해서 훅으로 미리 본다.
  const near = features.deskOne && features.nearbyNow ? useNearby(cards, facets) : null;
  // 바로 고르기(features.deskChoice): 날짜 알림을 닫을 수 있게 닫은 것을 기억한다.
  const dueChoice = features.deskOne && features.deskChoice && features.dueSoon ? useDue(cards) : null;
  if (!head) return null;
  const toLibrary = head.open === 'library';
  const sayHead = (
    <DeskSay
      head={head}
      onPress={() => (toLibrary ? router.navigate('/library') : openMemo(head.ids[0], head.ids))}
      hint={toLibrary ? '보관함에서 정리해 둔 것을 봐요' : '그 메모를 꺼내 봐요'}
    />
  );
  if (features.deskOne) {
    const choice = features.deskChoice;
    const due = choice ? dueChoice : features.dueSoon ? dueOf(cards) : null;
    const ask = asked[0];
    const line = deskPick(head, {
      lead: !!lead,
      approved: choice && !!recommend && !!approved,
      due: !!due,
      near: near?.kind === 'near',
      rec: choice && !!recommend,
      asked: !!ask,
      setup: near?.kind === 'ask',
    });
    const plain = (title: string, detail: string) => ({ title, detail, working: false });
    // 바로 고르기: 알림 아래에 그 자리에서 고를 버튼을 둔다(글을 눌러 다른 화면으로 가지 않아도 된다).
    const openOrClose = (open: () => void, close: () => void, openHint: string) => (
      <DeskActions>
        <DeskChoice primary label="꺼내 보기" onPress={open} hint={openHint} />
        <DeskChoice label="닫기" onPress={close} hint="이 알림은 다시 꺼내지 않아요" />
      </DeskActions>
    );
    return (
      <View style={styles.desk}>
        {line === 'lead' && lead}
        {line === 'head' && sayHead}
        {line === 'rec' && recommend}
        {line === 'due' && due && (
          <>
            <DeskSay head={plain(due.text, '')} onPress={choice ? undefined : due.open} hint="날짜가 다가오는 메모를 꺼내 봐요" lines={2} />
            {choice && dueChoice && openOrClose(dueChoice.open, dueChoice.close, '날짜가 다가오는 메모를 꺼내 봐요')}
          </>
        )}
        {line === 'near' && near?.kind === 'near' && (
          <>
            <DeskSay head={plain(near.text, namesLine(near.names))} onPress={choice ? undefined : near.open} hint="가까운 곳부터 꺼내 봐요" />
            {choice && openOrClose(near.open, near.close, '가까운 곳부터 꺼내 봐요')}
          </>
        )}
        {line === 'asked' && ask && (
          <>
            <DeskSay head={plain(`${ask.title} · 여쭤볼 게 있어요`, ask.detail)} onPress={choice ? undefined : ask.onPress} hint={ask.detail} lines={2} />
            {choice && (
              <DeskActions>
                <DeskChoice primary label="확인하기" onPress={ask.onPress} hint="하나씩 보고 정해요" />
              </DeskActions>
            )}
          </>
        )}
        {line === 'setup' && near?.kind === 'ask' && (
          <>
            <DeskSay head={plain(near.text, '가 본 적 없는 맡긴 곳 근처에 오면 메모 탭에서 알려 드려요')} lines={2} />
            <DeskActions>
              <DeskChoice primary label="켜기" onPress={near.accept} hint="위치 권한을 물어요" />
              <DeskChoice label="괜찮아요" onPress={near.decline} hint="다시 묻지 않아요" />
            </DeskActions>
          </>
        )}
      </View>
    );
  }
  return (
    <View style={styles.desk}>
      {lead ?? sayHead}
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

/**
 * 에이전트 자리의 첫 줄: 에이전트 표시 + 한 일(굵은 한 줄 · 작은 한 줄). 메모 탭과 보관함(libraryDesk.tsx)이 같이 쓴다.
 * 표시를 누르면 에이전트가 일하는 방식·내 정리 기준이 열린다. onPress가 있으면 글을 눌러 그 일로 가고 화살표가 붙는다.
 * lines: 굵은 줄을 몇 줄까지 적는가(묻는 말은 끝까지 읽혀야 하므로 두 줄까지 적는다).
 */
export function DeskSay({
  head,
  onPress,
  hint,
  lines = 1,
}: {
  head: { title: string; detail: string; working: boolean };
  onPress?: () => void;
  hint?: string;
  lines?: number;
}) {
  const label = [head.title, head.detail].filter(Boolean).join(', ');
  const say = (
    // 한 일이 바뀌면(정리하는 중 → 정리했어요) 글이 새로 떠오른다.
    <Rise key={label} style={styles.flex}>
      <Text style={[type.bodyStrong, styles.primary]} numberOfLines={lines} accessibilityLiveRegion="polite">
        {head.title}
      </Text>
      {head.detail ? (
        <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
          {head.detail}
        </Text>
      ) : null}
    </Rise>
  );
  return (
    <View style={styles.head}>
      <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" accessibilityLabel="에이전트가 일하는 방식과 내 정리 기준" hitSlop={8}>
        <Lively working={head.working} beat={head.title}>
          <AgentMark icon="spark" color={colors.statusInfoText} />
        </Lively>
      </Pressable>
      {onPress ? (
        <Pressable style={styles.say} onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint}>
          {say}
          <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
        </Pressable>
      ) : (
        <View style={styles.say} accessible accessibilityLabel={label}>
          {say}
        </View>
      )}
    </View>
  );
}

/**
 * 알기 쉬운 추천(features.clearAsk): 에이전트가 행동을 권하는 한 장. 묶음 추천(recommend.tsx)과 카테고리 추천(agentCategories.tsx)이 같이 쓴다.
 * 위에서부터 ① 작은 머리 ‘에이전트 추천 · 묶음에 넣기 · 1/3’ — 이것이 추천이고 어떤 행동인지
 * ② 굵은 물음 ‘‘후쿠오카 여행’에 메모 3개를 넣을까요?’ ③ 까닭 ‘‘후쿠오카’·‘여행’이 겹치는 메모예요’
 * ④ 바뀔 메모의 이름표(누르면 그 메모를 꺼내 본다, 세 개까지 · 나머지는 ‘외 N개’) ⑤ 버튼 줄(children).
 * 에이전트 표시를 누르면 에이전트가 일하는 방식이 열린다(DeskSay와 같다).
 */
export function DeskAsk({
  label,
  title,
  why,
  memos,
  working,
  children,
}: {
  label: string;
  title: string;
  why: string;
  memos: { id: string; name: string }[];
  working: boolean;
  children: ReactNode;
}) {
  const shown = memos.slice(0, ASK_MEMOS);
  const more = memos.length - shown.length;
  const ids = memos.map((memo) => memo.id);
  return (
    <View style={styles.ask}>
      <View style={styles.head}>
        <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" accessibilityLabel="에이전트가 일하는 방식과 내 정리 기준" hitSlop={8}>
          <Lively working={working} beat={title}>
            <AgentMark icon="spark" color={colors.statusInfoText} />
          </Lively>
        </Pressable>
        <Text style={[type.caption, styles.info, styles.flex]} numberOfLines={1}>
          {label}
        </Text>
      </View>
      <Rise key={title} style={styles.indent}>
        <View accessible accessibilityLabel={[label, title, why].filter(Boolean).join(', ')} accessibilityLiveRegion="polite">
          <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
            {title}
          </Text>
          {why ? (
            <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
              {why}
            </Text>
          ) : null}
        </View>
      </Rise>
      {shown.length > 0 && (
        <View style={[styles.memos, styles.indent]}>
          {shown.map((memo) => (
            <Pressable
              key={memo.id}
              style={styles.memo}
              onPress={() => openMemo(memo.id, ids)}
              accessibilityRole="button"
              accessibilityLabel={`${memo.name} 메모 꺼내 보기`}
              hitSlop={4}
            >
              <Text style={[type.caption, styles.primary]} numberOfLines={1}>
                {memo.name}
              </Text>
            </Pressable>
          ))}
          {more > 0 && <Text style={[type.caption, styles.secondary]}>외 {more}개</Text>}
        </View>
      )}
      {children}
    </View>
  );
}

/** 추천에 이름표로 보이는 메모 수 */
const ASK_MEMOS = 3;

/** 버튼 줄 오른쪽 끝의 글자 단추(‘하나씩 고르기 ›’) */
export function DeskLink({ label, onPress, hint }: { label: string; onPress: () => void; hint?: string }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} accessibilityHint={hint} hitSlop={8} style={styles.link}>
      <Text style={[type.label, styles.info]}>{label}</Text>
      <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
    </Pressable>
  );
}

/**
 * 에이전트의 말 아래에 놓는 버튼 줄: 말의 글머리에 맞춰 들여 쓴다. 버튼 뒤에 놓은 것은 오른쪽 끝으로 간다(DeskSpace를 사이에 둔다).
 * 추천의 ‘승인’·‘거절’, 한 일의 ‘되돌리기’·‘확인’이 모두 이 줄에 같은 모양으로 놓인다.
 */
export function DeskActions({ children }: { children: ReactNode }) {
  return <View style={styles.actions}>{children}</View>;
}

/** 버튼 줄에서 뒤의 것을 오른쪽 끝으로 민다. */
export function DeskSpace() {
  return <View style={styles.flex} />;
}

/** 버튼 줄의 버튼: primary는 채운 알약(바꾸는 일), 나머지는 테두리 알약 */
export function DeskChoice({ label, primary, hint, ...props }: { label: string; primary?: boolean; hint?: string; onPress: () => void; disabled?: boolean }) {
  return (
    <Pressable
      {...props}
      style={[styles.choice, primary ? styles.approve : styles.other, props.disabled && styles.disabled]}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ disabled: !!props.disabled }}
      hitSlop={6}
    >
      <Text style={[type.label, primary ? styles.onAction : styles.primary]}>{label}</Text>
    </Pressable>
  );
}

/** 에이전트 자리의 바탕(메모 탭과 보관함이 같다) */
export const deskStyle = {
  backgroundColor: colors.statusInfoBg,
  borderRadius: radius.card,
  paddingHorizontal: space.s14,
  paddingVertical: space.s12,
  gap: space.s10,
} as const;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  info: { color: colors.statusInfoText },
  desk: deskStyle,
  ask: { gap: space.s8 },
  indent: { marginLeft: size.icon26 + space.s8 },
  memos: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s6 },
  memo: {
    maxWidth: size.askMemo,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.pill,
    paddingHorizontal: space.s10,
    paddingVertical: space.s4,
  },
  link: { flexDirection: 'row', alignItems: 'center', gap: space.s2 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  say: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  onAction: { color: colors.textOnAction },
  // 에이전트 표시(26)와 그 옆 간격만큼 들여, 위의 말과 글머리를 맞춘다.
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s8, marginLeft: size.icon26 + space.s8 },
  choice: { borderRadius: radius.pill, paddingHorizontal: space.s16, paddingVertical: space.s7, borderWidth: size.border },
  approve: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  other: { backgroundColor: colors.bgPage, borderColor: colors.borderSubtle },
  disabled: { opacity: disabledOpacity },
});
