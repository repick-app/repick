import { router, useFocusEffect } from 'expo-router';
import { type ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { askItems } from './askFind';
import { AutoFileReport, AutoFileToggle } from './autoFile';
import { FinishAction, useFinished } from './bundleFinish';
import { PlanList, PlanShare, planOf, useChecks } from './bundlePlan';
import { BackHeader, Check, FailureBand, NameForm, toggled } from './bundles';
import { findAsk, parseAsk } from './core/ask';
import { checkKey, doneLabel, planText } from './core/bundlePlan';
import { checkReply, checkSaid } from './core/bundleRooms';
import { relativeDay } from './core/days';
import { store } from './core/expo';
import type { BundleCandidate, BundleDetail } from './core/store';
import { BottomSheet, Button, Chip } from './design';
import { useFacets } from './facets';
import { features } from './features';
import { useScreenParams } from './fixture';
import { Icon } from './icons';
import { type Card, cardTitle, CompactRow, serverCard, useMaterials } from './materials';
import { Mine, Replies, Reply, Said, TalkDock } from './talkParts';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 찾은 답에 바로 보이는 자료 수 */
const FOUND_ROWS = 5;
/** 넣을 만한 자료 말에 적는 이름 수 */
const CANDIDATE_NAMES = 3;

/** 이 방에서 주고받은 한 번. 앱을 쓰는 동안만 남는다. */
type Turn =
  | { type: 'said'; said: string; reply: string }
  /** 담을 것을 물었다: 보관함에서 찾은 자료 */
  | { type: 'find'; said: string; ids: string[]; understood: string[] };

type Manage = 'menu' | 'remove' | 'delete' | null;

const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/**
 * 기능 ‘묶음 방’(features.talkBundleRoom): 묶음 상세를 그 묶음을 두고 에이전트와 이어 가는 대화방으로 바꾼다.
 * - 에이전트가 먼저 어디까지 챙겼고 무엇이 남았는지 말하고, 그 아래에 챙길 것 목록을 붙인다.
 *   ○를 눌러 챙기면 내 말풍선(‘테츠나베’ 가 봤어요)과 에이전트의 답(어디까지 왔는지, 다음은 무엇인지)이 쌓인다.
 * - 넣을 만한 새 자료가 있으면 에이전트가 묻는다(고른 것만 넣는다).
 * - 아래 적는 칸에 담을 것을 적으면(‘라멘’) 에이전트가 보관함에서 찾아 주고, 줄마다 ‘담기’로 바로 담는다.
 * - 적는 칸 위에는 바로 할 수 있는 일이 있다: 보관함에서 고르기 · 목록 보내기 · 이 묶음 끝내기.
 * - ‘•••’는 묶음 관리(이름 바꾸기 · 자료 빼기 · 묶음 삭제)다. 빼거나 지워도 자료는 보관함에 남는다.
 * 주고받은 것은 저장하지 않는다(방을 나가면 사라진다). 챙긴 표시와 끝낸 시각은 이 기기에 저장된다.
 */
export function TalkBundle() {
  const insets = useSafeAreaInsets();
  const { id } = useScreenParams<{ id: string }>();
  const [bundle, setBundle] = useState<BundleDetail | 'unavailable' | null>(null);
  const [candidates, setCandidates] = useState<BundleCandidate[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [manage, setManage] = useState<Manage>(null);
  const [renaming, setRenaming] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [failure, setFailure] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const library = useMaterials();
  const facets = useFacets(true);

  useEffect(() => {
    void store.bundleOpened(id);
  }, [id]);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const load = () => {
        void store.bundle(id).then((b) => current && setBundle(b));
        // 추가 후보를 못 읽으면 그 말만 하지 않는다.
        void store.bundleCandidates(id).then((c) => current && setCandidates(c === 'unavailable' ? [] : c));
      };
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [id]),
  );
  // 새로 주고받으면 맨 아래(가장 최근)로 내려간다.
  useEffect(() => {
    if (!turns.length) return;
    const timer = setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 50);
    return () => clearTimeout(timer);
  }, [turns.length]);

  const cards = bundle && bundle !== 'unavailable' ? bundle.materials.map(serverCard) : [];
  const checks = useChecks(cards.map(checkKey));
  const plan = planOf(cards, checks.isDone);
  const finish = useFinished([id]);
  const finishedAt = features.bundleFinish ? (finish.at[id] ?? null) : null;

  const top = { paddingTop: screenTop(insets.top) };
  if (bundle === null) return <View style={styles.screen} />;
  if (bundle === 'unavailable') {
    return (
      <View style={[styles.screen, styles.pad, top]}>
        <BackHeader title="" />
        <Said>
          <Text style={[type.body, styles.secondary]}>묶음을 불러오지 못했어요. 연결되면 다시 보여 드릴게요.</Text>
        </Said>
      </View>
    );
  }

  const count = cards.length;
  const inside = new Set(cards.map((c) => c.id));
  const byId = new Map(library.map((c) => [c.id, c]));
  const say = (said: string, reply: string) => setTurns((list) => [...list, { type: 'said', said, reply }]);
  const pickFromLibrary = () => router.navigate({ pathname: '/library', params: { pick: id } });

  async function run(title: string, work: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch {
      setFailure(title);
    } finally {
      setBusy(false);
    }
  }

  function toggle(key: string) {
    const card = cards.find((c) => checkKey(c) === key);
    if (!card) return;
    const checked = !checks.isDone(key);
    checks.toggle(key);
    const done = plan.counts.done + (checked ? 1 : -1);
    // 이것을 챙긴 뒤에 남는 것 가운데 맨 앞
    const next = checked ? plan.left.find((name) => name !== nameOf(card)) : undefined;
    say(
      checkSaid(nameOf(card), doneLabel(card.targetType), checked),
      checkReply({ total: plan.counts.total, done, kind: plan.kind, checked, next }),
    );
  }

  function setFinished(on: boolean) {
    finish.set(id, on);
    if (on) say('이 묶음 끝낼게요', '끝낸 묶음으로 두었어요. 자료는 그대로 있고, 언제든 다시 열 수 있어요.');
    else say('다시 열게요', '다시 열었어요. 이어서 챙겨 보세요.');
  }

  /** 담을 것을 물으면 보관함에서 찾는다. 이미 담긴 것과 아직 기기에만 있는 자료(서버에 없어 담을 수 없다)는 뺀다. */
  function ask(text: string) {
    const parsed = parseAsk(text, new Date(), facets?.kindGroups ?? []);
    const pool = library.filter((c) => !inside.has(c.id) && (!facets || facets.byId.has(c.id)));
    const ids = findAsk(askItems(pool, facets), parsed, text).map((hit) => hit.id);
    setTurns((list) => [...list, { type: 'find', said: text, ids, understood: parsed.understood }]);
  }

  const text = planText({ ...plan.counts, kind: plan.kind, left: plan.left, finished: !!finishedAt });
  const quick = (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.quick} keyboardShouldPersistTaps="handled">
      {!finishedAt && (
        <Chip compact variant="add" icon="plus" label="보관함에서 고르기" onPress={pickFromLibrary} accessibilityLabel="보관함에서 골라 이 묶음에 담기" />
      )}
      {features.bundleShare && count > 0 && <PlanShare name={bundle.name} plan={plan} isDone={checks.isDone} />}
      {features.bundleFinish && count > 0 && (
        <FinishAction finished={!!finishedAt} ready={plan.counts.done >= plan.counts.total} onChange={setFinished} />
      )}
    </ScrollView>
  );

  return (
    <KeyboardAvoidingView style={[styles.screen, top]} behavior="padding">
      <View style={styles.pad}>
        <BackHeader
          title={bundle.name}
          right={
            <Pressable onPress={() => setManage('menu')} accessibilityRole="button" accessibilityLabel="묶음 관리" hitSlop={8}>
              <Icon name="more" color={colors.textSecondary} size={size.icon} />
            </Pressable>
          }
        />
      </View>
      <ScrollView ref={scroll} style={styles.flex} contentContainerStyle={styles.thread} keyboardShouldPersistTaps="handled">
        {failure && <FailureBand title={failure} body="묶음과 자료는 그대로예요. 연결이 돌아오면 다시 시도해 주세요." />}
        {renaming && (
          <NameForm
            label="이름 바꾸기"
            initial={bundle.name}
            submit="저장"
            failedText="이름을 저장하지 못했어요. 입력한 이름은 그대로 두었어요."
            onSubmit={async (name) => {
              await store.renameBundle(id, name);
              setRenaming(false);
            }}
            onCancel={() => setRenaming(false)}
          />
        )}
        {/* 에이전트의 첫 말: 이 묶음을 어디까지 썼고 무엇이 남았는지 */}
        <Said wide>
          <Text style={[type.bodyStrong, styles.primary]}>{text.title}</Text>
          {count > 0 && features.bundleChecklist && (
            <View
              style={styles.track}
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: plan.counts.total, now: plan.counts.done }}
            >
              <View style={[styles.fill, { flex: plan.counts.done }]} />
              <View style={{ flex: plan.counts.total - plan.counts.done }} />
            </View>
          )}
          <Text style={[type.caption, styles.secondary]}>
            {count ? text.line : '아래에 담을 것을 적으면 보관함에서 찾아 드려요. 보관함에서 직접 고르셔도 돼요.'}
          </Text>
          <Text style={[type.caption, styles.muted]}>
            자료 {count} · {bundle.origin === 'manual' ? '내가 만든 묶음' : '제안으로 만든 묶음'}
            {finishedAt ? ` · ${relativeDay(finishedAt)} 끝냄` : ''}
          </Text>
        </Said>
        {count > 0 &&
          (features.bundleChecklist ? (
            <PlanList plan={plan} isDone={checks.isDone} onToggle={toggle} />
          ) : (
            <View style={styles.sheet}>
              {cards.map((card) => (
                <CompactRow key={card.id} card={card} />
              ))}
            </View>
          ))}
        {!finishedAt && candidates.length > 0 && (
          <Said wide>
            <Text style={[type.label, styles.info]}>넣을 만한 새 자료 {candidates.length}개가 있어요</Text>
            <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
              {candidates
                .slice(0, CANDIDATE_NAMES)
                .map((c) => nameOf(serverCard(c.material)))
                .join(' · ')}
              {candidates.length > CANDIDATE_NAMES ? ` 외 ${candidates.length - CANDIDATE_NAMES}개` : ''}
            </Text>
            <Text style={[type.caption, styles.muted]}>고르신 것만 넣을게요.</Text>
            <Replies>
              <Reply
                label="살펴보고 고르기"
                onPress={() => router.push({ pathname: '/bundle-candidates/[id]', params: { id, name: bundle.name } })}
              />
            </Replies>
          </Said>
        )}
        {/* 묶음에 자동으로 담기(features.autoFile): 켜 두면 추가 후보를 묻지 않고 담고 여기에 알린다. */}
        {features.autoFile && !finishedAt && <AutoFileToggle id={id} />}
        <AutoFileReport bundleId={id} />
        {turns.map((turn, i) => (
          <View key={i} style={styles.pair}>
            <Mine text={turn.said} />
            {turn.type === 'said' ? (
              <Said>
                <Text style={[type.body, styles.primary]}>{turn.reply}</Text>
              </Said>
            ) : (
              <Said wide>
                <Text style={[type.label, turn.ids.length ? styles.info : styles.secondary]}>
                  {turn.ids.length ? `담을 만한 자료 ${turn.ids.length}개를 보관함에서 찾았어요` : '보관함에서 담을 만한 자료를 찾지 못했어요'}
                </Text>
                {turn.understood.length > 0 && (
                  <Text style={[type.caption, styles.secondary]}>알아들은 말: {turn.understood.join(' · ')}</Text>
                )}
                {turn.ids.slice(0, FOUND_ROWS).map((mid) => {
                  const card = byId.get(mid);
                  if (!card) return null;
                  return (
                    <View key={mid} style={styles.found}>
                      <View style={styles.flex}>
                        <CompactRow card={card} />
                      </View>
                      {inside.has(mid) ? (
                        <Text style={[type.label, styles.muted]}>담았어요</Text>
                      ) : (
                        // 칩은 스스로 위쪽에 붙으므로(alignSelf) 감싸서 줄 가운데에 둔다.
                        <View>
                          <Chip
                            compact
                            variant="add"
                            label="담기"
                            disabled={busy}
                            onPress={() => void run('묶음에 담지 못했어요', async () => void (await store.addToBundle(id, [mid])))}
                            accessibilityLabel={`${nameOf(card)} 이 묶음에 담기`}
                          />
                        </View>
                      )}
                    </View>
                  );
                })}
                <Pressable onPress={pickFromLibrary} accessibilityRole="button" hitSlop={8}>
                  <Text style={[type.label, styles.action]}>
                    {turn.ids.length > FOUND_ROWS ? `나머지 ${turn.ids.length - FOUND_ROWS}개는 보관함에서 고르기 ›` : '보관함에서 직접 고르기 ›'}
                  </Text>
                </Pressable>
              </Said>
            )}
          </View>
        ))}
      </ScrollView>
      {finishedAt ? (
        <View style={styles.bar}>{quick}</View>
      ) : (
        <TalkDock placeholder="담을 것을 물어보세요 (예: 라멘)" action="찾기" label="이 묶음에 담을 자료 찾기" onSubmit={ask} above={quick} />
      )}
      {/* 탭 밖 화면이라 아래 안전 영역(제스처 줄)만큼 적는 칸을 올린다. */}
      <View style={[styles.safe, { height: insets.bottom }]} />
      <BottomSheet
        visible={manage !== null}
        onClose={() => setManage(null)}
        title={manage === 'remove' ? '자료 빼기' : manage === 'delete' ? '묶음 삭제' : '묶음 관리'}
        subtitle={manage === 'remove' ? '이 묶음에서만 빼요. 원본 자료는 보관함에 남아요.' : undefined}
        dense
      >
        {manage === 'menu' && (
          <>
            <MenuItem
              label="이름 바꾸기"
              onPress={() => {
                setManage(null);
                setRenaming(true);
                scroll.current?.scrollTo({ y: 0, animated: true });
              }}
            />
            {count > 0 && (
              <MenuItem
                label="자료 빼기"
                onPress={() => {
                  setPicked(new Set());
                  setManage('remove');
                }}
              />
            )}
            <MenuItem label="묶음 삭제" danger onPress={() => setManage('delete')} />
          </>
        )}
        {manage === 'remove' && (
          <>
            <ScrollView style={styles.removeList}>
              {cards.map((card) => (
                <Pressable
                  key={card.id}
                  style={styles.removeRow}
                  onPress={() => setPicked((s) => toggled(s, card.id))}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: picked.has(card.id) }}
                  accessibilityLabel={`${nameOf(card)} 빼기`}
                >
                  <Check checked={picked.has(card.id)} />
                  <Text style={[type.body, styles.primary, styles.flex]} numberOfLines={1}>
                    {nameOf(card)}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
            <Button
              label={`묶음에서 빼기 · ${picked.size}개`}
              disabled={!picked.size || busy}
              accessibilityState={{ disabled: !picked.size || busy, busy }}
              onPress={() => {
                const ids = [...picked];
                setManage(null);
                void run('묶음에서 빼지 못했어요', () => store.removeFromBundle(id, ids));
              }}
            />
          </>
        )}
        {manage === 'delete' && (
          <>
            <Text style={[type.caption, styles.secondary]}>
              묶음을 삭제해도 자료 {count}개는 보관함에 그대로 남아요. 다른 묶음과 대상 연결도 바뀌지 않아요.
            </Text>
            <Button
              label="묶음 삭제"
              style={styles.danger}
              onPress={() => {
                setManage(null);
                void run('묶음을 삭제하지 못했어요', async () => {
                  await store.deleteBundle(id);
                  finish.set(id, false);
                  router.back();
                });
              }}
            />
            <Button kind="text" label="취소" onPress={() => setManage(null)} />
          </>
        )}
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

function MenuItem({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.menuItem} onPress={onPress} accessibilityRole="button">
      <Text style={[type.bodyStrong, danger ? styles.dangerText : styles.primary]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  dangerText: { color: colors.statusDangerText },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  pad: { paddingHorizontal: space.s16, paddingBottom: space.s10 },
  thread: { paddingHorizontal: space.s16, paddingVertical: space.s12, gap: space.s14 },
  pair: { gap: space.s6 },
  track: {
    flexDirection: 'row',
    height: space.s6,
    borderRadius: radius.pill,
    overflow: 'hidden',
    backgroundColor: colors.statusNeutralBg,
    marginVertical: space.s4,
  },
  fill: { backgroundColor: colors.actionPrimary },
  sheet: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  found: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  quick: { gap: space.s8, alignItems: 'center' },
  bar: {
    backgroundColor: colors.bgPage,
    borderTopColor: colors.borderSubtle,
    borderTopWidth: size.border,
    paddingHorizontal: space.s12,
    paddingVertical: space.s10,
  },
  safe: { backgroundColor: colors.bgPage },
  menuItem: { alignSelf: 'stretch', paddingVertical: space.s14 },
  removeList: { maxHeight: size.capturePreview },
  removeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  danger: { backgroundColor: colors.statusDangerText },
});
