import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { NameForm, useBundles } from './bundles';
import { CategoryGrid } from './categoryGrid';
import { bundleEmoji } from './core/categories';
import { store } from './core/expo';
import { BottomSheet, SectionHeader } from './design';
import { useFacets } from './facets';
import { GroupRows } from './groupRows';
import { LIBRARY_VIEWS, type LibraryView, usesFacets, viewGroups } from './groupViews';
import { Icon } from './icons';
import { type Card, PROCESSING_BADGE } from './materials';
import { FirstGuide } from './saveWays';
import { colors, radius, size, space, type } from './ui';
import { ViewPicker } from './viewPicker';

/** 홈에 바로 보일 정리 중인 자료 수 */
const PROCESSING_SHOWN = 3;
/** 홈 맨 아래 ‘최근 저장’에 보일 자료 수. 전체는 ‘전체 보기’(전체 자료 화면)에서 본다. */
const RECENT_SHOWN = 5;

// 홈의 카테고리로 쓸 보기: 타일로 나눌 수 있는 것(종류·지역·출처). 날짜순 목록은 ‘전체 자료’ 화면이 맡는다.
const CATEGORY_VIEWS = LIBRARY_VIEWS.filter((v) => v.key !== 'recent' && v.key !== 'purpose');

/**
 * 기능 ‘한 화면’(features.oneScreen): 하단 탭으로 나눠 보던 것(보관함의 카테고리, 묶음 탭의 묶음)을 홈 한 화면에 차례로 놓는다.
 * 위에서부터 ① 정리하는 중(있을 때만) ② 묶음(옆으로 넘기는 줄, 새 묶음) ③ 카테고리 타일(종류별·지역별·출처별) ④ 최근 저장.
 * 저장 방법·검색·AI 제안은 홈(index.tsx)이 이 위에 그린다. 탭을 옮겨 다니지 않고 아래로 내려 보기만 하면 된다.
 */
export function HomeShelves({ cards }: { cards: Card[] }) {
  const facets = useFacets(usesFacets, cards.filter((c) => c.badge).length);
  const [view, setView] = useState<LibraryView>('kind');
  const processing = cards.filter((c) => c.badge === PROCESSING_BADGE.processing);
  const recent = cards.filter((c) => c.badge !== PROCESSING_BADGE.processing).slice(0, RECENT_SHOWN);

  if (!cards.length) {
    return (
      <View style={styles.shelves}>
        <FirstGuide />
        <Bundles hideWhenEmpty />
      </View>
    );
  }
  return (
    <View style={styles.shelves}>
      {processing.length > 0 && (
        <View style={styles.section}>
          <Text style={[type.label, styles.muted]}>정리하는 중 · {processing.length}</Text>
          <View style={styles.card}>
            <GroupRows group={{ cards: processing.slice(0, PROCESSING_SHOWN) }} />
          </View>
        </View>
      )}
      <Bundles />
      <View style={styles.section}>
        <ViewPicker
          title="카테고리"
          count={cards.length}
          views={CATEGORY_VIEWS}
          view={view}
          onView={(key) => setView(key as LibraryView)}
          filters={[]}
          filter=""
          onFilter={() => {}}
        />
        <CategoryGrid view={view} groups={viewGroups(view, cards, facets)} />
      </View>
      {recent.length > 0 && (
        <View style={styles.section}>
          <SectionHeader title="최근 저장" link={`전체 ${cards.length}개 보기`} onLink={() => router.navigate('/library')} />
          <View style={styles.card}>
            <GroupRows group={{ cards: recent }} facets={facets} />
          </View>
        </View>
      )}
    </View>
  );
}

/**
 * 홈의 묶음 줄: 묶음을 옆으로 넘겨 보고 누르면 연다. ‘＋ 새 묶음’은 이름만 적어 그 자리에서 만든다.
 * 묶음은 사용자가 만든다(자동으로 생기지 않는다). 묶음 제안은 홈 위쪽의 AI 제안 카드에 있다.
 */
function Bundles({ hideWhenEmpty }: { hideWhenEmpty?: boolean }) {
  const bundles = useBundles();
  const [creating, setCreating] = useState(false);
  // 연결이 없으면 묶음을 읽을 수 없다. 줄을 비워 두지 않고 통째로 숨긴다.
  if (!Array.isArray(bundles)) return null;
  if (hideWhenEmpty && !bundles.length) return null;
  return (
    <View style={styles.section}>
      <SectionHeader title="묶음" link="＋ 새 묶음" onLink={() => setCreating(true)} />
      {/* 이름 칸은 아래 시트로 연다: 홈 가운데에서 칸을 펴면 자판에 가리고 화면이 튄다(메모 덧붙이기 시트와 같은 방식). */}
      <BottomSheet visible={creating} onClose={() => setCreating(false)} dense>
        <KeyboardAvoidingView behavior="padding">
          <NameForm
            label="새 묶음"
            submit="만들기"
            failedText="묶음을 만들지 못했어요. 입력한 이름은 그대로 두었어요."
            onSubmit={async (name) => {
              await store.createBundle(name);
              setCreating(false);
            }}
            onCancel={() => setCreating(false)}
          />
        </KeyboardAvoidingView>
      </BottomSheet>
      {bundles.length === 0 ? (
        <Text style={[type.caption, styles.muted]}>
          여행·선물처럼 한 가지 일에 쓸 자료를 모아 두는 곳이에요. ‘＋ 새 묶음’으로 이름만 정하면 돼요.
        </Text>
      ) : (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.strip}>
          {bundles.map((bundle) => (
            <Pressable
              key={bundle.id}
              style={styles.bundle}
              onPress={() => router.push({ pathname: '/bundle/[id]', params: { id: bundle.id } })}
              accessibilityRole="button"
              accessibilityLabel={`묶음 ${bundle.name}, 자료 ${bundle.materialCount}개`}
            >
              <Text style={type.heading}>{bundleEmoji(bundle.name)}</Text>
              <View style={styles.bundleText}>
                <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                  {bundle.name}
                </Text>
                <Text style={[type.caption, styles.muted]}>자료 {bundle.materialCount}</Text>
              </View>
            </Pressable>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** 한 화면에서 탭이었던 화면(전체 자료·묶음)의 머리: 하단 탭이 없으므로 홈으로 돌아가는 줄을 둔다. */
export function BackToHome() {
  return (
    <Pressable
      style={styles.back}
      onPress={() => router.navigate('/')}
      accessibilityRole="button"
      accessibilityLabel="홈으로"
      hitSlop={8}
    >
      <Icon name="back" color={colors.textPrimary} size={size.icon} />
      <Text style={[type.heading, styles.primary]}>홈</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 홈 요소 사이 간격(index.tsx content gap)과 같다.
  shelves: { gap: space.s18 },
  section: { gap: space.s10 },
  // 목록 카드는 보관함 묶어 보기(library.tsx)와 같은 모양
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, paddingHorizontal: space.s14, paddingVertical: space.s4 },
  strip: { gap: space.s8 },
  bundle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    maxWidth: 220,
    backgroundColor: colors.bgPage,
    borderRadius: radius.targetCard,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  bundleText: { flexShrink: 1, gap: space.s2 },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6, alignSelf: 'flex-start' },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
});
