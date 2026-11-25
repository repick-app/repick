import { router, useFocusEffect } from 'expo-router';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useHideSave } from './app/(tabs)/_layout';
import { askItems } from './askFind';
import { findAsk, parseAsk } from './core/ask';
import { NO_REGION, NO_TARGET, OTHER_KIND } from './core/groups';
import { answerText, askStep, AXES, type Axis, type Option, optionsOf, pickStep, type Pile, pilesBy, rootText, type Step } from './core/libraryTalk';
import { useFacets } from './facets';
import { viewGroups } from './groupViews';
import { BudgetBanner, type Card, CompactRow, dayGroup, OfflineBanner, PROCESSING_BADGE, useMaterials } from './materials';
import { Mine, Replies, Reply, Said, TalkDock } from './talkParts';
import { colors, radius, screenTop, space, type } from './ui';

/** 답에 바로 보이는 자료 수와 ‘더 보기’로 늘리는 수 */
const ROWS = 4;
const MORE_ROWS = 10;
/** 한 번에 보이는 고를 것 수(넘으면 ‘＋N’으로 펼친다) */
const OPTIONS = 10;

const NONE = new Set([NO_REGION, NO_TARGET, OTHER_KIND]);
const LOOSE = '묶음에 없는 것';
const REST = '그 밖';

type Choice = { key: Axis; label: string; options: Option[] };

/**
 * 기능 ‘보관함 대화’(features.talkLibrary): 보관함을 목록·타일이 아니라 에이전트와 주고받으며 꺼내는 대화로 바꾼다.
 * - 에이전트가 먼저 무엇을 맡고 있는지 말하고 무엇을 꺼낼지 묻는다. 고를 것(종류·지역·맡긴 때·묶음)을 누르면 내 말풍선이 되고,
 *   에이전트가 그 자료를 꺼내 놓으며 더 좁힐 것을 다시 내놓는다. 누를 때마다 좁혀진다.
 * - 아래 적는 칸에 말로 물어도 된다(‘지난주 후쿠오카’). 좁혀 놓은 것 안에서 먼저 찾고, 없으면 전체에서 찾는다.
 * - 앞의 내 말풍선을 누르면 그때로 돌아간다. ‘처음부터’는 다 걷어 낸다.
 * - 꺼내 놓은 자료를 묶음에 담거나 지우려면 ‘골라서 담기·지우기’로 고르기 화면(원래 보관함의 선택 모드)을 연다.
 * steps는 보관함 화면이 들고 있다(고르기 화면에 다녀와도 대화가 남는다). 앱을 닫으면 사라진다.
 */
