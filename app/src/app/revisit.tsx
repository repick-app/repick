import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAddToBundle } from '../bundles';
import { revisitDeck, revisitDone, type RevisitTally } from '../core/revisit';
import { relativeDay } from '../core/days';
import { memoBody, memoKicker } from '../core/memoWall';
import { useDeleteMaterials } from '../deletion';
import { Button } from '../design';
import { useFacets } from '../facets';
import { features } from '../features';
import { Icon } from '../icons';
import { useMaterials } from '../materials';
import { usePins } from '../memoPins';
import { tagsOf, titleOf } from '../memoWall';
import { colors, radius, screenTop, size, space, type } from '../ui';

/**
 * 기능 ‘하나씩 다시 보기’(features.libraryRevisit): 맡긴 지 일주일이 넘은 메모를 한 장씩 넘겨 본다(mymind의 Serendipity를 따랐다).
 * - 한 화면에 메모 한 장만 보인다(사진·이름·적은 글·#태그·맡긴 때). 장을 누르면 그 메모를 연다.
 * - 아래에서 정한다: ‘남겨 두고 다음’(그대로 둔다) · ‘맨 위에 고정하기’(메모 탭 맨 위에 올린다). 그 밑의 글 버튼으로 묶음에 담거나 지운다.
 * - 다 보면 무엇을 했는지 정리해 말한다. 볼 메모는 들어올 때 정하고, 보는 동안 바꾸지 않는다.
 * 고정은 이 기기에만 저장된다(memoPins.ts). 지우기는 보관함의 지우기와 같은 확인을 거친다.
 */
