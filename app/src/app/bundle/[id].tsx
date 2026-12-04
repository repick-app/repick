import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AutoFileReport, AutoFileToggle } from '../../autoFile';
import { FinishAction, useFinished } from '../../bundleFinish';
import { PlanCard, PlanList, PlanShare, planOf, useChecks } from '../../bundlePlan';
import { ActionBar, BackHeader, FailureBand, NameForm, sheetStyles, toggled } from '../../bundles';
import { checkKey } from '../../core/bundlePlan';
import { relativeDay } from '../../core/days';
import { FileNote } from '../../deskReport';
import { store } from '../../core/expo';
import type { BundleCandidate, BundleDetail } from '../../core/store';
import { Button } from '../../design';
import { features } from '../../features';
import { useFixture, useScreenParams } from '../../fixture';
import { Icon } from '../../icons';
import { MaterialCard, serverCard } from '../../materials';
import { TalkBundle } from '../../talkBundle';
import { colors, radius, screenTop, size, space, type } from '../../ui';

/** 상단 실패 안내(Figma M4). 다시 시도하면 같은 일을 한 번 더 한다. */
type Failure = { title: string; retry: () => void };

/**
 * 묶음 상세(Figma M2): 담긴 자료와 ‘•••’ 관리 메뉴(M3: 이름 바꾸기·자료 고르기·빼기·삭제).
 * 빼거나 지워도 자료는 보관함에 남고 다른 묶음·대상 연결은 그대로다.
 */
export default function Bundle() {
  const fixture = useFixture();
  // 묶음 방(features.talkBundleRoom): 묶음 상세는 그 묶음을 두고 에이전트와 이어 가는 대화방이다. 디자인 확인 화면은 원래 상세를 그린다.
  return features.talkBundleRoom && !fixture ? <TalkBundle /> : <ClassicBundle />;
}

