import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { browseChips, type Group } from './core/groups';
import { Chip, SectionHeader } from './design';
import { useFacets } from './facets';
import { features } from './features';
import { GroupRows } from './groupRows';
import { type Card, dayGroup } from './materials';
import { colors, radius, space, type } from './ui';

/** ‘전체’에서 홈에 바로 보일 자료 수. 넘는 자료는 보관함에서 본다. */
const SHOWN = 30;
/** 겹치는 기능 줄이기(features.lean): 홈은 최근 것만 훑어보고 전체는 보관함에서 본다. */
const LEAN_SHOWN = 10;
/** 기능 나누기(features.separate): 홈은 방금 저장한 것만 확인하고, 모아 보기(카테고리·거르기)는 보관함에서 한다. */
const RECENT_SHOWN = 5;
/** 단순한 화면에서 보일 거르기 칩 수(‘전체’ 빼고) */
const SIMPLE_CHIPS = 4;

/**
 * 기능 ‘홈에서 바로 보기’(features.homeBrowse): 홈을 열면 저장한 자료가 촘촘한 목록으로 바로 보이고,
 * 내 보관함에 많은 종류·지역이 칩으로 나와 한 번 눌러 그 자리에서 거른다(다른 화면으로 가지 않는다).
 * - 전체: 최근 저장순, 날짜로 나눈다(오늘·어제·이번 주…).
 * - 칩 하나를 고르면: 그 종류·지역의 자료만. 지역은 작은 지역으로 나누고, 같은 대상의 자료는 한 줄로 접는다.
 * 칩은 서버의 자료별 정리 값이 있을 때만 나온다. 없으면 목록만 보인다.
 */
export function HomeBrowse({ cards }: { cards: Card[] }) {
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  // 단순한 화면(features.simpleUi): 칩은 화면 너비에 들어오는 만큼만(넷), ‘보관함에서 보기’ 링크는 뺀다(하단 탭에 있다).
  const chips = features.separate ? [] : browseChips(cards, facets, features.simpleUi ? SIMPLE_CHIPS : undefined);
  const [selected, setSelected] = useState<string | null>(null);
  const chip = chips.find((c) => c.key === selected) ?? null;
  const limit = features.separate ? RECENT_SHOWN : features.lean ? LEAN_SHOWN : SHOWN;

  let groups: Group<Card>[] = [];
  if (chip) {
    groups = [chip.group];
  } else {
    for (const card of cards.slice(0, limit)) {
      const name = dayGroup(card.savedAt);
      if (groups.at(-1)?.name === name) groups.at(-1)!.cards.push(card);
      else groups.push({ name, cards: [card] });
    }
  }
  const more = chip ? 0 : cards.length - limit;

  return (
    <View style={styles.browse}>
      <SectionHeader
        title={features.repickHome ? (features.separate ? '방금 맡긴 자료' : '맡긴 자료') : features.separate ? '방금 저장한 자료' : '저장한 자료'}
        link={features.simpleUi ? undefined : '보관함에서 보기'}
        onLink={() => router.navigate('/library')}
      />
      {chips.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
          <Chip
            compact
            variant={chip ? 'card' : 'selected'}
            label={`전체 ${cards.length}`}
            onPress={() => setSelected(null)}
            accessibilityState={{ selected: !chip }}
          />
          {chips.map((c) => (
            <Chip
              key={c.key}
              compact
              variant={c.key === chip?.key ? 'selected' : 'card'}
              label={`${c.label} ${c.group.cards.length}`}
              // 고른 칩을 다시 누르면 전체로 돌아간다.
              onPress={() => setSelected(c.key === chip?.key ? null : c.key)}
              accessibilityState={{ selected: c.key === chip?.key }}
            />
          ))}
        </ScrollView>
      )}
      {groups.map((group) => (
        <View key={group.name} style={styles.group}>
          {!chip && (
            <Text style={[type.label, styles.muted]}>
              {group.name} · {group.cards.length}
            </Text>
          )}
          {chip && group.note ? <Text style={[type.caption, styles.secondary]}>{group.note}</Text> : null}
          <View style={styles.card}>
            <GroupRows group={group} facets={facets} fold={!!chip} />
          </View>
        </View>
      ))}
      {more > 0 && (
        <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.link]}>
            {features.separate ? '보관함에서 카테고리별로 모두 보기' : `보관함에서 나머지 ${more}개 보기`}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

// 목록 카드는 보관함 묶어 보기(library.tsx)와 같은 모양
const styles = StyleSheet.create({
  browse: { gap: space.s12 },
  chips: { flexDirection: 'row', gap: space.s6 },
  group: { gap: space.s6 },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  muted: { color: colors.textMuted },
  secondary: { color: colors.textSecondary },
  link: { color: colors.actionPrimary, textAlign: 'center' },
});
