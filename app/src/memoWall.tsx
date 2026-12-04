import { useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useChecks } from './bundlePlan';
import { useAddToBundle } from './bundles';
import { checkKey, doneLabel } from './core/bundlePlan';
import { relativeDay } from './core/days';
import { type FacetIndex, kindGroupsOf, NO_TARGET, OTHER_KIND, regionLevels } from './core/groups';
import { canCheck } from './core/libraryDone';
import { dateSections, memoBody, memoKicker, memoWeight, splitPinned, wallColumns } from './core/memoWall';
import { useDeleteMaterials } from './deletion';
import { BottomSheet, StatusBadge } from './design';
import { features } from './features';
import { badgeTone, type Card, cardTitle, dayGroup } from './materials';
import type { Pins } from './memoPins';
import { useCategoryPick } from './myCategories';
import { openMemo } from './peek';
import { colors, radius, size, space, type } from './ui';

/** 카드에 적는 태그 수 */
const TAGS = 3;
// 메모에 사진도 함께(features.memoPhotos): 메모 탭이 글·링크·사진을 모두 담으므로 글 자료는 ‘글’이라 부른다.
const KIND = { text: features.memoPhotos ? '글' : '메모', link: '링크', image: '사진' } as const;

export const titleOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/** 에이전트가 붙인 태그: 큰 종류와 큰 지역(정리 값이 없으면 카드의 자세한 종류) */
export function tagsOf(card: Card, facets: FacetIndex | null): string[] {
  const facet = facets?.byId.get(card.id);
  if (!facet || !facets) return card.targetKind ? [card.targetKind] : [];
  const kinds = kindGroupsOf(facet.kinds, facets.kindGroups).filter((k) => k !== NO_TARGET && k !== OTHER_KIND);
  const regions = facet.regions.map((region) => regionLevels(region)[0]);
  return [...new Set([...kinds, ...regions])].slice(0, TAGS);
}

/** done: 챙겼다는 말(‘가 봤어요’ 등). 챙기지 않았으면 빈 글 */
type Note = { card: Card; title: string; body: string; tags: string[]; kicker: string; done: string };

const noteOf = (card: Card, facets: FacetIndex | null, done = ''): Note => {
  const title = titleOf(card);
  return {
    card,
    title,
    done,
    body: card.kind === 'image' ? '' : memoBody(card.given, title),
    tags: tagsOf(card, facets),
    // 종류 표시(features.memoKinds): 장소·상품·콘텐츠, 정리되지 않은 링크의 사이트. 정돈된 카드(features.tidyCards)에는 두지 않는다.
    kicker: features.memoKinds && !features.tidyCards ? memoKicker({ kind: card.kind, targetType: card.targetType, given: card.given }) : '',
  };
};

/**
 * 메모 벽(features.memoHome): 맡긴 것을 메모 앱처럼 내용이 보이는 카드로 두 줄에 쌓는다.
 * - 카드에는 사진, 에이전트가 붙인 이름, 내가 적은 글, 에이전트가 붙인 태그(#종류 #지역), 맡긴 때가 보인다.
 * - 고정한 메모는 ‘고정됨’으로 맨 위에 모인다. 카드를 길게 누르면 고정·묶음에 담기·지우기를 고른다(onHold).
 * - list면 한 줄씩 보인다(목록 보기).
 * - dated면 고정하지 않은 메모를 맡긴 때로 나눠 구획 이름(오늘·어제·이번 주 …)을 단다(features.memoDates).
 * - flat이면 고정을 따로 모으지 않고 받은 순서 그대로 놓는다(찾은 결과).
 * 정돈된 카드(features.tidyCards): 카드 한 장은 사진 · 이름 · 적은 글 세 줄 · ‘종류 · 지역 · 맡긴 때’ 한 줄이다(형식 표시와 파란 #태그 줄을 따로 두지 않는다).
 * 보관함에서 챙기기(features.libraryDone): 챙긴 메모는 그 한 줄 앞에 ‘가 봤어요’를 적는다(보관함의 줄과 같다).
 */
