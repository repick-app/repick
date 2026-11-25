import { AgentWays } from '../../agentWay';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { reportLine } from '../../agentReport';
import { store } from '../../core/expo';
import { features } from '../../features';
import { BackToHome } from '../../homeShelves';
import { Icon } from '../../icons';
import { useInboxSuggestions } from '../../inbox';
import { PROCESSING_BADGE, useMaterials, useReview } from '../../materials';
import { colors, radius, screenTop, size, space, type } from '../../ui';

/** 최근에 정리한 자료로 보일 개수 */
const RECENT = 5;
const AXES: [string, string][] = [
  ['kind', '종류'],
  ['topic', '주제'],
  ['region', '지역'],
];

type Learned = { learned: string[]; vocabulary: Record<string, string[]> };

/**
 * 에이전트 탭(features.agentStructure): 에이전트와 주고받는 것을 한곳에 모은다.
 * 물어볼 것(확인할 내용·묶음 제안) · 최근에 정리한 것 · 내 정리 기준 · 배운 것(고친 분류, 자주 쓰는 분류).
 * 새 기능은 없다. 설정·홈·보관함에 흩어져 있던 것을 모아 보여 주고, 누르면 원래 화면으로 간다.
 */
export default function Agent() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const review = useReview();
  const inbox = useInboxSuggestions();
  // undefined: 읽는 중 · null: 읽지 못함(연결 없음·서버 기능 꺼짐)
  const [rules, setRules] = useState<string | null | undefined>(undefined);
  const [learned, setLearned] = useState<Learned | null | undefined>(undefined);

  useFocusEffect(
    useCallback(() => {
      let current = true;
      void store.agentRules().then((r) => current && setRules(r === 'unavailable' ? null : r.rules));
      void store.agentState().then((s) => current && setLearned(s === 'unavailable' ? null : s));
      return () => {
        current = false;
      };
    }, []),
  );

  const reviewCount = review && review !== 'unavailable' ? review.badge : 0;
  const processing = cards.filter((c) => c.badge === PROCESSING_BADGE.processing).length;
  // 배지가 없는 자료 = 정리가 끝난 자료(최근 저장순)
  const organized = cards.filter((c) => !c.badge).slice(0, RECENT);
  // 홈에서 연 에이전트 화면(탭이 아닐 때): 정리 기준과 배운 것만 보인다.
  const only = features.agentBrief && !features.agentStructure;
  const vocabulary = AXES.map(([axis, label]) => [label, learned?.vocabulary[axis] ?? []] as const).filter(([, names]) => names.length);

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
      {/* 에이전트 한마디(features.agentBrief): 탭이 아니라 홈에서 여는 화면이라 돌아가는 줄을 두고, 홈·묶음 탭에 있는 것은 다시 보이지 않는다. */}
      {only && <BackToHome />}
      <Text style={[type.title, styles.text]} accessibilityRole="header">
        에이전트
      </Text>
      {only && <Text style={[type.caption, styles.secondary]}>정리할 때 따르는 기준과, 고친 것에서 배운 것이에요.</Text>}
      {/* 에이전트가 일하는 방식(features.agentWay) */}
      {features.agentWay && <AgentWays />}

      {!only && <Section title="물어볼 것">
        {reviewCount > 0 && (
          <Row title={`확인할 내용 ${reviewCount}`} detail="바꿀지, 같은 대상인지 확인해 주세요" onPress={() => router.push('/review')} />
        )}
        {inbox && <Row title={`묶음 제안 ${inbox.count}`} detail={inbox.line} onPress={() => router.push('/suggestions')} />}
        {reviewCount === 0 && !inbox && <Text style={[type.body, styles.muted]}>지금은 물어볼 것이 없어요.</Text>}
      </Section>}

      {!only && <Section title="최근에 정리한 것" note={processing > 0 ? `정리 중 ${processing}건` : undefined}>
        {organized.length === 0 && <Text style={[type.body, styles.muted]}>아직 정리한 자료가 없어요.</Text>}
        {organized.map((card) => (
          <Row
            key={card.id}
            title={reportLine(card, cards)}
            onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
          />
        ))}
      </Section>}

      <Section title="내 정리 기준">
        <Row
          title={rules ? rules : rules === null ? '연결되면 볼 수 있어요' : rules === '' ? '아직 적은 기준이 없어요' : '불러오는 중…'}
          detail="정리할 때 따를 기준을 내 말로 적어요 · 누르면 고칠 수 있어요"
          lines={4}
          onPress={() => router.push('/agent-rules')}
        />
      </Section>

      <Section title="배운 것">
        {learned === undefined && <Text style={[type.body, styles.muted]}>불러오는 중…</Text>}
        {learned === null && <Text style={[type.body, styles.muted]}>연결되면 볼 수 있어요.</Text>}
        {learned && learned.learned.length === 0 && vocabulary.length === 0 && (
          <Text style={[type.body, styles.muted]}>자료가 쌓이고 분류를 고치면 여기에 모여요.</Text>
        )}
        {learned && learned.learned.length > 0 && (
          <View style={styles.block}>
            <Text style={[type.label, styles.secondary]}>내가 고친 분류</Text>
            {learned.learned.map((line) => (
              <Text key={line} style={[type.body, styles.text]}>
                {line}
              </Text>
            ))}
          </View>
        )}
        {vocabulary.length > 0 && (
          <View style={styles.block}>
            <Text style={[type.label, styles.secondary]}>자주 쓰는 분류</Text>
            {vocabulary.map(([label, names]) => (
              <Text key={label} style={[type.body, styles.text]}>
                {label} · {names.join(', ')}
              </Text>
            ))}
          </View>
        )}
      </Section>
    </ScrollView>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <View style={styles.head}>
        <Text style={[type.heading, styles.title]}>{title}</Text>
        {note && <Text style={[type.caption, styles.muted]}>{note}</Text>}
      </View>
      <View style={styles.card}>{children}</View>
    </View>
  );
}

function Row({ title, detail, lines = 1, onPress }: { title: string; detail?: string; lines?: number; onPress: () => void }) {
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={detail ? `${title}, ${detail}` : title}>
      <View style={styles.rowText}>
        <Text style={[type.bodyStrong, styles.text]} numberOfLines={lines}>
          {title}
        </Text>
        {detail && (
          <Text style={[type.caption, styles.muted]} numberOfLines={1}>
            {detail}
          </Text>
        )}
      </View>
      <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 160, gap: space.s18 },
  section: { gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  rowText: { flex: 1, gap: space.s2 },
  block: { gap: space.s4 },
  text: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
});
