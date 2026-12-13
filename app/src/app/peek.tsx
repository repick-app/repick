import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { FlatList, Image, Linking, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useChecks } from '../bundlePlan';
import { useAddToBundle } from '../bundles';
import { checkKey, doneLabel } from '../core/bundlePlan';
import { TODO_KINDS, type TodoKind } from '../core/todo';
import { relativeDay } from '../core/days';
import { store } from '../core/expo';
import type { FacetIndex } from '../core/groups';
import { memoBody } from '../core/memoWall';
import type { Detail, ImageRef } from '../core/store';
import { Chip, StatusBadge } from '../design';
import { useFacets } from '../facets';
import { features } from '../features';
import { Icon } from '../icons';
import { badgeTone, type Card, useMaterials } from '../materials';
import { type Pins, usePins } from '../memoPins';
import { tagsOf, titleOf } from '../memoWall';
import { peekList } from '../peek';
import { openPlaceMap } from '../placeMap';
import { colors, radius, screenTop, size, space, type } from '../ui';

/** 접어 보이는 사진의 가장 긴 비율(가로:세로). 그보다 긴 사진은 눌러서 전체를 본다. */
const TALLEST = 3 / 4;

/**
 * 기능 ‘꺼내 보기’(features.memoPeek): 메모를 누르면 맡긴 것부터 보인다.
 * - 한 화면에 메모 하나: 사진 → 이름 → 종류·지역·맡긴 때 → 내가 적은 글 → 링크 열기.
 * - 옆으로 밀면 같은 목록의 다음 메모로 넘어간다(머리의 ‘3 / 8’이 자리를 말한다). 목록으로 돌아가지 않고 이어서 본다.
 * - 아래 칩: 지도(장소일 때) · 가 봤어요(갈 곳·살 것·볼 것일 때, features.doneMark) · 고정 · 묶음에 담기. 정리 정보를 보거나 고치려면 맨 아래 줄로 자료 상세를 연다.
 * 넘겨 볼 목록은 여는 쪽이 정한다(peek.ts의 openMemo). 지워진 메모는 목록에서 빠지고, 남은 것이 없으면 닫힌다.
 */
