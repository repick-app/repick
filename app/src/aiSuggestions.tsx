import { AgentMark } from './agentMark';
import { router } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { ReviewList, SuggestionList } from './core/store';
import { Icon } from './icons';
import { colors, radius, size, space, type } from './ui';

/** 카드에 바로 보일 제안 수. 넘으면 ‘모두 보기’ 한 줄로 모은다(홈의 자료 목록을 아래로 밀지 않게 적게 둔다). */
const SHOWN = 2;

type Row = { key: string; title: string; detail: string; onPress: () => void };

/** 지금 답할 수 있는 제안을 한 줄씩: 새 묶음 질문 → 기존 묶음에 넣을 자료 → 확인할 내용 */
export function suggestionRows(
  review: ReviewList | 'unavailable' | null | undefined,
  suggestions: SuggestionList | 'unavailable' | null | undefined,
): Row[] {
  const rows: Row[] = [];
  if (suggestions && suggestions !== 'unavailable') {
    for (const q of suggestions.questions.filter((q) => q.status === 'shown')) {
      rows.push({
        key: `q:${q.id}`,
        title: `${q.clues.map((c) => c.name).join(' ')} 자료 ${q.materialCount}개를 묶어 둘까요?`,
        detail: '같은 지역·주제의 자료를 한곳에 모아 볼 수 있어요',
        onPress: () => router.push({ pathname: '/suggestion/[id]', params: { id: q.id } }),
      });
    }
    for (const a of suggestions.additions) {
      rows.push({
        key: `a:${a.bundleId}`,
        title: `‘${a.bundleName}’에 넣을 만한 자료 ${a.count}개`,
        detail: '넣을 자료를 골라요',
        onPress: () => router.push({ pathname: '/bundle-candidates/[id]', params: { id: a.bundleId } }),
      });
    }
  }
  if (review && review !== 'unavailable' && (review.materials.length > 0 || review.suggestionProblems > 0)) {
    const count = review.badge > 0 ? review.badge : review.materials.length;
    rows.push({
      key: 'review',
      title: count > 0 ? `확인할 내용 ${count}건` : '확인할 내용',
      detail: '같은 대상인지, 정리한 값을 바꿀지 알려 주세요',
      onPress: () => router.push('/review'),
    });
  }
  return rows;
}

/**
 * 기능 ‘AI 제안 카드’(features.aiCard): 홈에 흩어져 있던 제안(머리의 ‘확인할 내용’ 알약, 한 줄짜리 ‘묶음 제안’)을
 * 카드 하나로 모아 무엇을 제안하는지 문장으로 보인다. 줄을 누르면 그 제안에 바로 답하는 화면으로 간다.
 * 답하지 않으면 아무것도 바뀌지 않는다(제안은 동의해야만 적용된다). 제안이 없으면 카드도 없다.
 * 묶음 제안은 AI가 정리한 지역·주제 값을 규칙으로 모아 만든 것이고, 확인할 내용은 AI가 정리하다 생긴 변경 제안·연결 후보다.
 */
export function AiSuggestions({
  review,
  suggestions,
}: {
  review: ReviewList | 'unavailable' | null | undefined;
  suggestions: SuggestionList | 'unavailable' | null | undefined;
}) {
  const rows = suggestionRows(review, suggestions);
  if (!rows.length) return null;
  const shown = rows.slice(0, SHOWN);
  return (
    <View style={styles.card}>
      <View style={styles.head}>
        <AgentMark icon="spark" color={colors.statusInfoText} />
        <Text style={[type.label, styles.title]}>AI 제안 {rows.length}</Text>
        <Text style={[type.caption, styles.note]}>답해야만 바뀌어요</Text>
      </View>
      {shown.map((row) => (
        <Pressable
          key={row.key}
          style={styles.row}
          onPress={row.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${row.title}, ${row.detail}`}
        >
          <View style={styles.text}>
            {/* 한 줄에 제안 하나(설명은 읽어 주는 이름에만 둔다). */}
            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
              {row.title}
            </Text>
          </View>
          <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
        </Pressable>
      ))}
      {rows.length > SHOWN && (
        <Pressable onPress={() => router.push('/review')} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.more]}>제안 {rows.length}개 모두 보기</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: colors.statusInfoBg, borderRadius: radius.card, padding: space.s12, gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  title: { flex: 1, color: colors.statusInfoText },
  note: { color: colors.statusInfoText },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgPage,
    borderRadius: radius.control,
    paddingHorizontal: space.s12,
    paddingVertical: space.s10,
  },
  text: { flex: 1, gap: space.s2 },
  primary: { color: colors.textPrimary },
  more: { color: colors.statusInfoText, textAlign: 'center' },
});