function ClassicBundle() {
  const insets = useSafeAreaInsets();
  const { id } = useScreenParams<{ id: string }>();
  const fixture = useFixture();
  const view = fixture?.bundleView;
  const [bundle, setBundle] = useState<BundleDetail | 'unavailable' | null>(fixture?.bundle ?? null);
  const [candidates, setCandidates] = useState<BundleCandidate[]>(
    Array.isArray(fixture?.bundleCandidates) ? fixture.bundleCandidates : [],
  );
  const [menu, setMenu] = useState<'menu' | 'delete' | null>(view?.menu ?? null);
  const [renaming, setRenaming] = useState(!!view?.renaming);
  // null = 고르기 모드가 아님
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [failure, setFailure] = useState<Failure | null>(view?.failure ? { title: view.failure, retry: () => {} } : null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!fixture) void store.bundleOpened(id);
  }, [id, fixture]);
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let current = true;
      const load = () => {
        void store.bundle(id).then((b) => current && setBundle(b));
        // 추가 후보를 못 읽으면 띠만 숨긴다.
        void store.bundleCandidates(id).then((c) => current && setCandidates(c === 'unavailable' ? [] : c));
      };
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [id, fixture]),
  );

  async function run(title: string, work: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch {
      setFailure({ title, retry: () => void run(title, work) });
    } finally {
      setBusy(false);
    }
  }

  const remove = (ids: string[]) =>
    run('묶음에서 빼지 못했어요', async () => {
      await store.removeFromBundle(id, ids);
      setPicked(null);
    });
  const destroy = () =>
    run('묶음을 삭제하지 못했어요', async () => {
      await store.deleteBundle(id);
      finish.set(id, false);
      router.back();
    });

  // 묶음 쓰기(features.bundleChecklist): 담긴 자료를 챙길 것 목록으로 보인다. 디자인 확인 화면은 원래 목록을 그린다.
  const cards = bundle && bundle !== 'unavailable' ? bundle.materials.map(serverCard) : [];
  const checks = useChecks(cards.map(checkKey));
  const plan = features.bundleChecklist && !fixture ? planOf(cards, checks.isDone) : null;
  // 묶음 끝내기(features.bundleFinish): 끝낸 묶음은 머리 카드가 정리해 말하고 추가 후보 안내를 멈춘다.
  const finish = useFinished([id]);
  const finishedAt = features.bundleFinish && plan ? (finish.at[id] ?? null) : null;

  const top = { paddingTop: screenTop(insets.top) };
  if (bundle === null) return <View style={styles.screen} />;
  if (bundle === 'unavailable') {
    return (
      <View style={[styles.screen, styles.content, top]}>
        <BackHeader title="" />
        <Text style={[type.body, styles.empty]}>묶음을 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
      </View>
    );
  }

  const count = bundle.materials.length;
  const chosen = picked ? bundle.materials.filter((m) => picked.has(m.id)).map((m) => m.id) : [];
  const toggle = (mid: string) => setPicked((s) => toggled(s, mid));
  // 이름을 바꾸는 동안은 정보 줄과 추가 후보 띠를 숨긴다(M4).
  const plain = !picked && !renaming;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, top]} keyboardShouldPersistTaps="handled">
        <BackHeader
          title={picked ? `${chosen.length}개 선택` : bundle.name}
          right={
            picked ? (
              <Pressable onPress={() => setPicked(null)} accessibilityRole="button" hitSlop={8}>
                <Text style={[type.label, styles.link]}>취소</Text>
              </Pressable>
            ) : (
              <Pressable onPress={() => setMenu('menu')} accessibilityRole="button" accessibilityLabel="묶음 관리" hitSlop={8}>
                {features.unifiedHeads ? (
                  <Icon name="more" color={colors.textSecondary} size={size.icon} />
                ) : (
                  <Text style={[type.heading, styles.secondary]}>•••</Text>
                )}
              </Pressable>
            )
          }
        />
        {failure && (
          <FailureBand
            title={failure.title}
            body="묶음과 자료는 그대로예요. 연결이 돌아오면 다시 시도해 주세요."
            onRetry={failure.retry}
            busy={busy}
          />
        )}
        {renaming && (
          <NameForm
            label="이름 바꾸기"
            initial={view?.renaming?.name ?? bundle.name}
            initialFailed={view?.renaming?.failed}
            submit="저장"
            failedText="이름을 저장하지 못했어요. 입력한 이름은 그대로 두었어요."
            onSubmit={async (name) => {
              await store.renameBundle(id, name);
              setRenaming(false);
              setFailure(null);
            }}
            onCancel={() => setRenaming(false)}
          />
        )}
        {plain && (
          <View style={styles.row}>
            <Text style={[type.caption, styles.meta]}>
              자료 {count} · {bundle.origin === 'manual' ? '내가 만든 묶음' : '제안으로 만든 묶음'}
              {finishedAt ? ` · ${relativeDay(finishedAt)} 끝냄` : ''}
            </Text>
            <Pressable
              onPress={() => router.navigate({ pathname: '/library', params: { pick: id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={[type.label, styles.link]}>＋ 자료 추가</Text>
            </Pressable>
          </View>
        )}
        {/* 묶음에 자동으로 담기(features.autoFile): 켜 두면 추가 후보를 묻지 않고 담고 여기에 알린다. */}
        {plain && features.autoFile && !fixture && !finishedAt && <AutoFileToggle id={id} />}
        {/* 에이전트 자리의 배치(features.oneDesk): 알아서 담은 일을 다른 화면의 에이전트 자리와 같은 모양으로 말한다. */}
        {plain && !fixture && (features.oneDesk ? <FileNote bundleId={id} /> : <AutoFileReport bundleId={id} />)}
        {plain && !finishedAt && candidates.length > 0 && (
          // 추가 후보 띠(Figma M9 진입): 고른 자료만 넣는다.
          <Pressable
            style={[styles.row, styles.candidates]}
            onPress={() => router.push({ pathname: '/bundle-candidates/[id]', params: { id, name: bundle.name } })}
            accessibilityRole="button"
            accessibilityLabel={`추가 후보 ${candidates.length} · 이 묶음과 관련 있어 보이는 새 자료가 있어요, 보기`}
          >
            <Text style={[type.label, styles.candidatesText]}>넣을 만한 새 자료 {candidates.length}개가 있어요</Text>
            <Text style={[type.label, styles.link]}>검토</Text>
          </Pressable>
        )}
        {plain && plan && count > 0 && (
          <PlanCard plan={plan} finished={!!finishedAt}>
            {features.bundleShare && <PlanShare name={bundle.name} plan={plan} isDone={checks.isDone} />}
            {features.bundleFinish && (
              <FinishAction
                finished={!!finishedAt}
                ready={plan.counts.done >= plan.counts.total}
                onChange={(on) => finish.set(id, on)}
              />
            )}
          </PlanCard>
        )}
        {count === 0 ? (
          <Text style={[type.body, styles.empty]}>{'아직 담긴 자료가 없어요.\n‘＋ 자료 추가’로 보관함에서 골라 담아 보세요.'}</Text>
        ) : plan && !picked ? (
          <PlanList plan={plan} isDone={checks.isDone} onToggle={checks.toggle} />
        ) : (
          <View style={styles.list}>
            {bundle.materials.map((m) =>
              picked ? (
                <MaterialCard key={m.id} card={serverCard(m)} selected={picked.has(m.id)} onPress={() => toggle(m.id)} />
              ) : (
                <MaterialCard key={m.id} card={serverCard(m)} />
              ),
            )}
          </View>
        )}
        {count > 0 && plain && (
          <Text style={[type.caption, styles.meta]}>
            ‘•••’ → ‘자료 고르기 · 빼기’로 이 묶음에서만 뺍니다. 원본 자료는 보관함에 남아요.
          </Text>
        )}
      </ScrollView>
      {picked && (
        <ActionBar>
          <Button
            label={`묶음에서 빼기 · ${chosen.length}개`}
            disabled={!chosen.length || busy}
            onPress={() => void remove(chosen)}
            accessibilityState={{ disabled: !chosen.length || busy, busy }}
          />
        </ActionBar>
      )}
      <Modal visible={menu !== null} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <View style={sheetStyles.root}>
          <Pressable style={sheetStyles.scrim} onPress={() => setMenu(null)} accessibilityRole="button" accessibilityLabel="닫기" />
          <View style={[sheetStyles.sheet, styles.menu]}>
            <View style={sheetStyles.handle} />
            <MenuItem
              label="이름 바꾸기"
              onPress={() => {
                setMenu(null);
                setRenaming(true);
              }}
            />
            <MenuItem
              label="자료 고르기 · 빼기"
              onPress={() => {
                setMenu(null);
                setPicked(new Set());
              }}
            />
            <MenuItem label="묶음 삭제" danger onPress={() => setMenu('delete')} />
            {menu === 'delete' && (
              <>
                <View style={styles.deleteNote}>
                  <Text style={[type.caption, styles.secondary]}>
                    묶음을 삭제해도 자료 {count}개는 보관함에 그대로 남아요. 다른 묶음과 대상 연결도 바뀌지 않아요.
                  </Text>
                </View>
                <Button
                  label="묶음 삭제"
                  style={[styles.fill, styles.danger]}
                  onPress={() => {
                    setMenu(null);
                    void destroy();
                  }}
                />
              </>
            )}
            <Button kind="text" label="취소" style={styles.fill} onPress={() => setMenu(null)} />
          </View>
        </View>
      </Modal>
    </View>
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
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 120, gap: space.s16 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  link: { color: colors.actionPrimary },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  meta: { flex: 1, color: colors.textMuted },
  candidates: {
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  candidatesText: { flex: 1, color: colors.statusInfoText },
  list: { gap: space.s10 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 80 },
  menu: { gap: space.s14, alignItems: 'center' },
  menuItem: { alignSelf: 'stretch', paddingVertical: space.s14 },
  dangerText: { color: colors.statusDangerText },
  deleteNote: {
    alignSelf: 'stretch',
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  fill: { alignSelf: 'stretch' },
  danger: { backgroundColor: colors.statusDangerText },
});