export default function Revisit() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const pins = usePins();
  // 볼 메모(들어올 때 한 번 정한다)와 지금 보는 자리
  const [ids, setIds] = useState<string[] | null>(null);
  const [at, setAt] = useState(0);
  const [tally, setTally] = useState<RevisitTally>({ seen: 0, pinned: 0, removed: 0 });
  useEffect(() => {
    if (ids || !cards.length) return;
    const byId = new Map(cards.map((c) => [c.id, c]));
    setIds(revisitDeck(cards, (id) => pins.isPinned(id) || !!byId.get(id)?.badge, new Date()).map((c) => c.id));
    // 고정 목록이 뒤늦게 읽혀도 다시 정하지 않는다(보는 동안 장이 바뀌지 않게).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards.length, ids]);

  const next = (did: Partial<RevisitTally> = {}) => {
    setTally((t) => ({ seen: t.seen + 1, pinned: t.pinned + (did.pinned ?? 0), removed: t.removed + (did.removed ?? 0) }));
    setAt((n) => n + 1);
  };
  // 지우면 그 메모가 목록에서 빠지고, 아래의 ‘없는 메모는 건너뛴다’가 다음 장으로 넘긴다(여기서는 세기만 한다).
  const deletion = useDeleteMaterials(() => setTally((t) => ({ ...t, seen: t.seen + 1, removed: t.removed + 1 })));
  const bundling = useAddToBundle(() => next());

  const total = ids?.length ?? 0;
  const card = ids && at < total ? cards.find((c) => c.id === ids[at]) : undefined;
  const done = !!ids && at >= total;
  // 다른 곳에서 이미 지워진 메모는 건너뛴다.
  useEffect(() => {
    if (ids && at < total && !card) setAt((n) => n + 1);
  }, [ids, at, total, card]);

  const close = () => router.back();
  const title = card ? titleOf(card) : '';
  const body = card && card.kind !== 'image' ? memoBody(card.given, title) : '';
  const tags = card ? tagsOf(card, facets) : [];
  const kicker = card && features.memoKinds ? memoKicker({ kind: card.kind, targetType: card.targetType, given: card.given }) : '';

  return (
    <View style={[styles.screen, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.header}>
        <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Icon name="x" color={colors.textPrimary} size={size.icon} />
        </Pressable>
        <Text style={[type.heading, styles.primary, styles.flex]} accessibilityRole="header">
          다시 보기
        </Text>
        {card && (
          <Text style={[type.label, styles.muted]} accessibilityLabel={`${total}개 중 ${at + 1}번째`}>
            {at + 1} / {total}
          </Text>
        )}
      </View>
      {total > 0 && (
        <View style={styles.steps} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          {ids!.map((id, i) => (
            <View key={id} style={[styles.step, i < at + (done ? 0 : 1) && styles.stepOn]} />
          ))}
        </View>
      )}

      {card ? (
        <>
          <ScrollView style={styles.flex} contentContainerStyle={styles.content}>
            <Text style={[type.caption, styles.muted, styles.center]}>{relativeDay(card.savedAt)}에 맡긴 메모예요</Text>
            <Pressable
              style={styles.card}
              onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
              accessibilityRole="button"
              accessibilityLabel={[title, body, tags.map((t) => `태그 ${t}`).join(', ')].filter(Boolean).join(', ')}
              accessibilityHint="누르면 이 메모를 열어요"
            >
              {card.image && <Image source={card.image} style={styles.image} accessibilityIgnoresInvertColors />}
              <View style={styles.inside}>
                {kicker ? <Text style={[type.caption, styles.muted]}>{kicker}</Text> : null}
                <Text style={[type.title, styles.primary]}>{title}</Text>
                {body ? (
                  <Text style={[type.body, styles.secondary]} numberOfLines={8}>
                    {body}
                  </Text>
                ) : null}
                {tags.length > 0 && <Text style={[type.label, styles.info]}>{tags.map((tag) => `#${tag}`).join('  ')}</Text>}
              </View>
            </Pressable>
          </ScrollView>
          <View style={[styles.foot, { paddingBottom: space.s12 + insets.bottom }]}>
            <View style={styles.buttons}>
              <Button kind="secondary" label="남겨 두고 다음" style={styles.flex} onPress={() => next()} />
              <Button
                label="맨 위에 고정하기"
                style={styles.flex}
                onPress={() => {
                  if (!pins.isPinned(card.id)) pins.toggle(card.id);
                  next({ pinned: 1 });
                }}
              />
            </View>
            <View style={styles.links}>
              <Pressable onPress={() => void bundling.start([card.id])} accessibilityRole="button" hitSlop={8}>
                <Text style={[type.label, styles.action]}>묶음에 담기</Text>
              </Pressable>
              <Pressable onPress={() => void deletion.start([card.id])} accessibilityRole="button" hitSlop={8}>
                <Text style={[type.label, styles.danger]}>이 메모 지우기</Text>
              </Pressable>
            </View>
          </View>
        </>
      ) : done ? (
        <View style={styles.end}>
          <Text style={[type.title, styles.primary, styles.center]} accessibilityRole="header">
            {total ? '오늘 볼 것을 다 봤어요' : '다시 볼 메모가 아직 없어요'}
          </Text>
          <Text style={[type.body, styles.secondary, styles.center]} accessibilityLiveRegion="polite">
            {total ? revisitDone(tally) : '맡긴 지 일주일이 넘은 메모가 생기면 여기서 하나씩 꺼내 보여 드릴게요.'}
          </Text>
          <Button label="보관함으로 돌아가기" style={styles.wide} onPress={close} />
        </View>
      ) : null}
      {deletion.element}
      {bundling.element}
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  center: { textAlign: 'center' },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingHorizontal: space.s16, paddingBottom: space.s10 },
  steps: { flexDirection: 'row', gap: space.s4, paddingHorizontal: space.s16 },
  step: { flex: 1, height: space.s3, borderRadius: radius.handle, backgroundColor: colors.borderSubtle },
  stepOn: { backgroundColor: colors.actionPrimary },
  content: { paddingHorizontal: space.s16, paddingVertical: space.s16, gap: space.s12 },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.sheet, overflow: 'hidden' },
  image: { width: '100%', height: size.textNoteHeight, backgroundColor: colors.bgWallpaper },
  inside: { padding: space.s20, gap: space.s10 },
  foot: { paddingHorizontal: space.s16, paddingTop: space.s12, gap: space.s14, backgroundColor: colors.bgGround },
  buttons: { flexDirection: 'row', gap: space.s10 },
  links: { flexDirection: 'row', justifyContent: 'center', gap: space.s24 },
  end: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: space.s24, gap: space.s12 },
  wide: { alignSelf: 'stretch', marginTop: space.s12 },
});
