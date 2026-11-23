import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { suggestionRows } from './aiSuggestions';
import { bundleEmoji } from './core/categories';
import { relativeDay } from './core/days';
import type { BundleCard, SuggestionList } from './core/store';
import { useFacets } from './facets';
import { Icon } from './icons';
import { cardTitle, useMaterials } from './materials';
import { TileGrid } from './tiles';
import { colors, radius, size, space, type } from './ui';

/** 묶음 타일에 적을 자료 이름 수 */
const NAMES = 3;

/**
 * 기능 ‘묶음 쇼케이스’(features.bundleShowcase): 묶음 탭을 타일로 보인다(보관함 카테고리와 같은 모양).
 * - 맨 위: 묶음에 관한 AI 제안(새 묶음 질문, 기존 묶음에 넣을 자료)을 옆으로 넘기는 카드로. 누르면 그 제안에 바로 답한다.
 * - 묶음: 가장 최근에 본 묶음은 크게, 나머지는 두 칸씩. 타일마다 이름의 낱말로 고른 그림, 자료 수, 담긴 자료 이름 몇 개.
 * - 묶음이 없으면 무엇을 하는 곳인지와 만드는 방법을 알려 준다.
 * 묶음은 사용자가 만든다(자동으로 생기지 않는다). 제안은 답해야만 적용된다.
 */
export function BundleShowcase({
  bundles,
  suggestions,
  onOpen,
  onCreate,
}: {
  bundles: BundleCard[];
  /** 이 탭에서 보일 제안(없거나 다른 곳에서 보이면 null) */
  suggestions: SuggestionList | null;
  onOpen: (id: string) => void;
  onCreate: () => void;
}) {
  const cards = useMaterials();
  const facets = useFacets(true, cards.length);
  // 묶음마다 담긴 자료 이름(최근 저장순). 서버의 자료별 정리 값이 없으면 비어 있다.
  const names = new Map<string, string[]>();
  for (const card of cards) {
    for (const bundle of facets?.byId.get(card.id)?.bundles ?? []) {
      const list = names.get(bundle.id) ?? [];
      names.set(bundle.id, list);
      if (list.length < NAMES) list.push(card.targets || cardTitle(card.preview, card.kind));
    }
  }
  const rows = suggestionRows(null, suggestions);

  return (
    <View style={styles.showcase}>
      {rows.length > 0 && (
        <View style={styles.block}>
          <View style={styles.head}>
            <Icon name="spark" color={colors.statusInfoText} size={size.iconSmall} />
            <Text style={[type.label, styles.info]}>AI 제안 {rows.length}</Text>
            <Text style={[type.caption, styles.muted]}>답해야만 바뀌어요</Text>
          </View>
          {/* 제안이 하나면 넘길 것이 없으니 화면 너비를 채운다. */}
          <ScrollView
            horizontal={rows.length > 1}
            scrollEnabled={rows.length > 1}
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.strip}
          >
            {rows.map((row) => (
              <Pressable
                key={row.key}
                style={[styles.suggestion, rows.length === 1 && styles.single]}
                onPress={row.onPress}
                accessibilityRole="button"
                accessibilityLabel={`${row.title}, ${row.detail}`}
              >
                <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
                  {row.title}
                </Text>
                <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
                  {row.detail}
                </Text>
                <Text style={[type.label, styles.info]}>보고 정하기 ›</Text>
              </Pressable>
            ))}
          </ScrollView>
        </View>
      )}
      {bundles.length === 0 ? (
        <View style={styles.empty}>
          <Text style={type.title}>🗂️</Text>
          <Text style={[type.heading, styles.primary]}>목적별로 모아 두는 곳이에요</Text>
          <Text style={[type.body, styles.secondary, styles.center]}>
            여행·선물·이사처럼 한 가지 일에 쓸 자료를 한 묶음에 모아요. 이름만 정하면 바로 만들 수 있어요.
          </Text>
          <Pressable onPress={onCreate} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.link]}>＋ 새 묶음 만들기</Text>
          </Pressable>
        </View>
      ) : (
        <TileGrid
          heroNote="최근에 본 묶음"
          tiles={bundles.map((bundle) => ({
            key: bundle.id,
            emoji: bundleEmoji(bundle.name),
            name: bundle.name,
            count: bundle.materialCount,
            preview:
              names.get(bundle.id)?.join(' · ') ||
              (bundle.materialCount
                ? bundle.lastAddedAt
                  ? `최근 추가 · ${relativeDay(bundle.lastAddedAt)}`
                  : undefined
                : '이름만 만든 묶음'),
            onPress: () => onOpen(bundle.id),
          }))}
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  showcase: { gap: space.s16 },
  block: { gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  info: { flex: 1, color: colors.statusInfoText },
  strip: { gap: space.s10 },
  suggestion: {
    width: 260,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.targetCard,
    padding: space.s14,
    gap: space.s6,
  },
  single: { width: undefined, alignSelf: 'stretch' },
  empty: {
    backgroundColor: colors.bgPage,
    borderRadius: radius.targetCard,
    padding: space.s24,
    gap: space.s8,
    alignItems: 'center',
  },
  center: { textAlign: 'center' },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  link: { color: colors.actionPrimary },
});
