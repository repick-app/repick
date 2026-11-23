import { router } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { freshSuggestions, useSuggestions } from './bundles';
import { StatusBadge } from './design';
import { features } from './features';
import { colors, radius, space, type } from './ui';

/**
 * 기능 ‘물어볼 것 한곳에’(features.inbox): ‘확인할 내용’ 화면에서 묶음 제안도 함께 보인다.
 * 확인 필요·처리 문제와 묶음 제안이 서로 다른 화면에 흩어져 있던 것을 한 목록에서 보게 한다(제안의 답은 제안 모음에서 한다).
 */
export function useInboxSuggestions() {
  const suggestions = useSuggestions();
  // 기능 나누기(features.separate): 묶음 제안은 묶음 탭에서만 본다.
  if (!features.inbox || features.separate || !suggestions || suggestions === 'unavailable') return null;
  const fresh = freshSuggestions(suggestions);
  return fresh.count > 0 ? fresh : null;
}

export function InboxSuggestions({ fresh }: { fresh: { count: number; line: string } }) {
  return (
    <>
      <Text style={[type.heading, styles.text]}>묶음 제안 {fresh.count}</Text>
      <Pressable style={styles.card} onPress={() => router.push('/suggestions')} accessibilityRole="button">
        <Text style={[type.bodyStrong, styles.text]} numberOfLines={2}>
          {fresh.line}
        </Text>
        <Text style={[type.caption, styles.muted]}>함께 볼 자료를 묶을지 물어봐요 · 답하지 않으면 아무것도 바뀌지 않아요</Text>
        <StatusBadge tone="info" label="묶음 제안" />
      </Pressable>
    </>
  );
}

// 확인할 내용 화면(review.tsx)의 카드와 같은 모양
const styles = StyleSheet.create({
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
});