export function NoteWall({
  cards,
  facets,
  pins,
  list,
  dated,
  flat,
  onHold,
}: {
  cards: Card[];
  facets: FacetIndex | null;
  pins: Pins;
  list?: boolean;
  dated?: boolean;
  flat?: boolean;
  onHold: (card: Card) => void;
}) {
  const { pinned, others } = flat ? { pinned: [], others: cards } : splitPinned(cards, pins.pins);
  // 꺼내 보기(features.memoPeek): 벽에 놓인 순서대로 옆으로 넘겨 본다.
  const order = [...pinned, ...others].map((card) => card.id);
  const open = (card: Card) => openMemo(card.id, order);
  const checks = useChecks(features.libraryDone && features.doneMark ? cards.filter(canCheck).map(checkKey) : []);
  const part = (items: Card[]) => {
    const notes = items.map((card) => noteOf(card, facets, checks.isDone(checkKey(card)) ? doneLabel(card.targetType) : ''));
    if (list) {
      return (
        <View style={styles.rows}>
          {notes.map((note, i) => (
            <View key={note.card.id}>
              {i > 0 && <View style={styles.divider} />}
              <NoteRow note={note} pinned={pins.isPinned(note.card.id)} onOpen={open} onHold={onHold} />
            </View>
          ))}
        </View>
      );
    }
    const columns = wallColumns(notes, (note) =>
      memoWeight({ hasImage: !!note.card.image, title: note.title, body: note.body, tags: features.tidyCards ? 0 : note.tags.length }),
    );
    return (
      <View style={styles.wall}>
        {columns.map((column, i) => (
          <View key={i} style={styles.column}>
            {column.map((note) => (
              <NoteCard key={note.card.id} note={note} pinned={pins.isPinned(note.card.id)} onOpen={open} onHold={onHold} />
            ))}
          </View>
        ))}
      </View>
    );
  };
  const head = (text: string, first: boolean) => (
    <Text style={[type.label, styles.muted, !first && styles.next]} accessibilityRole="header">
      {text}
    </Text>
  );
  // 날짜 구획: 맡긴 때가 같은 것끼리 이름을 달아 놓는다.
  const sections = dated ? dateSections(others, (card) => dayGroup(card.savedAt)) : [];
  if (!pinned.length && sections.length < 2) return part(others);
  return (
    <View style={styles.sections}>
      {pinned.length > 0 && (
        <>
          {head(`고정됨 · ${pinned.length}`, true)}
          {part(pinned)}
        </>
      )}
      {dated
        ? sections.map((section, i) => (
            <View key={section.name} style={styles.sections}>
              {head(`${section.name} · ${section.items.length}`, i === 0 && !pinned.length)}
              {part(section.items)}
            </View>
          ))
        : others.length > 0 && (
            <>
              {head('그 밖의 메모', false)}
              {part(others)}
            </>
          )}
    </View>
  );
}

const HOLD_HINT = '길게 누르면 고정하거나 묶음에 담거나 지울 수 있어요';

function Foot({ note, pinned }: { note: Note; pinned: boolean }) {
  const { card } = note;
  return (
    <View style={styles.foot}>
      {pinned && (
        <View style={styles.pin}>
          <Text style={[type.caption, styles.info]}>고정</Text>
        </View>
      )}
      <Text style={[type.caption, styles.muted, styles.flex]} numberOfLines={1}>
        {features.tidyCards
          ? // 정돈된 카드: 에이전트가 나눈 종류·지역과 맡긴 때를 한 줄에 적는다(정리 전이면 형식 이름).
            [note.done, ...(note.tags.length ? note.tags : [KIND[card.kind]]), relativeDay(card.savedAt)].filter(Boolean).join(' · ')
          : `${relativeDay(card.savedAt)} · ${KIND[card.kind]}`}
      </Text>
      {card.badge ? <StatusBadge tone={badgeTone(card.badge)} label={card.badge.replace('저장됨 · ', '')} /> : null}
    </View>
  );
}

/** 벽의 카드 하나 */
function NoteCard({ note, pinned, onOpen, onHold }: { note: Note; pinned: boolean; onOpen: (card: Card) => void; onHold: (card: Card) => void }) {
  const { card, title, body, tags, kicker } = note;
  return (
    <Pressable
      style={styles.card}
      onPress={() => onOpen(card)}
      onLongPress={() => onHold(card)}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={[pinned ? '고정됨' : '', note.done, kicker.replace(/^\S+\s/, ''), title, body, tags.map((t) => `태그 ${t}`).join(', ')].filter(Boolean).join(', ')}
      accessibilityHint={HOLD_HINT}
    >
      {card.image && <Image source={card.image} style={styles.image} accessibilityIgnoresInvertColors />}
      <View style={styles.inside}>
        {kicker ? (
          <Text style={[type.caption, styles.muted]} numberOfLines={1}>
            {kicker}
          </Text>
        ) : null}
        <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
          {title}
        </Text>
        {body ? (
          <Text style={[type.caption, styles.secondary]} numberOfLines={features.tidyCards ? 3 : 5}>
            {body}
          </Text>
        ) : null}
        {tags.length > 0 && !features.tidyCards && (
          <Text style={[type.caption, styles.info]} numberOfLines={2}>
            {tags.map((tag) => `#${tag}`).join('  ')}
          </Text>
        )}
        <Foot note={note} pinned={pinned} />
      </View>
    </Pressable>
  );
}

