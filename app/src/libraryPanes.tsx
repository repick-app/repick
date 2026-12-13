import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { GrowToggle, useGrowth } from './agentCategories';
import { deskStyle } from './agentDesk';
import { useFileReports } from './autoFile';
import { useChecks } from './bundlePlan';
import { checkKey, doneLabel } from './core/bundlePlan';
import { bundleEmoji, categoryEmoji } from './core/categories';
import type { FacetIndex, Group } from './core/groups';
import { doneSplit, listText } from './core/libraryDone';
import { memoBody } from './core/memoWall';
import { type MyCategory, withMine } from './core/myCategories';
import { FileSay } from './deskReport';
import { Chip } from './design';
import { features } from './features';
import { viewGroups } from './groupViews';
import { BundleAdd, type BundleGroup, BundleManage, BundleNone, BundleNotes, BundleTop, useLibraryBundles } from './libraryBundles';
import { freshCounts } from './core/libraryDesk';
import { FreshGlow, LibraryDesk, useFresh } from './libraryDesk';
import { BudgetBanner, type Card, OfflineBanner } from './materials';
import { titleOf } from './memoWall';
import { CategoryAdd, CategoryEmpty, CategoryForm, CategoryManage, useMyCategories, wordsOf } from './myCategories';
import { openMemo } from './peek';
import { Recommend, useRecommend } from './recommend';
import { colors, heldOpacity, radius, screenTop, size, space, type } from './ui';

type Axis = 'kind' | 'region' | 'bundle';
const AXES: { key: Axis; label: string }[] = [
  { key: 'kind', label: '종류별' },
  { key: 'region', label: '지역별' },
  // 보관함의 묶음(features.libraryBundles): 내가 묶은 것도 나누는 기준 하나다(libraryBundles.tsx).
  ...(features.libraryBundles ? [{ key: 'bundle' as const, label: '묶음별' }] : []),
];
/** 마지막으로 고른 기준과, 기준마다 마지막으로 연 카테고리(앱을 쓰는 동안 기억한다). 묶음은 이름이 아니라 ID로 기억한다. */
let lastAxis: Axis = 'kind';
const lastName: Record<Axis, string | undefined> = { kind: undefined, region: undefined, bundle: undefined };

/** 다음에 보관함을 열 때 이 묶음을 고른 채로 보인다(메모를 담은 뒤 그 묶음으로 갈 때). */
export function showBundle(id: string) {
  lastAxis = 'bundle';
  lastName.bundle = id;
}

/** mine: 더한 카테고리(내 카테고리, features.myCategories) */
type PaneGroup = Group<Card> & Partial<BundleGroup> & { mine?: MyCategory };
const NO_CATEGORIES: MyCategory[] = [];
const keyOf = (g: PaneGroup) => g.id ?? g.name;

/** 줄의 둘째 줄: 내가 적은 글의 첫 줄, 없으면 자세한 종류와 지역 */
function lineOf(card: Card, title: string): string {
  const mine = card.kind === 'image' ? '' : memoBody(card.given, title).split('\n')[0];
  return mine || [card.targetKind, card.region].filter(Boolean).join(' · ');
}

/**
 * 기능 ‘정리함’(features.libraryPanes): 보관함 한 화면에 카테고리와 그 안의 메모가 함께 보인다.
 * - 왼쪽 줄: 에이전트가 나눈 카테고리(그림 · 이름 · 수). 위의 ‘종류별’·‘지역별’로 나누는 기준을 바꾼다.
 * - 오른쪽: 고른 카테고리의 메모가 한 줄씩(이름 · 적은 글 한 줄 · 사진) 놓인다.
 *   종류로 나눴으면 그 안을 지역으로, 지역으로 나눴으면 그 안을 종류로 한 번 더 나눠 작은 제목을 단다.
 * - 줄을 누르면 그 메모가 꺼내 보기로 열리고, 옆으로 밀어 같은 카테고리의 다음 메모를 본다. 길게 누르면 고정·묶음에 담기·지우기.
 * 카테고리를 눌러 다른 화면으로 들어갔다 나오지 않는다. 타일과 그 뒤의 서랍(함께 붙은 태그로 좁히기)은 이 화면이 대신한다.
 * 보관함에서 챙기기(features.libraryDone): 남은 것이 위, 챙긴 것(가 본 곳·산 것)은 맨 아래 구획에 흐리게 놓인다.
 *   이름 줄의 ‘보내기’로 보이는 목록을 글로 보낸다. 챙긴 표시는 줄을 길게 누르거나 꺼내 본 화면에서 한다.
 */
