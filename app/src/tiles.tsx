import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Icon } from './icons';
import { colors, radius, space, type } from './ui';

/** 타일 하나: 그림(그림 문자) · 이름 · 개수 · 설명 한두 줄 */
export type Tile = { key: string; emoji: string; name: string; count: number; preview?: string; onPress: () => void };

// 타일마다 돌려 쓰는 그림 바탕색(색 토큰만 쓴다)
const TINTS = [colors.statusInfoBg, colors.statusWarnBg, colors.statusNeutralBg, colors.statusDangerBg];

/**
 * 타일 모음: 보관함의 카테고리와 묶음 탭의 묶음이 같은 모양을 쓴다.
 * heroNote가 있으면 첫 타일을 맨 위에 크게(파란 바탕) 놓고 그 말을 붙인다. 나머지는 두 칸씩 놓는다.
 */
export function TileGrid({ tiles, heroNote, unit = '자료' }: { tiles: Tile[]; heroNote?: string; unit?: string }) {
  if (!tiles.length) return null;
  const hero = heroNote ? tiles[0] : null;
  const rest = hero ? tiles.slice(1) : tiles;
  return (
    <View style={styles.grid}>
      {hero && (
        <Pressable
          style={styles.hero}
          onPress={hero.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${hero.name}, ${unit} ${hero.count}개, ${heroNote}`}
        >
          <View style={styles.heroTop}>
            <Text style={type.title}>{hero.emoji}</Text>
            <Text style={[type.label, styles.heroNote]}>{heroNote}</Text>
            <Icon name="chev-alt" color={colors.textOnAction} />
          </View>
          <View style={styles.heroName}>
            <Text style={[type.title, styles.onAction, styles.shrink]} numberOfLines={1}>
              {hero.name}
            </Text>
            <Text style={[type.heading, styles.onAction]}>{hero.count}</Text>
          </View>
          {hero.preview ? (
            <Text style={[type.caption, styles.onAction]} numberOfLines={1}>
              {hero.preview}
            </Text>
          ) : null}
        </Pressable>
      )}
      {rest.length > 0 && (
        <View style={styles.tiles}>
          {rest.map((tile, i) => (
            <Pressable
              key={tile.key}
              style={styles.tile}
              onPress={tile.onPress}
              accessibilityRole="button"
              accessibilityLabel={`${tile.name}, ${unit} ${tile.count}개`}
            >
              <View style={styles.tileTop}>
                <View style={[styles.bubble, { backgroundColor: TINTS[i % TINTS.length] }]}>
                  <Text style={type.heading}>{tile.emoji}</Text>
                </View>
                <View style={styles.count}>
                  <Text style={[type.label, styles.secondary]}>{tile.count}</Text>
                </View>
              </View>
              <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                {tile.name}
              </Text>
              {tile.preview ? (
                <Text style={[type.caption, styles.muted]} numberOfLines={2}>
                  {tile.preview}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { gap: space.s10 },
  hero: { backgroundColor: colors.actionPrimary, borderRadius: radius.targetCard, padding: space.s16, gap: space.s6 },
  heroTop: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  heroNote: { flex: 1, color: colors.textOnAction },
  heroName: { flexDirection: 'row', alignItems: 'baseline', gap: space.s8 },
  shrink: { flexShrink: 1 },
  onAction: { color: colors.textOnAction },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s10 },
  // 두 칸: 남는 너비를 나눠 갖고, 마지막 하나가 남으면 한 줄을 채운다.
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    backgroundColor: colors.bgPage,
    borderRadius: radius.targetCard,
    padding: space.s14,
    gap: space.s6,
  },
  tileTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  bubble: { width: 44, height: 44, borderRadius: radius.card, alignItems: 'center', justifyContent: 'center' },
  count: {
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.pill,
    paddingHorizontal: space.s10,
    paddingVertical: space.s2,
  },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
});
