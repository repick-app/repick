import { AgentMark } from './agentMark';
import { AgentSay } from './agentSay';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { suggestionRows } from './aiSuggestions';
import { AutoFileReport } from './autoFile';
import { useFinished } from './bundleFinish';
import { planOf, useChecks } from './bundlePlan';
import { bundleBriefText } from './core/bundleBrief';
import { checkKey, progressText } from './core/bundlePlan';
import { bundleEmoji } from './core/categories';
import { relativeDay } from './core/days';
import type { BundleCard, SuggestionList } from './core/store';
import { useFacets } from './facets';
import { features } from './features';
import { Icon } from './icons';
import { type Card, cardTitle, useMaterials } from './materials';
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
  const members = new Map<string, Card[]>();
  for (const card of cards) {
    for (const bundle of facets?.byId.get(card.id)?.bundles ?? []) {
      const list = names.get(bundle.id) ?? [];
      names.set(bundle.id, list);
      if (list.length < NAMES) list.push(card.targets || cardTitle(card.preview, card.kind));
      members.set(bundle.id, [...(members.get(bundle.id) ?? []), card]);
    }
  }
  // 묶음 탭 한마디(features.bundleBrief): 묶음마다 어디까지 챙겼는지와 끝냈는지를 읽는다(이 기기에 저장된 값).
  const brief = features.bundleBrief && features.bundleChecklist;
  const checks = useChecks(brief ? [...members.values()].flat().map(checkKey) : []);
  const finish = useFinished(brief && features.bundleFinish ? bundles.map((b) => b.id) : []);
  const states = new Map(
    bundles.map((b) => {
      const plan = planOf(members.get(b.id) ?? [], checks.isDone);
      const state = { name: b.name, materials: b.materialCount, ...plan.counts, finished: !!finish.at[b.id] };
      return [b.id, { ...state, progress: brief ? progressText(plan.counts, plan.kind) : '' }];
    }),
  );
  const line = brief ? bundleBriefText([...states.values()]) : '';
  const active = bundles.filter((b) => !states.get(b.id)?.finished);
  const finished = bundles.filter((b) => states.get(b.id)?.finished);
  // 끝낸 묶음에 넣을 자료 제안은 보이지 않는다(끝낸 묶음은 더 모으지 않는다).
  const rows = suggestionRows(null, suggestions).filter((row) => !(row.key.startsWith('a:') && finish.at[row.key.slice(2)]));
  const tile = (bundle: BundleCard, note?: string) => {
    const progress = states.get(bundle.id)?.progress;
    return {
      key: bundle.id,
      emoji: bundleEmoji(bundle.name),
      name: bundle.name,
      count: bundle.materialCount,
      preview:
        [note, progress].filter(Boolean).join(' · ') ||
        names.get(bundle.id)?.join(' · ') ||
        (bundle.materialCount
          ? bundle.lastAddedAt
            ? `최근 추가 · ${relativeDay(bundle.lastAddedAt)}`
            : undefined
          : '이름만 만든 묶음'),
      onPress: () => onOpen(bundle.id),
    };
  };

  return (
    <View style={styles.showcase}>
      <AutoFileReport />
      {line ? (
        features.agentSay ? (
          <AgentSay text={line} />
        ) : (
          <Text style={[type.body, styles.secondary]} accessibilityLiveRegion="polite">
            {line}
          </Text>
        )
      ) : null}
      {rows.length > 0 && (
        <View style={styles.block}>
          <View style={styles.head}>
            <AgentMark icon="spark" color={colors.statusInfoText} />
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
        <>
          <TileGrid heroNote="최근에 본 묶음" tiles={active.map((bundle) => tile(bundle))} />
          {finished.length > 0 && (
            <View style={styles.block}>
              <Text style={[type.label, styles.muted]} accessibilityRole="header">
                끝낸 묶음 · {finished.length}
              </Text>
              <TileGrid tiles={finished.map((bundle) => tile(bundle, `${relativeDay(finish.at[bundle.id]!)} 끝냄`))} />
            </View>
          )}
        </>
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
