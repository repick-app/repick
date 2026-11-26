import type { ReactNode } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { percent, type Share } from './core/board';
import { Icon } from './icons';
import { type Card, cardTitle } from './materials';
import { colors, radius, size, space, type } from './ui';

/**
 * 보관함 보드·묶음 보드가 함께 쓰는 조각.
 * - Cover: 담긴 메모의 사진으로 만든 표지(mymind의 스페이스처럼 안에 무엇이 있는지 표지에서 보인다).
 * - ListRow: 왼쪽 그림 · 가운데 이름과 설명 · 오른쪽 값과 화살표로 된 한 줄(토스의 목록 줄 구성).
 * - ShareBar: 무엇이 얼마나 있는지 한 줄 막대와 그 아래 항목 줄(토스의 구성 막대).
 * - Meter: 챙긴 것 / 챙길 것 진행 막대.
 */

/** 표지에 놓는 칸 수 */
const TILES = 4;

const titleOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/** 표지: 사진이 있는 메모를 먼저 네 칸까지 놓는다. 사진이 없는 메모는 이름을 적은 칸이 된다. 하나도 없으면 empty를 놓는다. */
export function Cover({ cards, empty, height }: { cards: Card[]; empty?: ReactNode; /** 기본은 size.sharePreviewImage */ height?: number }) {
  const tiles = [...cards.filter((c) => c.image), ...cards.filter((c) => !c.image)].slice(0, TILES);
  const tile = (card: Card) =>
    card.image ? (
      <Image key={card.id} source={card.image} style={styles.tile} accessibilityIgnoresInvertColors />
    ) : (
      <View key={card.id} style={[styles.tile, styles.words]}>
        <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
          {titleOf(card)}
        </Text>
      </View>
    );
  const tall = height ? { height } : null;
  if (!tiles.length) return <View style={[styles.cover, styles.none, tall]}>{empty}</View>;
  // 1: 통째로 · 2: 반반 · 3: 큰 것 하나와 작은 것 둘 · 4: 둘씩 두 줄
  const [a, b, c, d] = tiles;
  return (
    <View style={[styles.cover, tall]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.side}>
        {tile(a)}
        {d && tile(c)}
      </View>
      {b && (
        <View style={styles.side}>
          {tile(b)}
          {d ? tile(d) : c ? tile(c) : null}
        </View>
      )}
    </View>
  );
}

/** 목록 한 줄: 왼쪽 그림(face) · 이름과 설명 · 오른쪽 값 · 화살표 */
export function ListRow({
  face,
  title,
  sub,
  value,
  tone = 'plain',
  onPress,
  label,
}: {
  face?: ReactNode;
  title: string;
  sub?: string;
  value?: string;
  /** info: 답이나 할 일을 기다리는 줄 */
  tone?: 'plain' | 'info';
  onPress: () => void;
  label?: string;
}) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? [title, value, sub].filter(Boolean).join(', ')}>
      {face ? <View style={[styles.face, tone === 'info' && styles.faceInfo]}>{face}</View> : null}
      <View style={styles.rowBody}>
        <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
          {title}
        </Text>
        {sub ? (
          <Text style={[type.caption, tone === 'info' ? styles.info : styles.muted]} numberOfLines={2}>
            {sub}
          </Text>
        ) : null}
      </View>
      {value ? <Text style={[type.bodyStrong, styles.secondary]}>{value}</Text> : null}
      <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

/** 목록 줄을 담는 흰 카드. 줄 사이에 가는 선을 넣는다. */
export function Rows({ children }: { children: ReactNode[] }) {
  const rows = children.filter(Boolean);
  return (
    <View style={styles.rows}>
      {rows.map((row, i) => (
        <View key={i}>
          {i > 0 && <View style={styles.divider} />}
          {row}
        </View>
      ))}
    </View>
  );
}

/** 구성 막대의 조각 짙기(큰 것부터). 색은 하나(actionPrimary)이고 짙기로 나눈다. */
const SHADES = [1, 0.7, 0.45, 0.25];

/** 구성 막대와 항목 줄. 항목을 누르면 그 메모만 본다. */
export function ShareBar({ shares, total, hash, onOpen }: { shares: Share[]; total: number; /** 이름 앞에 #을 붙인다 */ hash?: boolean; onOpen: (share: Share) => void }) {
  if (!shares.length) return null;
  const shade = (share: Share, i: number) => (share.rest ? styles.rest : { backgroundColor: colors.actionPrimary, opacity: SHADES[Math.min(i, SHADES.length - 1)] });
  return (
    <View style={styles.shares}>
      <View style={styles.bar} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {shares.map((share, i) => (
          <View key={share.name} style={[{ flex: share.ids.length }, shade(share, i)]} />
        ))}
      </View>
      <View>
        {shares.map((share, i) => (
          <Pressable
            key={share.name}
            style={styles.share}
            onPress={() => onOpen(share)}
            accessibilityRole="button"
            accessibilityLabel={`${share.name}, ${share.ids.length}개, 전체의 ${percent(share.ids.length, total)}%`}
          >
            <View style={[styles.dot, shade(share, i)]} />
            <Text style={[type.body, styles.primary, styles.flex]} numberOfLines={1}>
              {hash && !share.rest ? `#${share.name}` : share.name}
            </Text>
            <Text style={[type.caption, styles.muted]}>{percent(share.ids.length, total)}%</Text>
            <Text style={[type.bodyStrong, styles.secondary]}>{share.ids.length}개</Text>
            <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

/** 진행 막대: 챙긴 것 / 챙길 것 */
export function Meter({ done, total }: { done: number; total: number }) {
  return (
    <View style={styles.track} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: total, now: done }}>
      <View style={[styles.fill, { flex: done }]} />
      <View style={{ flex: Math.max(total - done, 0) }} />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  info: { color: colors.statusInfoText },
  cover: { flexDirection: 'row', height: size.sharePreviewImage, gap: space.s2, backgroundColor: colors.bgPage },
  none: { alignItems: 'center', justifyContent: 'center', backgroundColor: colors.statusInfoBg },
  side: { flex: 1, gap: space.s2 },
  tile: { flex: 1, width: '100%', backgroundColor: colors.bgWallpaper },
  words: { backgroundColor: colors.bgCard, padding: space.s8, justifyContent: 'center' },
  rows: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s16, paddingVertical: space.s4 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s14 },
  rowBody: { flex: 1, gap: space.s2 },
  face: {
    width: size.rowIcon,
    height: size.rowIcon,
    borderRadius: radius.control,
    backgroundColor: colors.statusNeutralBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  faceInfo: { backgroundColor: colors.statusInfoBg },
  shares: { gap: space.s8 },
  bar: { flexDirection: 'row', height: space.s12, borderRadius: radius.pill, overflow: 'hidden', gap: space.s2 },
  rest: { backgroundColor: colors.borderSubtle },
  share: { flexDirection: 'row', alignItems: 'center', gap: space.s8, paddingVertical: space.s10 },
  dot: { width: space.s10, height: space.s10, borderRadius: radius.pill },
  track: { flexDirection: 'row', height: space.s6, borderRadius: radius.pill, overflow: 'hidden', backgroundColor: colors.statusNeutralBg },
  fill: { backgroundColor: colors.actionPrimary },
});