export function TalkLibrary({
  steps,
  onSteps,
  onSelect,
}: {
  steps: Step[];
  onSteps: (steps: Step[]) => void;
  /** 고르기 화면 열기. only를 주면 그 자료만 놓고 고른다 */
  onSelect: (only?: string[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const [axis, setAxis] = useState<Axis>('kind');
  const [shown, setShown] = useState(ROWS);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );
  // 새로 주고받으면 맨 아래(가장 최근)로 내려가고, 보이는 자료 수는 처음으로 돌린다.
  useEffect(() => {
    setShown(ROWS);
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(timer);
  }, [steps.length]);

  const byId = new Map(cards.map((c) => [c.id, c]));
  const all = cards.map((c) => c.id);
  const last = steps.at(-1);
  // 지워진 자료는 꺼내 놓은 것에서도 뺀다.
  const current = last ? last.ids.filter((id) => byId.has(id)) : all;
  const now = new Set(current);

  const pileOf = (group: { name: string; cards: Card[] }): Pile => ({ name: group.name, ids: group.cards.map((c) => c.id), last: NONE.has(group.name) });
  const piles: Record<Axis, Pile[]> = {
    kind: viewGroups('kind', cards, facets).map(pileOf),
    // 지역: 꺼내 놓은 것이 모두 한 큰 지역 안에 있으면 그 안의 지역(시·군·구, 도시)으로 나눈다.
    region: viewGroups('region', cards, facets).flatMap((group) => {
      const inGroup = new Set(group.cards.map((c) => c.id));
      const inside = current.length > 0 && current.every((id) => inGroup.has(id));
      return inside && group.sections ? group.sections.map((s) => ({ ...pileOf(s), last: s.name === REST })) : [pileOf(group)];
    }),
    when: pilesBy(cards, (c) => [dayGroup(c.savedAt)]),
    // 묶음: 서버에 있는 자료만(정리 값이 있는 자료) 묶음 이름으로 나눈다.
    bundle: facets
      ? pilesBy(
          cards.filter((c) => facets.byId.has(c.id)),
          (c) => {
            const names = facets.byId.get(c.id)!.bundles.map((b) => b.name);
            return names.length ? names : [LOOSE];
          },
          LOOSE,
        )
      : [],
  };
  const choices: Choice[] = AXES.map((a) => ({ ...a, options: optionsOf(piles[a.key], current, a.key) })).filter((a) => a.options.length > 0);
  const active = choices.find((a) => a.key === axis) ?? choices[0];

  const push = (step: Step) => onSteps([...steps, step]);
  function ask(text: string) {
    const parsed = parseAsk(text, new Date(), facets?.kindGroups ?? []);
    const hits = findAsk(askItems(cards, facets), parsed, text).map((hit) => hit.id);
    push(askStep(text, current, hits, parsed.understood, steps.length > 0 && current.length < all.length));
  }

  const root = rootText(cards.length, cards.filter((c) => c.badge === PROCESSING_BADGE.processing).length);
  const narrow = (lead?: ReactNode) =>
    active ? <Narrow choices={choices} active={active} onAxis={setAxis} onPick={(option) => push(pickStep(option))} lead={lead} /> : null;

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: screenTop(insets.top) }]} behavior="padding">
      <View style={styles.header}>
        <Text style={[type.title, styles.primary, styles.flex]} accessibilityRole="header">
          보관함
        </Text>
        {cards.length > 0 && (
          <Pressable onPress={() => onSelect()} accessibilityRole="button" accessibilityLabel="자료 고르기" hitSlop={8}>
            <Text style={[type.label, styles.action]}>선택</Text>
          </Pressable>
        )}
      </View>
      <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        <Said wide>
          <Text style={[type.bodyStrong, styles.primary]}>{root.title}</Text>
          <Text style={[type.caption, styles.secondary]}>{root.line}</Text>
          {steps.length === 0 &&
            cards.length > 0 &&
            (narrow(<Reply label="전체" count={all.length} onPress={() => push({ said: '전체', ids: all, how: 'pick', understood: [] })} />) ?? (
              <Replies>
                <Reply label="전체" count={all.length} onPress={() => push({ said: '전체', ids: all, how: 'pick', understood: [] })} />
              </Replies>
            ))}
        </Said>
        {steps.map((step, i) => {
          const latest = i === steps.length - 1;
          const found = step.how !== 'ask-none';
          return (
            // 스택이라 자리가 곧 열쇠다(앞의 말풍선으로 돌아가면 뒤의 것이 사라진다).
            <View key={i} style={styles.pair}>
              <Mine
                text={step.said}
                onPress={latest ? undefined : () => onSteps(steps.slice(0, i + 1))}
                label={`${step.said}, 여기로 돌아가기`}
              />
              <Said wide={latest}>
                <Text style={[type.label, found ? styles.info : styles.secondary]}>
                  {answerText(latest ? { ...step, ids: current } : step)}
                </Text>
                {step.understood.length > 0 && <Text style={[type.caption, styles.secondary]}>알아들은 말: {step.understood.join(' · ')}</Text>}
                {latest && (
                  <>
                    {found ? (
                      <>
                        {current.slice(0, shown).map((id) => (
                          <CompactRow key={id} card={byId.get(id)!} />
                        ))}
                        {current.length > shown && (
                          <Pressable onPress={() => setShown(shown + MORE_ROWS)} accessibilityRole="button" hitSlop={8}>
                            <Text style={[type.label, styles.action]}>{current.length - shown}개 더 보기</Text>
                          </Pressable>
                        )}
                      </>
                    ) : (
                      current.length < all.length && <Text style={[type.caption, styles.muted]}>꺼내 놓은 {current.length}개는 그대로 두었어요.</Text>
                    )}
                    {active && (
                      <>
                        <Text style={[type.caption, styles.muted, styles.gap]}>더 좁힐 수 있어요</Text>
                        {narrow()}
                      </>
                    )}
                    <View style={styles.actions}>
                      {step.how !== 'pick' && (
                        <Pressable onPress={() => router.push({ pathname: '/search', params: { q: step.said } })} accessibilityRole="button" hitSlop={8}>
                          <Text style={[type.label, styles.action]}>원문·메모 속 글까지 찾기</Text>
                        </Pressable>
                      )}
                      {found && current.length > 0 && (
                        <Pressable onPress={() => onSelect(current)} accessibilityRole="button" hitSlop={8}>
                          <Text style={[type.label, styles.action]}>골라서 담기·지우기</Text>
                        </Pressable>
                      )}
                      <Pressable onPress={() => onSteps([])} accessibilityRole="button" accessibilityLabel="처음부터 다시 꺼내기" hitSlop={8}>
                        <Text style={[type.label, styles.muted]}>처음부터</Text>
                      </Pressable>
                    </View>
                  </>
                )}
              </Said>
            </View>
          );
        })}
      </ScrollView>
      {cards.length > 0 && (
        <TalkDock placeholder="보관함에 물어보세요 (예: 지난주 후쿠오카)" action="찾기" label="보관함에서 찾을 것 묻기" onSubmit={ask} />
      )}
    </KeyboardAvoidingView>
  );
}