export function LibraryPanes({
  cards,
  facets,
  kinds,
  regions,
  onHold,
  onSelect,
}: {
  cards: Card[];
  facets: FacetIndex | null;
  /** 종류·지역으로 나눈 그룹(묶어 보기와 같은 값) */
  kinds: Group<Card>[];
  regions: Group<Card>[];
  onHold: (card: Card) => void;
  /** 보이는 카테고리의 메모를 놓고 고르기를 연다 */
  onSelect: (ids: string[]) => void;
}) {
  const insets = useSafeAreaInsets();
  const [axis, setAxisState] = useState<Axis>(lastAxis);
  const [, redraw] = useState(0);
  // 다른 화면에서 고를 기준을 정하고 왔으면(showBundle) 그것으로 맞춘다.
  useFocusEffect(useCallback(() => setAxisState(lastAxis), []));
  const mine = features.libraryBundles ? useLibraryBundles(cards, facets) : null;
  const [creating, setCreating] = useState(false);
  // 내 카테고리(features.myCategories): 종류별에 더한 카테고리를 얹는다. 거기에 든 메모는 원래 카테고리에서 빠진다.
  const own = features.myCategories ? useMyCategories() : NO_CATEGORIES;
  const sorted: PaneGroup[] = own.length ? withMine(kinds, own, cards, (card) => wordsOf(card, facets)) : kinds;
  const groups: PaneGroup[] = axis === 'kind' ? sorted : axis === 'region' ? regions : (mine?.groups ?? []);
  const group = groups.find((g) => keyOf(g) === lastName[axis]) ?? groups[0];
  const bundle = axis === 'bundle' && group?.id ? (group as BundleGroup) : null;
  const custom = axis === 'kind' ? group?.mine : undefined;
  // 챙긴 표시(features.doneMark): 가 본 곳·산 것은 줄에 그렇게 적는다(할 일 탭·꺼내 보기에서 표시한 값).
  // 보관함에서 챙기기(features.libraryDone): 카테고리를 바꿀 때 줄이 자리를 옮기지 않게 모든 메모의 표시를 한 번에 읽는다.
  const sink = features.libraryDone && features.doneMark;
  const checks = useChecks(!features.doneMark ? [] : sink ? cards.map(checkKey) : group ? group.cards.map(checkKey) : []);
  const pick = (name?: string) => {
    lastName[axis] = name;
    redraw((n) => n + 1);
  };
  // 보관함의 에이전트 자리(features.libraryDesk): 마지막으로 본 뒤에 에이전트가 새로 넣어 둔 메모를 카테고리와 줄에 표시한다.
  const seen = useFresh(cards, features.libraryDesk);
  // 추천과 승인(features.agentApprove): 추천을 에이전트 자리에서 승인한다. 방금 승인해 넣은 메모는 그 묶음에서 새로 넣은 줄로 보인다.
  const rec = features.agentApprove ? useRecommend(bundle?.id) : null;
  const fresh = axis === 'bundle' && rec?.lit.size ? new Set([...seen, ...rec.lit]) : seen;
  // 그 묶음을 바로 보인다(승인한 묶음 · 에이전트가 알아서 담은 묶음).
  const toBundle = (id: string) => {
    showBundle(id);
    setAxisState('bundle');
  };
  // 에이전트 자리의 배치(features.oneDesk): 추천은 늘 에이전트 표시와 함께 혼자 놓이고, 메모를 읽기 전에는 그리지 않는다.
  const recommend =
    rec?.any && !(features.oneDesk && !cards.length) ? (
      <Recommend recs={rec.recs} mark={features.oneDesk || axis === 'bundle' || !features.libraryDesk} onApproved={toBundle} />
    ) : null;
  // 한 번에 한 가지만 말한다: 방금 승인한 것 → 알아서 담은 것 → 추천. 아무것도 없으면 넣어 둔 곳을 말한다(LibraryDesk).
  const filed = features.oneDesk ? useFileReports() : [];
  // 에이전트의 카테고리(features.agentCategories): 만든 카테고리는 한 일로 먼저 말하고, 만들자는 물음은 종류별을 볼 때 묶음 추천보다 먼저 놓는다.
  const names = new Map(cards.map((card) => [card.id, titleOf(card)]));
  const growth =
    features.agentCategories && features.myCategories
      ? useGrowth(
          sorted,
          facets,
          (id) => names.get(id) ?? '',
          (key) => {
            lastAxis = 'kind';
            lastName.kind = key;
            setAxisState('kind');
            redraw((n) => n + 1);
          },
        )
      : null;
  const asks = axis === 'kind' ? (growth?.ask ?? recommend) : (recommend ?? growth?.ask ?? null);
  const say =
    !features.oneDesk || !cards.length ? null : rec?.done ? recommend : filed[0] ? <FileSay report={filed[0]} onOpen={toBundle} /> : (growth?.made ?? asks);
  const deskGroups = groups.map((g) => ({ key: keyOf(g), name: g.name, ids: g.cards.map((card) => card.id) }));
  const freshIn = freshCounts(deskGroups, fresh);
  const setAxis = (next: Axis) => {
    lastAxis = next;
    setAxisState(next);
    setCreating(false);
  };
  // 고른 카테고리 안을 다른 기준으로 한 번 더 나눈다. 하나로만 나뉘면 작은 제목 없이 놓는다.
  // 묶음은 내가 고른 몇 개라 더 나누지 않는다.
  // 보관함에서 챙기기: 남은 것만 나누고, 챙긴 것은 맨 아래 구획 하나로 모은다.
  const split = group && sink ? doneSplit(group.cards, checks.isDone) : { left: group?.cards ?? [], done: [], past: '' };
  const inside = group && axis !== 'bundle' ? viewGroups(axis === 'kind' ? 'region' : 'kind', split.left, facets) : [];
  // 지역 안을 종류로 나눌 때도 더한 카테고리를 쓴다(종류별에서 보는 것과 같은 이름으로 나뉘게).
  const parts = axis === 'region' && own.length ? withMine(inside, own, split.left, (card) => wordsOf(card, facets)).filter((part) => part.cards.length) : inside;
  const sections: { name: string; cards: Card[]; done?: boolean }[] = [
    ...(parts.length > 1 ? parts : split.left.length ? [{ name: '', cards: split.left }] : []),
    ...(split.done.length ? [{ name: split.past, cards: split.done, done: true }] : []),
  ];
  const order = sections.flatMap((section) => section.cards.map((card) => card.id));
  const send = (g: PaneGroup) =>
    // 공유 창을 닫거나 열지 못해도 목록은 그대로다.
    void Share.share({
      message: listText(
        g.name,
        g.cards,
        g.cards.map((card) => ({
          name: titleOf(card),
          detail: [card.targetKind, axis === 'region' ? null : card.region].filter(Boolean).join(' · ') || undefined,
          done: checks.isDone(checkKey(card)),
        })),
      ),
    }).catch(() => {});

  return (
    <View style={[styles.screen, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.top}>
        <View style={styles.header}>
          <Text style={[type.title, styles.primary, styles.flex]} accessibilityRole="header">
            보관함
          </Text>
          {group && order.length > 0 && (
            <Pressable onPress={() => onSelect(order)} accessibilityRole="button" accessibilityLabel={`${group.name} 메모 고르기`} hitSlop={8}>
              <Text style={[type.label, styles.action]}>선택</Text>
            </Pressable>
          )}
        </View>
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        {cards.length > 0 && (
          <View style={styles.axes} accessibilityRole="tablist">
            {AXES.map(({ key, label }) => (
              <Chip
                key={key}
                compact
                variant={axis === key ? 'selected' : 'page'}
                label={key === 'bundle' && mine?.asks && !features.agentApprove ? `${label} · 제안 ${mine.asks}` : label}
                onPress={() => setAxis(key)}
                accessibilityRole="tab"
                accessibilityState={{ selected: axis === key }}
              />
            ))}
          </View>
        )}
        {say ? (
          <View style={deskStyle}>{say}</View>
        ) : (
          <>
            {features.libraryDesk && axis !== 'bundle' && (
              <LibraryDesk axis={axis} groups={deskGroups} cards={cards} fresh={fresh} onJump={pick}>
                {recommend}
              </LibraryDesk>
            )}
            {recommend && (axis === 'bundle' || !features.libraryDesk) && <View style={deskStyle}>{recommend}</View>}
          </>
        )}
        {axis === 'bundle' && mine && (
          <BundleTop
            questions={mine.questions}
            creating={creating}
            onCreated={(id) => {
              lastName.bundle = id;
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        )}
        {axis === 'kind' && features.myCategories && creating && (
          <CategoryForm
            taken={sorted.map((g) => ({ key: keyOf(g), name: g.name }))}
            onCreated={(key) => {
              lastName.kind = key;
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          >
            {features.agentCategories && <GrowToggle />}
          </CategoryForm>
        )}
      </View>
      {group ? (
        <View style={styles.panes}>
          <View style={styles.rail}>
          <ScrollView style={styles.flex} contentContainerStyle={styles.railContent} showsVerticalScrollIndicator={false}>
            {groups.map((g) => {
              const on = keyOf(g) === keyOf(group);
              return (
                <Pressable
                  key={keyOf(g)}
                  style={[styles.cat, on && styles.catOn, g.finished && styles.held]}
                  onPress={() => pick(keyOf(g))}
                  accessibilityRole="tab"
                  accessibilityLabel={[`${g.name}, 메모 ${g.cards.length}개`, freshIn.get(keyOf(g)) ? `새로 넣어 둔 메모 ${freshIn.get(keyOf(g))}개` : ''].filter(Boolean).join(', ')}
                  accessibilityState={{ selected: on }}
                >
                  <Text style={type.heading}>{axis === 'bundle' ? bundleEmoji(g.name) : categoryEmoji(axis, g.name)}</Text>
                  <Text style={[type.caption, on ? styles.action : styles.secondary, styles.center]} numberOfLines={2}>
                    {g.name}
                  </Text>
                  {freshIn.get(keyOf(g)) ? (
                    <Text style={[type.caption, styles.action]}>
                      {g.cards.length} · 새 {freshIn.get(keyOf(g))}
                    </Text>
                  ) : (
                    <Text style={[type.caption, styles.muted]}>{g.cards.length}</Text>
                  )}
                </Pressable>
              );
            })}
            {axis === 'bundle' && <BundleAdd onPress={() => setCreating(true)} />}
          </ScrollView>
          {/* 내 카테고리(features.myCategories): 줄이 길어도 늘 보이게 줄 아래에 붙여 둔다. */}
          {axis === 'kind' && features.myCategories && <CategoryAdd onPress={() => setCreating(true)} />}
          </View>
          {/* 카테고리를 바꾸면 목록은 맨 위부터 다시 보인다. */}
          <ScrollView key={`${axis}:${keyOf(group)}`} style={styles.flex} contentContainerStyle={styles.list}>
            <View style={styles.titleRow}>
              <Text style={[type.heading, styles.primary, styles.shrink]} accessibilityRole="header" numberOfLines={1}>
                {group.name}
              </Text>
              <Text style={[type.body, styles.muted, styles.flex]}>{group.cards.length}</Text>
              {/* 묶음은 ‘관리’로 여는 묶음 상세에서 보낸다. */}
              {sink && !bundle && group.cards.length > 0 && (
                <Pressable onPress={() => send(group)} accessibilityRole="button" accessibilityLabel={`${group.name} 목록을 글로 보내기`} hitSlop={8}>
                  <Text style={[type.label, styles.action]}>보내기</Text>
                </Pressable>
              )}
              {bundle && <BundleManage group={bundle} />}
              {custom && <CategoryManage category={custom} onGone={() => pick()} />}
            </View>
            {bundle && <BundleNotes group={bundle} />}
            {custom && group.cards.length === 0 && <CategoryEmpty />}
            {sections.map((section) => (
              <View key={section.done ? 'done' : section.name} style={styles.section}>
                {section.name ? (
                  <Text style={[type.label, styles.muted]} accessibilityRole="header">
                    {section.name} {section.cards.length}
                  </Text>
                ) : null}
                <View style={styles.rows}>
                  {section.cards.map((card, i) => {
                    const title = titleOf(card);
                    // 챙긴 것 구획에서는 구획 이름이 말해 주므로 줄마다 적지 않는다.
                    const done = !section.done && checks.isDone(checkKey(card)) ? doneLabel(card.targetType) : null;
                    const line = [card.badge?.replace('저장됨 · ', ''), done, lineOf(card, title)].filter(Boolean).join(' · ');
                    const isFresh = fresh.has(card.id);
                    return (
                      <View key={card.id}>
                        {i > 0 && <View style={styles.divider} />}
                        <Pressable
                          style={[styles.row, section.done && styles.held]}
                          onPress={() => openMemo(card.id, order)}
                          onLongPress={() => onHold(card)}
                          delayLongPress={350}
                          accessibilityRole="button"
                          accessibilityLabel={[title, isFresh ? '새로 넣음' : '', section.done ? doneLabel(card.targetType) : '', line].filter(Boolean).join(', ')}
                          accessibilityHint="길게 누르면 고정하거나 묶음에 담거나 지울 수 있어요"
                        >
                          {/* 에이전트가 새로 넣어 둔 줄은 바탕이 두 번 반짝인다. */}
                          {isFresh && <FreshGlow />}
                          <View style={styles.rowBody}>
                            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                              {title}
                            </Text>
                            {line || isFresh ? (
                              <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
                                {isFresh && <Text style={styles.action}>새로 넣음{line ? ' · ' : ''}</Text>}
                                {line}
                              </Text>
                            ) : null}
                          </View>
                          {card.image && <Image source={card.image} style={styles.thumb} accessibilityIgnoresInvertColors />}
                        </Pressable>
                      </View>
                    );
                  })}
                </View>
              </View>
            ))}
          </ScrollView>
        </View>
      ) : axis === 'bundle' ? (
        <BundleNone unavailable={!!mine?.unavailable} creating={creating} onCreate={() => setCreating(true)} />
      ) : (
        <Text style={[type.body, styles.muted, styles.empty]}>아직 나눠 둘 메모가 없어요.{'\n'}메모 탭에서 맡기면 여기에 종류와 지역으로 나뉘어요.</Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  center: { textAlign: 'center' },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  top: { paddingHorizontal: space.s16, paddingBottom: space.s12, gap: space.s12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16 },
  axes: { flexDirection: 'row', gap: space.s6 },
  panes: { flex: 1, flexDirection: 'row' },
  rail: { width: size.categoryRail },
  railContent: { paddingLeft: space.s8, paddingBottom: space.s32, gap: space.s4 },
  cat: { alignItems: 'center', gap: space.s2, paddingVertical: space.s10, paddingHorizontal: space.s4, borderRadius: radius.control },
  catOn: { backgroundColor: colors.bgPage },
  held: { opacity: heldOpacity },
  list: { paddingLeft: space.s10, paddingRight: space.s16, paddingBottom: space.s32, gap: space.s14 },
  titleRow: { flexDirection: 'row', alignItems: 'baseline', gap: space.s8, paddingTop: space.s8 },
  section: { gap: space.s8 },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s2 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  rowBody: { flex: 1, gap: space.s2 },
  thumb: { width: size.pendingThumb, height: size.pendingThumb, borderRadius: radius.thumb, backgroundColor: colors.bgWallpaper },
  empty: { textAlign: 'center', paddingTop: space.s32, paddingHorizontal: space.s16 },
});
