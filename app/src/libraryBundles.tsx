import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { AgentMark } from './agentMark';
import { suggestionRows } from './aiSuggestions';
import { AutoFileReport } from './autoFile';
import { useFinished } from './bundleFinish';
import { NameForm, useBundles, useSuggestions } from './bundles';
import { store } from './core/expo';
import type { FacetIndex, Group } from './core/groups';
import { features } from './features';
import { Icon } from './icons';
import type { Card } from './materials';
import { colors, radius, size, space, type } from './ui';

/**
 * 기능 ‘보관함의 묶음’(features.libraryBundles): 묶음을 따로 떨어진 화면이 아니라 보관함에서 메모를 나누는 세 번째 기준으로 둔다.
 * 보관함은 메모를 나눠 보는 곳이다: 에이전트가 나눈 것(종류별·지역별)과 내가 묶은 것(묶음별)이 같은 자리, 같은 모양으로 놓인다.
 * - 왼쪽 줄에 내 묶음(그림 · 이름 · 수)과 ‘＋ 새 묶음’, 오른쪽에 고른 묶음의 메모. 줄을 누르면 꺼내 보기, 길게 누르면 고정·묶음에 담기·지우기.
 * - 새 묶음 제안과 넣을 만한 새 메모는 이 기준을 골랐을 때 그 자리에서 알린다(하단 탭의 점은 보관함에 찍힌다).
 * - 이름 바꾸기·메모 빼기·삭제·끝내기는 묶음 이름 옆 ‘관리’로 묶음 상세에서 한다.
 * 이 파일은 그 기준에 쓰는 값과 조각이다. 놓는 자리는 libraryPanes.tsx다.
 */

/** 묶음 하나를 보관함의 그룹 모양으로: 담긴 메모, 넣을 만한 새 메모 수, 끝냈는지 */
export type BundleGroup = Group<Card> & { id: string; unread: number; finished: boolean };

const NONE = { groups: [] as BundleGroup[], questions: [] as ReturnType<typeof suggestionRows>, asks: 0, unavailable: false };

/** 내 묶음을 보관함의 그룹으로 읽는다. 쓰고 있는 묶음이 앞, 끝낸 묶음이 뒤다. */
export function useLibraryBundles(cards: Card[], facets: FacetIndex | null) {
  const bundles = useBundles();
  const suggestions = useSuggestions();
  const list = bundles && bundles !== 'unavailable' ? bundles : [];
  const finish = useFinished(features.bundleFinish ? list.map((b) => b.id) : []);
  if (!bundles) return NONE;
  const ready = suggestions && suggestions !== 'unavailable' ? suggestions : null;
  const additions = new Map(ready?.additions.map((a) => [a.bundleId, a.count]) ?? []);
  const members = new Map<string, Card[]>();
  for (const card of cards) {
    for (const bundle of facets?.byId.get(card.id)?.bundles ?? []) members.set(bundle.id, [...(members.get(bundle.id) ?? []), card]);
  }
  const groups: BundleGroup[] = list
    .map((b) => {
      const finished = !!finish.at[b.id];
      return { id: b.id, name: b.name, cards: members.get(b.id) ?? [], unread: finished ? 0 : (additions.get(b.id) ?? 0), finished };
    })
    .sort((a, b) => Number(a.finished) - Number(b.finished));
  const questions = suggestionRows(null, ready).filter((row) => row.key.startsWith('q:'));
  return { groups, questions, asks: questions.length + groups.filter((g) => g.unread > 0).length, unavailable: bundles === 'unavailable' };
}