/** 좁히는 기준(종류·지역·맡긴 때·묶음)과 그 기준으로 고를 것 */
function Narrow({
  choices,
  active,
  onAxis,
  onPick,
  lead,
}: {
  choices: Choice[];
  active: Choice;
  onAxis: (axis: Axis) => void;
  onPick: (option: Option) => void;
  /** 고를 것 맨 앞에 놓을 것(전체) */
  lead?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const options = open ? active.options : active.options.slice(0, OPTIONS);
  const rest = active.options.length - options.length;
  return (
    <View style={styles.narrow}>
      {choices.length > 1 && (
        <View style={styles.axes} accessibilityRole="tablist">
          {choices.map((choice) => {
            const selected = choice.key === active.key;
            return (
              <Pressable
                key={choice.key}
                style={[styles.axis, selected && styles.axisOn]}
                onPress={() => {
                  setOpen(false);
                  onAxis(choice.key);
                }}
                accessibilityRole="tab"
                accessibilityLabel={`${choice.label} 기준으로 나누기`}
                accessibilityState={{ selected }}
                hitSlop={6}
              >
                <Text style={[type.label, selected ? styles.primary : styles.muted]}>{choice.label}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Replies>
        {lead}
        {options.map((option) => (
          <Reply key={option.name} label={option.name} count={option.ids.length} onPress={() => onPick(option)} />
        ))}
        {rest > 0 && <Reply label={`＋${rest}`} onPress={() => setOpen(true)} />}
      </Replies>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8, paddingHorizontal: space.s16, paddingBottom: space.s10 },
  thread: { paddingHorizontal: space.s16, paddingVertical: space.s12, gap: space.s14 },
  // 내가 고른 것과 그에 대한 답을 한 쌍으로 가깝게 둔다.
  pair: { gap: space.s6 },
  gap: { paddingTop: space.s6 },
  narrow: { gap: space.s2, paddingTop: space.s4 },
  axes: { flexDirection: 'row', gap: space.s4 },
  axis: { borderRadius: radius.pill, paddingHorizontal: space.s10, paddingVertical: space.s4 },
  axisOn: { backgroundColor: colors.statusNeutralBg },
  actions: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.s16, rowGap: space.s6, paddingTop: space.s8 },
});