/** 목록 보기의 한 줄 */
function NoteRow({ note, pinned, onOpen, onHold }: { note: Note; pinned: boolean; onOpen: (card: Card) => void; onHold: (card: Card) => void }) {
  const { card, title, body, tags } = note;
  return (
    <Pressable
      style={styles.row}
      onPress={() => onOpen(card)}
      onLongPress={() => onHold(card)}
      delayLongPress={350}
      accessibilityRole="button"
      accessibilityLabel={[pinned ? '고정됨' : '', note.done, title, body].filter(Boolean).join(', ')}
      accessibilityHint={HOLD_HINT}
    >
      <View style={styles.rowBody}>
        <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
          {title}
        </Text>
        {body || tags.length ? (
          <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
            {body ? body.replace(/\n/g, ' ') : tags.map((tag) => `#${tag}`).join('  ')}
          </Text>
        ) : null}
        <Foot note={note} pinned={pinned} />
      </View>
      {card.image && <Image source={card.image} style={styles.thumb} accessibilityIgnoresInvertColors />}
    </Pressable>
  );
}

/**
 * 카드를 길게 눌렀을 때의 시트: 고정하기·고정 풀기, 묶음에 담기, 지우기.
 * 보관함에서 챙기기(features.libraryDone): 장소·상품·콘텐츠 메모는 ‘가 봤어요’(샀어요·봤어요)로 표시하거나 푼다.
 * open(card)로 열고, element를 화면에 한 번 놓는다.
 */
export function useNoteActions(pins: Pins, facets: FacetIndex | null = null) {
  const [card, setCard] = useState<Card | null>(null);
  // 내 카테고리(features.myCategories): 더한 카테고리에 넣거나 뺀다(myCategories.tsx).
  const sorting = features.myCategories ? useCategoryPick(facets) : null;
  const deletion = useDeleteMaterials(() => {});
  const bundling = useAddToBundle(() => {});
  const close = () => setCard(null);
  const pinned = card ? pins.isPinned(card.id) : false;
  const checkable = features.libraryDone && features.doneMark && !!card && canCheck(card);
  const checks = useChecks(checkable && card ? [checkKey(card)] : []);
  const element = (
    <>
      <BottomSheet visible={!!card} onClose={close} title={card ? titleOf(card) : undefined} dense>
        {card && (
          <>
            <Action
              label={pinned ? '고정 풀기' : '맨 위에 고정하기'}
              onPress={() => {
                pins.toggle(card.id);
                close();
              }}
            />
            {checkable && (
              <Action
                label={checks.isDone(checkKey(card)) ? `‘${doneLabel(card.targetType)}’ 표시 풀기` : `${doneLabel(card.targetType)}`}
                onPress={() => {
                  checks.toggle(checkKey(card));
                  close();
                }}
              />
            )}
            <Action
              label="묶음에 담기"
              onPress={() => {
                close();
                void bundling.start([card.id]);
              }}
            />
            {sorting && (
              <Action
                label="카테고리 정하기"
                onPress={() => {
                  close();
                  sorting.start(card);
                }}
              />
            )}
            <Action
              label="지우기"
              danger
              onPress={() => {
                close();
                void deletion.start([card.id]);
              }}
            />
          </>
        )}
      </BottomSheet>
      {deletion.element}
      {bundling.element}
      {sorting?.element}
    </>
  );
  return { open: setCard, element };
}

function Action({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.action} onPress={onPress} accessibilityRole="button">
      <Text style={[type.bodyStrong, danger ? styles.danger : styles.primary]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  sections: { gap: space.s8 },
  next: { paddingTop: space.s8 },
  wall: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s10 },
  column: { flex: 1, gap: space.s10 },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, overflow: 'hidden' },
  image: { width: '100%', height: size.sharePreviewImage, backgroundColor: colors.bgWallpaper },
  inside: { padding: space.s12, gap: space.s6 },
  foot: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  pin: { backgroundColor: colors.statusInfoBg, borderRadius: radius.badge, paddingHorizontal: space.s6, paddingVertical: space.s2 },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  rowBody: { flex: 1, gap: space.s2 },
  thumb: { width: size.pendingThumb, height: size.pendingThumb, borderRadius: radius.thumb, backgroundColor: colors.bgWallpaper },
  action: { alignSelf: 'stretch', paddingVertical: space.s14 },
});