export default function Peek() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const pins = usePins();
  const bundling = useAddToBundle(() => {});
  // 들어올 때의 목록과 자리(보는 동안 바꾸지 않는다)
  const [opened] = useState(peekList);
  const [at, setAt] = useState(opened.start);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const shown = opened.ids.map((id) => byId.get(id)).filter((c): c is Card => !!c);
  // 목록을 읽기 전에는 그리지 않는다(처음 자리로 바로 열기 위해).
  const ready = cards.length > 0;
  const gone = ready && shown.length === 0;
  useEffect(() => {
    if (gone) router.back();
  }, [gone]);
  const here = Math.min(at, Math.max(shown.length - 1, 0));

  return (
    <View style={[styles.screen, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Icon name="x" color={colors.textPrimary} size={size.icon} />
        </Pressable>
        <View style={styles.flex} />
        {shown.length > 1 && (
          <Text style={[type.label, styles.muted]} accessibilityLabel={`${shown.length}개 중 ${here + 1}번째. 옆으로 밀어 넘겨요`}>
            {here + 1} / {shown.length}
          </Text>
        )}
      </View>
      {ready && shown.length > 0 && (
        <FlatList
          data={shown}
          keyExtractor={(card) => card.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          // 처음 자리는 목록이 처음 그려질 때 한 번만 읽힌다.
          initialScrollIndex={Math.min(opened.start, shown.length - 1)}
          getItemLayout={(_, index) => ({ length: width, offset: width * index, index })}
          initialNumToRender={1}
          windowSize={3}
          onMomentumScrollEnd={(e) => setAt(Math.round(e.nativeEvent.contentOffset.x / width))}
          renderItem={({ item }) => (
            <Page card={item} facets={facets} pins={pins} width={width} bottom={insets.bottom} onBundle={() => void bundling.start([item.id])} />
          )}
        />
      )}
      {bundling.element}
    </View>
  );
}

/** 메모 한 장 */
function Page({
  card,
  facets,
  pins,
  width,
  bottom,
  onBundle,
}: {
  card: Card;
  facets: FacetIndex | null;
  pins: Pins;
  width: number;
  bottom: number;
  onBundle: () => void;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [ratio, setRatio] = useState(1);
  const [whole, setWhole] = useState(false);
  // 서버에 있는 사진은 목록의 작은 사진을 먼저 보이고, 원본을 받아 그 위에 선명하게 겹친다(받지 못하면 작은 사진 그대로).
  const [sharp, setSharp] = useState<ImageRef | null>(null);
  useEffect(() => {
    let current = true;
    store.detail(card.id).then(
      (value) => {
        if (!current) return;
        setDetail(value);
        if (value.source === 'server' && value.snapshot.kind === 'image') {
          void store.originalImage(card.id).then(
            (ref) => current && setSharp(ref),
            () => {},
          );
        }
      },
      () => {},
    );
    return () => {
      current = false;
    };
  }, [card.id]);

  const loaded = detail && detail.source !== 'unavailable' ? detail : null;
  const title = titleOf(card);
  // 자세한 종류와 지역(없으면 에이전트가 붙인 큰 종류·큰 지역)
  const where = [card.targetKind, card.region].filter(Boolean) as string[];
  const facts = [...(where.length ? where : tagsOf(card, facets)), relativeDay(card.savedAt)].join(' · ');
  // 내가 적은 글: 글 자료는 원문, 사진·링크는 붙인 메모. 읽기 전에는 목록이 가진 앞부분을 보인다.
  const snapshot = loaded?.snapshot;
  const words = snapshot ? (snapshot.kind === 'text' ? snapshot.text : snapshot.memo) : card.kind === 'text' ? memoBody(card.given, title) : '';
  const mine = words && words.trim() !== title ? words.trim() : '';
  // 내 글이 없으면(사진·링크) 에이전트가 읽어 낸 한 줄 요약을 보인다.
  const summary = !mine ? snapshot?.organization?.summary?.value : undefined;
  const url = snapshot?.kind === 'link' ? snapshot.url : card.kind === 'link' ? card.given : undefined;
  const image = card.kind === 'image' ? (loaded?.image ?? card.image) : undefined;
  const pinned = pins.isPinned(card.id);
  // 지도: 장소면 네이버 지도를 바로 연다(features.placeMap). 꺼져 있으면 대상에 연결된 장소만 대상 상세의 위치 카드로 간다.
  const isPlace = card.targetType === 'place';
  const linkedPlace = isPlace ? card.targetId : undefined;
  const openMap = features.placeMap
    ? isPlace
      ? () => void openPlaceMap({ name: card.targets || title, region: card.region, targetId: card.targetId })
      : undefined
    : linkedPlace
      ? () => router.push({ pathname: '/target/[id]', params: { id: linkedPlace } })
      : undefined;
  // 챙긴 표시 잇기(features.doneMark): 갈 곳·살 것·볼 것인 메모는 여기서도 가 봤다고 표시한다(할 일 탭과 같은 값).
  const todo = features.doneMark && TODO_KINDS.includes(card.targetType as TodoKind);
  const checks = useChecks(todo ? [checkKey(card)] : []);
  const done = checks.isDone(checkKey(card));

  return (
    <ScrollView style={{ width }} contentContainerStyle={[styles.page, { paddingBottom: space.s24 + bottom }]}>
      {image && (
        <Pressable onPress={() => setWhole(!whole)} accessibilityRole="button" accessibilityLabel={whole ? '사진 접기' : '사진 전체 보기'}>
          <Image
            source={image}
            style={[styles.image, { aspectRatio: whole ? ratio : Math.max(ratio, TALLEST) }]}
            resizeMode="cover"
            onLoad={(e) => setRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
            accessibilityLabel="맡긴 사진"
          />
          {sharp && (
            <Image
              source={sharp}
              style={[StyleSheet.absoluteFill, styles.sharp]}
              resizeMode="cover"
              onError={() => setSharp(null)}
              accessibilityIgnoresInvertColors
              importantForAccessibility="no"
            />
          )}
        </Pressable>
      )}
      <View style={styles.head}>
        <Text style={[type.title, styles.primary]} accessibilityRole="header" selectable>
          {title}
        </Text>
        <View style={styles.facts}>
          <Text style={[type.caption, styles.muted, styles.shrink]}>{facts}</Text>
          {card.badge ? <StatusBadge tone={badgeTone(card.badge)} label={card.badge.replace('저장됨 · ', '')} /> : null}
        </View>
      </View>
      {mine ? (
        <Text style={[type.body, styles.primary, styles.words]} selectable>
          {mine}
        </Text>
      ) : summary ? (
        <Text style={[type.body, styles.secondary]} selectable>
          {summary}
        </Text>
      ) : null}
      {url ? (
        <Pressable style={styles.link} onPress={() => void Linking.openURL(url)} accessibilityRole="link" accessibilityLabel={`${host(url)} 열기`}>
          <Icon name="link" color={colors.actionPrimary} size={size.iconSmall} />
          <Text style={[type.bodyStrong, styles.action, styles.flex]} numberOfLines={1}>
            {host(url)} 열기
          </Text>
          <Icon name="ext" color={colors.actionPrimary} size={size.icon18} />
        </Pressable>
      ) : null}
      <View style={styles.chips}>
        {openMap ? <Chip variant="map" icon="map-pin" label="지도" onPress={openMap} accessibilityLabel={`${title} 지도에서 보기`} /> : null}
        {todo ? (
          <Chip
            variant={done ? 'selected' : 'page'}
            label={doneLabel(card.targetType)}
            onPress={() => checks.toggle(checkKey(card))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: done }}
          />
        ) : null}
        <Chip
          variant={pinned ? 'selected' : 'page'}
          label={pinned ? '고정됨' : '고정'}
          onPress={() => pins.toggle(card.id)}
          accessibilityLabel={pinned ? '고정 풀기' : '메모 탭 맨 위에 고정하기'}
          accessibilityState={{ selected: pinned }}
        />
        <Chip variant="page" label="묶음에 담기" onPress={onBundle} />
      </View>
      <Pressable
        style={styles.more}
        onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id, over: '1' } })}
        accessibilityRole="button"
        hitSlop={8}
      >
        <Text style={[type.label, styles.muted]}>정리 정보 보기 · 고치기</Text>
        <Icon name="chev-alt" color={colors.textMuted} size={size.icon14} />
      </Pressable>
    </ScrollView>
  );
}

/** 링크 주소의 호스트. 읽을 수 없으면 주소 그대로 */
function host(url: string) {
  try {
    return new URL(url).host || url;
  } catch {
    return url;
  }
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingHorizontal: space.s16, paddingBottom: space.s10 },
  page: { paddingHorizontal: space.s16, paddingTop: space.s6, gap: space.s16 },
  image: { width: '100%', borderRadius: radius.panel, backgroundColor: colors.bgWallpaper },
  sharp: { borderRadius: radius.panel },
  head: { gap: space.s6 },
  facts: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  words: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s16 },
  link: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s8 },
  more: { flexDirection: 'row', alignItems: 'center', gap: space.s4, paddingTop: space.s8 },
});
