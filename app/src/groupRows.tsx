import { router } from 'expo-router';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { relativeDay } from './core/days';
import { type FacetIndex, foldTargets, type Row, type Section } from './core/groups';
import { features } from './features';
import { Icon } from './icons';
import { type Card, cardTitle, CompactRow } from './materials';
import { colors, radius, size, space, type } from './ui';

type Props = {
  /** 서버의 자료별 정리 값. 없으면 접지 않는다. */
  facets?: FacetIndex | null;
  /** 같은 대상의 자료를 접을 수 있는 목록인가(날짜순 ‘최근’ 보기는 접지 않는다) */
  fold?: boolean;
};

/** 보관함 묶어 보기에서 그룹 하나의 자료 줄들. 작은 묶음(sections)이 있으면 이름을 달아 나눠 보인다. */
export function GroupRows({ group, ...props }: { group: { cards: Card[]; sections?: Section<Card>[] } } & Props) {
  if (!group.sections) return <Rows cards={group.cards} {...props} />;
  return (
    <View>
      {group.sections.map((section, i) => (
        <View key={section.name}>
          {i > 0 && <View style={styles.divider} />}
          <Text style={[type.label, styles.section]} accessibilityRole="header">
            {section.name} · {section.cards.length}
          </Text>
          <Rows cards={section.cards} {...props} />
        </View>
      ))}
    </View>
  );
}

function Rows({ cards, facets, fold }: { cards: Card[] } & Props) {
  const rows: Row<Card>[] =
    features.foldTargets && fold ? foldTargets(cards, facets ?? null) : cards.map((card) => ({ card, more: [] }));
  return (
    <View>
      {rows.map((row, i) => (
        <View key={row.card.id}>
          {i > 0 && <View style={styles.divider} />}
          {row.target ? <FoldedRow row={row} target={row.target} /> : <CompactRow card={row.card} />}
          {features.bundleNames && <BundleNames names={bundleNames(row, facets)} />}
        </View>
      ))}
    </View>
  );
}

/** 이 줄의 자료가 들어 있는 묶음 이름(접은 줄은 접힌 자료 모두의 묶음) */
function bundleNames(row: Row<Card>, facets?: FacetIndex | null) {
  const cards = [row.card, ...row.more];
  return [...new Set(cards.flatMap((c) => facets?.byId.get(c.id)?.bundles.map((b) => b.name) ?? []))];
}

/** 자료 줄 아래의 묶음 이름 한 줄. 들어 있는 묶음이 없으면 보이지 않는다. */
function BundleNames({ names }: { names: string[] }) {
  if (!names.length) return null;
  return (
    <Text style={[type.caption, styles.bundles]} numberOfLines={1} accessibilityLabel={`묶음 ${names.join(', ')}`}>
      묶음 · {names.join(' · ')}
    </Text>
  );
}

/** 같은 대상의 자료 여러 개를 접은 줄: 대상 이름 · 자료 수 · 가장 최근 저장. 누르면 대상 상세로 간다. */
function FoldedRow({ row, target }: { row: Row<Card>; target: { id: string; name: string | null } }) {
  const all = [row.card, ...row.more];
  const newest = all.reduce((a, b) => (Date.parse(b.savedAt) > Date.parse(a.savedAt) ? b : a));
  const image = all.find((c) => c.image)?.image;
  const name = target.name || row.card.targets || cardTitle(row.card.preview, row.card.kind);
  const detail = `자료 ${all.length}개 · 최근 저장 ${relativeDay(newest.savedAt)}`;
  return (
    <Pressable
      style={styles.row}
      onPress={() => router.push({ pathname: '/target/[id]', params: { id: target.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${name}, ${detail}`}
    >
      <View style={styles.thumb}>
        {image ? (
          <Image source={image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        ) : (
          <Icon name="stack" color={colors.textMuted} />
        )}
      </View>
      <View style={styles.body}>
        <Text style={[type.bodyStrong, styles.name]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[type.caption, styles.detail]} numberOfLines={1}>
          {detail}
        </Text>
      </View>
      <Icon name="chev" color={colors.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  section: { color: colors.textSecondary, paddingTop: space.s10 },
  // 자료 한 줄(materials.tsx CompactRow)과 같은 배치·크기
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: radius.control,
    overflow: 'hidden',
    backgroundColor: colors.bgWallpaper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: space.s2 },
  name: { color: colors.textPrimary },
  // 썸네일(52)과 간격만큼 들여 자료 이름과 줄을 맞추고, 자료 줄의 아래 여백 안으로 올려 붙인다.
  bundles: { color: colors.statusInfoText, marginLeft: 52 + space.s12, marginTop: -space.s6, paddingBottom: space.s10 },
  detail: { color: colors.textMuted },
});
