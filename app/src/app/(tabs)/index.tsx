import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ReauthNotice } from '../../account';
import { freshSuggestions, useBundles, useSuggestions } from '../../bundles';
import { BudgetBanner, MaterialCard, OfflineBanner, QuickTerms, SearchBar, useMaterials, useReview } from '../../materials';
import { colors } from '../../ui';
import { useAuthState } from '../_layout';

const JUST_SAVED = 5;
const FREQUENT = 4;

export default function Home() {
  const cards = useMaterials();
  const reauth = useAuthState() === 'reauth_required';
  const review = useReview();
  const hasReview = review && review !== 'unavailable' && (review.materials.length > 0 || review.suggestionProblems > 0);
  const suggestions = useSuggestions();
  // 묶음 제안 한 줄: 저장 직후 팝업 없이 여기와 제안 모음에서만 보인다.
  const fresh = suggestions && suggestions !== 'unavailable' ? freshSuggestions(suggestions) : null;
  const bundles = useBundles();
  // 한 번 이상 연 묶음을 자주 연 순서로
  const frequent = Array.isArray(bundles)
    ? bundles.filter((b) => b.openCount > 0).sort((a, b) => b.openCount - a.openCount).slice(0, FREQUENT)
    : [];
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.logo}>repick</Text>
          <View style={styles.headerRight}>
            {hasReview && (
              // 배지 수는 확인 필요 자료 수만(처리 문제는 목록에서만 보인다).
              <Pressable
                style={styles.reviewPill}
                onPress={() => router.push('/review')}
                accessibilityRole="button"
              >
                <Text style={styles.reviewText}>확인할 내용{review.badge > 0 ? ` ${review.badge}` : ''}</Text>
              </Pressable>
            )}
            <Pressable
              onPress={() => router.push('/settings')}
              accessibilityRole="button"
              accessibilityLabel="설정"
              hitSlop={8}
            >
              <Ionicons name="person-circle-outline" size={28} color={colors.text} />
            </Pressable>
          </View>
        </View>
        {fresh && fresh.count > 0 && (
          <Pressable style={styles.suggestion} onPress={() => router.push('/suggestions')} accessibilityRole="button">
            <Text style={styles.suggestionText} numberOfLines={1}>
              묶음 제안 {fresh.count} · {fresh.line}
            </Text>
            <Text style={styles.sectionLink}>보기</Text>
          </Pressable>
        )}
        {reauth && <ReauthNotice />}
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        <Text style={styles.title}>무엇을 다시 찾을까요?</Text>
        <SearchBar />
        <QuickTerms />
        {cards.length ? (
          <>
            <Text style={styles.section}>방금 저장</Text>
            {cards.slice(0, JUST_SAVED).map((card) => (
              <MaterialCard key={card.id} card={card} />
            ))}
          </>
        ) : (
          // 재인증 필요면 서버 자료가 숨겨져 있을 뿐이라 ‘저장한 자료가 없어요’라고 하지 않는다.
          !reauth && <Text style={styles.empty}>{'아직 저장한 자료가 없어요.\n‘+ 저장’으로 첫 자료를 남겨 보세요.'}</Text>
        )}
        {frequent.length > 0 && (
          <>
            <View style={styles.sectionHead}>
              <Text style={styles.section}>자주 여는 묶음</Text>
              <Pressable onPress={() => router.navigate('/collections')} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.sectionLink}>묶음 전체</Text>
              </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.frequent}>
              {frequent.map((b) => (
                <Pressable
                  key={b.id}
                  style={styles.bundle}
                  onPress={() => router.push({ pathname: '/bundle/[id]', params: { id: b.id } })}
                  accessibilityRole="button"
                >
                  <Text style={styles.bundleName} numberOfLines={1}>
                    {b.name}
                  </Text>
                  <Text style={styles.bundleMeta}>자료 {b.materialCount}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  headerRight: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  reviewPill: { backgroundColor: colors.notice, borderRadius: 16, paddingHorizontal: 12, paddingVertical: 6 },
  reviewText: { fontSize: 13, fontWeight: '600', color: colors.text },
  logo: { fontSize: 22, fontWeight: '800', color: colors.text },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 14 },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 20 },
  sectionHead: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-end' },
  sectionLink: { fontSize: 13, fontWeight: '500', color: colors.primary },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.primarySoft,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    marginTop: 8,
  },
  suggestionText: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.primary },
  frequent: { gap: 10 },
  bundle: {
    width: 160,
    backgroundColor: colors.card,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 14,
    gap: 2,
  },
  bundleName: { fontSize: 15, fontWeight: '500', color: colors.text },
  bundleMeta: { fontSize: 12, color: colors.muted },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22, marginTop: 120 },
});
