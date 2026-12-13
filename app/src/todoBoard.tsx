import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { AutoFileReport } from './autoFile';
import { NameForm } from './bundles';
import { doneLabel, PLAN_WORDS, shareText } from './core/bundlePlan';
import { store } from './core/expo';
import { placeArea, TODO_KINDS, type TodoItem, type TodoKind, todoHeadline, todoItems, todoSections } from './core/todo';
import { Chip } from './design';
import { features } from './features';
import { Icon } from './icons';
import { type Card, cardTitle } from './materials';
import { openMemo } from './peek';
import { openPlaceMap } from './placeMap';
import { Rooms, useBundleRows } from './talkBundles';
import { colors, heldOpacity, radius, screenTop, size, space, type } from './ui';

type Tab = TodoKind | 'bundles';
// 보관함의 묶음(features.libraryBundles): 묶음은 보관함의 ‘묶음별’에 있다. 이 탭에는 챙길 것만 남는다.
const BUNDLES_HERE = !(features.libraryBundles && features.libraryPanes);
/** 마지막으로 본 목록(앱을 쓰는 동안 기억한다) */
let lastTab: Tab | null = null;

const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/**
 * 기능 ‘할 일’(features.todoTab): 묶음 탭을 맡긴 메모로 저절로 만들어지는 챙길 것 목록으로 바꾼다.
 * 묶음은 내가 만들고 골라 담아야 쓸모가 생겼다. 이 탭은 아무것도 하지 않아도 채워진다.
 * - 머리 한 줄: 무엇이 얼마나 남았는지(‘갈 곳 9곳 · 살 것 1개가 남았어요’).
 * - 칩: 갈 곳 · 살 것 · 볼 것(에이전트가 장소·상품·콘텐츠로 구분한 메모) · 묶음(내가 따로 골라 묶어 둔 것).
 * - 목록: 갈 곳은 지역마다 나뉜다. 줄 앞의 ○를 누르면 가 본 곳·산 것으로 표시되어 아래로 내려가고,
 *   줄을 누르면 그 메모를 꺼내 본다. 장소는 ‘지도’로 네이버 지도를, 링크는 ‘열기’로 그 주소를 바로 연다.
 *   지역 제목의 ‘보내기’로 그 목록을 글로 보낸다(같이 갈 사람에게).
 * 챙긴 표시는 묶음 상세·대상 상세의 진행 상태와 같은 값이다(이 기기에만 저장된다).
 * 묶음 목록·새 묶음·묶음 제안은 ‘묶음’ 칩 안으로 간다. 묶음 상세는 그대로다.
 * 보관함의 묶음(features.libraryBundles)이 켜져 있으면 ‘묶음’ 칩은 없고 묶음은 보관함의 ‘묶음별’에 있다.
 */
