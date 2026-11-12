import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import type { ReviewList } from '../core/store';
import { useReview } from '../materials';
import { colors } from '../ui';

type Entry = ReviewList['materials'][number];
type Task = Entry['tasks'][number];

const FALLBACK: Record<string, string> = { text: '텍스트 메모', link: '링크', image: '사진' };

const titleOf = (e: Entry) =>
  (e.material.title ?? e.material.preview ?? '').split('\n')[0] || FALLBACK[e.material.kind];

/** 할 일 한 줄: ‘오름결 카페 · 변경 제안 2’ / ‘자료 · 변경 제안 1’ */
const scope = (t: Task) => (t.itemId ? t.itemName || '이름 없는 대상' : '자료');

const describe = (t: Task) => {
  switch (t.kind) {
    case 'processing_failed':
      return '정리하다 멈췄어요 · 원본은 저장돼 있어요';
    case 'link_candidates':
      return `${scope(t)} · 같은 대상인지 확인해 주세요`;
    case 'link_held':
      return `${scope(t)} · 구분 단서가 부족해 연결을 보류했어요`;
    case 'link_needs_confirmation':
      return `${scope(t)} · 지금 연결과 다른 근거가 나왔어요`;
    case 'map_conflict':
      return '지금 위치와 새 자료의 위치가 달라요 · 확인 전까지 지금 위치를 써요';
    default:
      return `${scope(t)} · 변경 제안 ${t.count}`;
  }
};

const LINK_TASKS: Task['kind'][] = ['link_candidates', 'link_held', 'link_needs_confirmation'];

/** 카드 칩: 연결 할 일이 있으면 ‘연결 확인 필요’, 위치 충돌뿐이면 ‘위치 정보 충돌’, 아니면 ‘변경 확인 필요’ */
const confirmChip = (tasks: Task[]) =>
  tasks.some((t) => LINK_TASKS.includes(t.kind))
    ? '연결 확인 필요'
    : tasks.every((t) => t.kind === 'map_conflict')
      ? '위치 정보 충돌'
      : '변경 확인 필요';

/** 확인 필요가 위치 충돌뿐이면 그 대상의 위치 카드로, 아니면 자료 상세로 간다. */
function open(e: Entry, category: Task['category']) {
  const tasks = e.tasks.filter((t) => t.category === category);
  const targets = new Set(tasks.map((t) => (t.kind === 'map_conflict' ? t.targetId : null)));
  // 서로 다른 대상의 충돌이 섞이면 자료 상세에서 항목별 ‘지도’로 간다.
  const target = targets.size === 1 ? [...targets][0] : null;
  if (target) router.push({ pathname: '/target/[id]', params: { id: target } });
  else router.push({ pathname: '/material/[id]', params: { id: e.material.id } });
}

function Section({
  title,
  entries,
  category,
  count = entries.length,
}: {
  title: string;
  entries: Entry[];
  category: Task['category'];
  count?: number;
}) {
  if (count === 0) return null;
  return (
    <>
      <Text style={styles.section}>
        {title} {count}
      </Text>
      {entries.map((e) => (
        <Pressable
          key={e.material.id}
          style={styles.card}
          onPress={() => open(e, category)}
          accessibilityRole="button"
        >
          <Text style={styles.title} numberOfLines={2}>
            {titleOf(e)}
          </Text>
          {e.tasks
            .filter((t) => t.category === category)
            .map((t, i) => (
              <Text key={`${t.kind}:${t.itemId ?? ''}:${i}`} style={styles.line}>
                {describe(t)}
                {t.deferred ? ' · 나중에 확인' : ''}
              </Text>
            ))}
          <View style={styles.chips}>
            <Text style={category === 'problem' ? styles.problemChip : styles.confirmChip}>
              {category === 'problem' ? '정리 문제' : confirmChip(e.tasks.filter((t) => t.category === 'confirm'))}
            </Text>
            {category === 'confirm' && e.shareHidden && <Text style={styles.neutralChip}>공유에서 숨김 중</Text>}
          </View>
        </Pressable>
      ))}
    </>
  );
}

/** 홈 ‘확인할 내용’: 확인 필요(변경 제안)와 처리 문제를 나눠 자료별로 보여 준다. */
export default function Review() {
  const review = useReview();
  const entries = review && review !== 'unavailable' ? review.materials : [];
  const of = (category: Task['category']) => entries.filter((e) => e.tasks.some((t) => t.category === category));
  const suggestionProblems = review && review !== 'unavailable' ? review.suggestionProblems : 0;
  const problems = of('problem');

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.back}>‹</Text>
          </Pressable>
          <Text style={styles.heading}>확인할 내용</Text>
        </View>
        {review === null ? (
          <Text style={styles.empty}>불러오는 중…</Text>
        ) : review === 'unavailable' ? (
          <Text style={styles.empty}>연결되면 볼 수 있어요.</Text>
        ) : entries.length === 0 && !suggestionProblems ? (
          <Text style={styles.empty}>확인할 내용이 없어요.</Text>
        ) : (
          <>
            <Section title="확인 필요" entries={of('confirm')} category="confirm" />
            <Section title="처리 문제" entries={problems} category="problem" count={problems.length + (suggestionProblems ? 1 : 0)} />
            {suggestionProblems > 0 && (
              // 묶음 제안 만들기·추가 실패: 자료 하나에 묶이지 않아 제안 모음에서 다시 시도한다.
              <Pressable style={styles.card} onPress={() => router.push('/suggestions')} accessibilityRole="button">
                <Text style={styles.title}>묶음 제안을 반영하지 못했어요</Text>
                <Text style={styles.line}>아무 묶음도 생기지 않았고 자료·제안은 그대로예요 · 제안 모음에서 다시 시도해 주세요</Text>
                <Text style={styles.problemChip}>제안 문제</Text>
              </Pressable>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const chip = { fontSize: 12, fontWeight: '600' as const, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' as const, alignSelf: 'flex-start' as const };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 12 },
  back: { fontSize: 28, color: colors.textPrimary, lineHeight: 30 },
  heading: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  section: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginTop: 8 },
  card: { backgroundColor: colors.bgPage, borderRadius: 12, padding: 14, gap: 6 },
  title: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  line: { fontSize: 13, color: colors.textMuted },
  confirmChip: { ...chip, color: colors.textPrimary, backgroundColor: colors.statusWarnBg },
  chips: { flexDirection: 'row', gap: 6 },
  neutralChip: { ...chip, color: colors.textSecondary, backgroundColor: colors.statusNeutralBg },
  problemChip: { ...chip, color: colors.statusDangerText, backgroundColor: colors.statusDangerBg },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
});