/** 기준 칩 아래: 새 묶음 이름 칸(만들 때), 새 묶음 제안, 에이전트가 넣어 둔 것 알림 */
export function BundleTop({
  questions,
  creating,
  onCreated,
  onCancel,
}: {
  questions: ReturnType<typeof suggestionRows>;
  creating: boolean;
  onCreated: (id: string) => void;
  onCancel: () => void;
}) {
  return (
    <>
      {creating && (
        <NameForm
          label="새 묶음"
          submit="만들기"
          failedText="묶음을 만들지 못했어요. 입력한 이름은 그대로 두었어요."
          onSubmit={async (name) => onCreated(await store.createBundle(name))}
          onCancel={onCancel}
        />
      )}
      {/* 추천과 승인(features.agentApprove): 추천은 에이전트 자리에서 승인·거절한다(recommend.tsx). */}
      {!features.agentApprove && questions.map((row) => <Asked key={row.key} text={row.title} action="보고 정하기" onPress={row.onPress} />)}
      {/* 에이전트 자리의 배치(features.oneDesk): 알아서 담은 일은 에이전트 자리에서 말한다(deskReport.tsx). */}
      {!features.oneDesk && <AutoFileReport />}
    </>
  );
}

/** 왼쪽 줄 끝의 ‘＋ 새 묶음’ */
export function BundleAdd({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={styles.add} onPress={onPress} accessibilityRole="button" accessibilityLabel="새 묶음 만들기">
      <Icon name="plus" color={colors.actionPrimary} size={size.icon} />
      <Text style={[type.caption, styles.action]}>새 묶음</Text>
    </Pressable>
  );
}

/** 오른쪽 목록의 이름 줄 아래: 넣을 만한 새 메모, 아직 비어 있을 때의 안내 */
export function BundleNotes({ group }: { group: BundleGroup }) {
  return (
    <>
      {!features.agentApprove && group.unread > 0 && (
        <Asked
          text={`넣을 만한 새 메모 ${group.unread}개가 있어요`}
          action="보기"
          onPress={() => router.push({ pathname: '/bundle-candidates/[id]', params: { id: group.id, name: group.name } })}
        />
      )}
      {group.cards.length === 0 && (
        <Text style={[type.body, styles.muted]}>아직 담은 메모가 없어요. 메모를 길게 누르거나 꺼내 본 화면에서 ‘묶음에 담기’를 고르면 여기에 모여요.</Text>
      )}
    </>
  );
}

/** 이름 줄 오른쪽의 ‘관리’: 이름 바꾸기·메모 빼기·삭제·끝내기는 묶음 상세에서 한다. */
export function BundleManage({ group }: { group: BundleGroup }) {
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/bundle/[id]', params: { id: group.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${group.name} 묶음 관리`}
      hitSlop={8}
    >
      <Text style={[type.label, styles.action]}>관리</Text>
    </Pressable>
  );
}

/** 묶음이 하나도 없을 때: 무엇을 하는 곳인지와 만드는 길 */
export function BundleNone({ unavailable, creating, onCreate }: { unavailable: boolean; creating: boolean; onCreate: () => void }) {
  if (unavailable) return <Text style={[type.body, styles.muted, styles.center, styles.pad]}>연결되면 묶음을 볼 수 있어요.</Text>;
  return (
    <View style={styles.none}>
      <Text style={[type.body, styles.muted, styles.center]}>
        종류·지역과 상관없이 내가 따로 골라 묶어 두는 곳이에요.{'\n'}여행·선물처럼 한 가지 일에 쓸 메모를 모아요.
      </Text>
      {!creating && (
        <Pressable onPress={onCreate} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.action]}>＋ 새 묶음 만들기</Text>
        </Pressable>
      )}
    </View>
  );
}

function Asked({ text, action, onPress }: { text: string; action: string; onPress: () => void }) {
  return (
    <Pressable style={styles.asked} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${text}, ${action}`}>
      {/* 보관함의 에이전트 자리(features.libraryDesk): 에이전트의 제안이라는 것을 같은 표시로 보인다. */}
      {features.libraryDesk && <AgentMark small icon="spark-16" color={colors.statusInfoText} />}
      <Text style={[type.label, styles.info, styles.flex]} numberOfLines={2}>
        {text}
      </Text>
      <Text style={[type.label, styles.info]}>{action}</Text>
      <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  add: { alignItems: 'center', gap: space.s2, paddingVertical: space.s10, paddingHorizontal: space.s4 },
  asked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  none: { alignItems: 'center', gap: space.s12, paddingTop: space.s32, paddingHorizontal: space.s16 },
  pad: { paddingTop: space.s32, paddingHorizontal: space.s16 },
});