export function TodoBoard() {
  const insets = useSafeAreaInsets();
  const { bundles, ready, active, finished, checks, cards, facets } = useBundleRows(true);
  const [picked, setPicked] = useState<Tab | null>(lastTab);
  const [creating, setCreating] = useState(false);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );

  const lists = TODO_KINDS.map((kind) => {
    const items = todoItems(cards, kind);
    return { kind, items, total: items.length, done: items.filter((i) => checks.isDone(i.key)).length };
  }).filter((list) => list.total > 0);
  const headline = todoHeadline(lists);
  // 고른 목록이 없어졌거나 처음이면 남은 것이 있는 첫 목록, 할 일이 없으면 묶음이다.
  const tab: Tab =
    picked && (picked === 'bundles' || lists.some((l) => l.kind === picked))
      ? picked
      : ((lists.find((l) => l.total > l.done) ?? lists[0])?.kind ?? 'bundles');
  const pick = (next: Tab) => {
    lastTab = next;
    setPicked(next);
    setCreating(false);
  };
  const list = lists.find((l) => l.kind === tab);

  const regionOf = (card: Card) => facets?.byId.get(card.id)?.regions[0] ?? (card.region ? { name: card.region, parent: null } : null);
  const sections = list ? todoSections(list.items, checks.isDone, list.kind === 'place' ? (card) => placeArea(regionOf(card)).area : undefined) : null;
  // 꺼내 보기에서 옆으로 넘길 순서: 보이는 순서 그대로
  const order = sections ? [...sections.left.flatMap((s) => s.items), ...sections.done].map((i) => i.card.id) : [];
  const detailOf = (item: TodoItem<Card>) =>
    [
      item.card.targetKind,
      list?.kind === 'place' ? placeArea(regionOf(item.card)).spot : null,
      item.more ? `메모 ${item.more + 1}개` : null,
    ]
      .filter(Boolean)
      .join(' · ');
  const row = (item: TodoItem<Card>, i: number) => (
    <View key={item.key}>
      {i > 0 && <View style={styles.divider} />}
      <TodoRow
        card={item.card}
        detail={detailOf(item)}
        done={checks.isDone(item.key)}
        onToggle={() => checks.toggle(item.key)}
        onOpen={() => openMemo(item.card.id, order)}
      />
    </View>
  );
  const send = (name: string, kind: TodoKind, items: TodoItem<Card>[]) =>
    // 공유 창을 닫거나 열지 못해도 목록은 그대로다.
    void Share.share({
      message: shareText(name, kind, items.map((item) => ({ name: nameOf(item.card), detail: detailOf(item) || undefined, done: false }))),
    }).catch(() => {});

  const questions = suggestionRows(null, ready).filter((r) => r.key.startsWith('q:'));
  const asks = questions.length + active.filter((r) => r.unread > 0).length;
  const count = active.length + finished.length;
  const open = (id: string) => router.push({ pathname: '/bundle/[id]', params: { id } });

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]} keyboardShouldPersistTaps="handled">
      <View style={styles.head}>
        <Text style={[type.title, styles.primary]} accessibilityRole="header">
          할 일
        </Text>
        <Text style={[type.body, styles.secondary]} accessibilityLiveRegion="polite">
          {headline || '장소·상품·볼거리를 맡기면 여기에 갈 곳·살 것·볼 것으로 모여요.'}
        </Text>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs} accessibilityRole="tablist">
        {lists.map((l) => {
          const left = l.total - l.done;
          return (
            <Chip
              key={l.kind}
              variant={tab === l.kind ? 'selected' : 'page'}
              label={`${PLAN_WORDS[l.kind].todo}${left ? ` ${left}` : ''}`}
              onPress={() => pick(l.kind)}
              accessibilityRole="tab"
              accessibilityLabel={`${PLAN_WORDS[l.kind].todo}, ${left}${PLAN_WORDS[l.kind].unit} 남음`}
              accessibilityState={{ selected: tab === l.kind }}
            />
          );
        })}
        {BUNDLES_HERE && (
          <Chip
            variant={tab === 'bundles' ? 'selected' : 'page'}
            label={`묶음${count ? ` ${count}` : ''}${asks ? ` · 제안 ${asks}` : ''}`}
            onPress={() => pick('bundles')}
            accessibilityRole="tab"
            accessibilityState={{ selected: tab === 'bundles' }}
          />
        )}
      </ScrollView>
      {list && sections ? (
        <>
          {sections.left.map((section) => {
            const words = PLAN_WORDS[list.kind];
            return (
              <View key={section.name} style={styles.block}>
                <View style={styles.label}>
                  <Text style={[type.label, styles.secondary, styles.flex]} accessibilityRole="header">
                    {section.name || words.todo} · {section.items.length}
                    {words.unit}
                  </Text>
                  <Pressable
                    onPress={() => send(section.name || '내 목록', list.kind, section.items)}
                    accessibilityRole="button"
                    accessibilityLabel={`${section.name || words.todo} 목록을 글로 보내기`}
                    hitSlop={8}
                  >
                    <Text style={[type.label, styles.action]}>보내기</Text>
                  </Pressable>
                </View>
                <View style={styles.list}>{section.items.map(row)}</View>
              </View>
            );
          })}
          {sections.done.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.label, styles.muted]} accessibilityRole="header">
                {PLAN_WORDS[list.kind].past} · {sections.done.length}
              </Text>
              <View style={styles.list}>{sections.done.map(row)}</View>
            </View>
          )}
        </>
      ) : !BUNDLES_HERE ? null : (
        <>
          <View style={styles.label}>
            <Text style={[type.label, styles.secondary, styles.flex]}>여행·선물처럼 따로 챙길 것만 골라 묶어 둔 곳이에요.</Text>
            {bundles !== 'unavailable' && !creating && (
              <Pressable onPress={() => setCreating(true)} accessibilityRole="button" accessibilityLabel="새 묶음 만들기" hitSlop={8}>
                <Text style={[type.label, styles.action]}>＋ 새 묶음</Text>
              </Pressable>
            )}
          </View>
          {creating && (
            <NameForm
              label="새 묶음"
              submit="만들기"
              failedText="묶음을 만들지 못했어요. 입력한 이름은 그대로 두었어요."
              onSubmit={async (name) => {
                const id = await store.createBundle(name);
                setCreating(false);
                open(id);
              }}
              onCancel={() => setCreating(false)}
            />
          )}
          {questions.map((q) => (
            <Pressable key={q.key} style={styles.asked} onPress={q.onPress} accessibilityRole="button" accessibilityLabel={`${q.title}, 보고 정하기`}>
              <Text style={[type.label, styles.info, styles.flex]} numberOfLines={2}>
                {q.title}
              </Text>
              <Text style={[type.label, styles.info]}>보고 정하기</Text>
              <Icon name="chev-alt" color={colors.statusInfoText} size={size.icon14} />
            </Pressable>
          ))}
          <AutoFileReport />
          {bundles === 'unavailable' ? (
            <Text style={[type.body, styles.muted, styles.empty]}>연결되면 묶음을 볼 수 있어요.</Text>
          ) : bundles && !count ? (
            !creating && <Text style={[type.body, styles.muted, styles.empty]}>아직 묶음이 없어요. 이름만 정하면 바로 만들 수 있어요.</Text>
          ) : (
            <>
              {active.length > 0 && <Rooms rows={active} onOpen={open} square />}
              {finished.length > 0 && (
                <View style={styles.block}>
                  <Text style={[type.label, styles.muted]} accessibilityRole="header">
                    끝낸 묶음 · {finished.length}
                  </Text>
                  <Rooms rows={finished} onOpen={open} square />
                </View>
              )}
            </>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** 할 일 한 줄: ○ · 이름과 종류 · 바로 쓰는 칩(장소는 지도, 링크는 열기). 챙긴 줄은 흐리게, 칩 없이 보인다. */
function TodoRow({ card, detail, done, onToggle, onOpen }: { card: Card; detail: string; done: boolean; onToggle: () => void; onOpen: () => void }) {
  const name = nameOf(card);
  const url = card.kind === 'link' ? card.given : undefined;
  return (
    <View style={styles.row}>
      <Pressable
        style={[styles.check, done ? styles.checked : styles.unchecked]}
        onPress={onToggle}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: done }}
        accessibilityLabel={`${name} ${doneLabel(card.targetType)}`}
      >
        {done && <Icon name="check-16" color={colors.textOnAction} />}
      </Pressable>
      <Pressable
        style={[styles.body, done && styles.held]}
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={[name, detail].filter(Boolean).join(', ')}
      >
        <View style={styles.text}>
          <Text style={[type.bodyStrong, styles.primary, done && styles.struck]} numberOfLines={1}>
            {name}
          </Text>
          {detail ? (
            <Text style={[type.caption, styles.muted]} numberOfLines={1}>
              {detail}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {!done && card.targetType === 'place' ? (
        // 칩은 스스로 위쪽에 붙으므로(alignSelf) 감싸서 줄 가운데에 둔다.
        <View>
          <Chip
            compact
            variant="map"
            icon="pin-16"
            label="지도"
            onPress={() => void openPlaceMap({ name, region: card.region, targetId: card.targetId })}
            accessibilityLabel={`${name} 지도에서 보기`}
          />
        </View>
      ) : !done && url ? (
        <View>
          <Chip compact variant="add" icon="ext" label="열기" onPress={() => void Linking.openURL(url).catch(() => {})} accessibilityRole="link" accessibilityLabel={`${name} 링크 열기`} />
        </View>
      ) : null}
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
  content: { paddingHorizontal: space.s16, paddingBottom: space.s32, gap: space.s16 },
  head: { gap: space.s4 },
  tabs: { gap: space.s8 },
  block: { gap: space.s8 },
  label: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  list: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  // 고르기 체크 상자(네모)와 구분되게 둥글다(묶음 상세의 챙길 것 줄과 같다).
  check: { width: size.check, height: size.check, borderRadius: radius.radio, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: colors.actionPrimary },
  unchecked: { backgroundColor: colors.bgPage, borderWidth: size.checkBorder, borderColor: colors.borderSubtle },
  body: { flex: 1 },
  held: { opacity: heldOpacity },
  text: { flex: 1, gap: space.s2 },
  struck: { textDecorationLine: 'line-through' },
  asked: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  empty: { textAlign: 'center', paddingTop: space.s32 },
});
