import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { FailureBand, useSuggestions } from '../bundles';
import type { SuggestionList } from '../core/store';
import { colors } from '../ui';

type Question = SuggestionList['questions'][number];
type Addition = SuggestionList['additions'][number];

const openQuestion = (q: Question) => router.push({ pathname: '/suggestion/[id]', params: { id: q.id } });
const openAddition = (a: Addition) =>
  router.push({ pathname: '/bundle-candidates/[id]', params: { id: a.bundleId, name: a.bundleName } });

/**
 * 제안 모음(Figma D3·D4): 새 제안, 검토 중, 보류한 제안 n, 넘긴 제안 개수 띠.
 * 저장 직후 팝업은 없고 여기와 홈 한 줄에서만 제안을 본다.
 */
export default function Suggestions() {
  const list = useSuggestions();
  const ready = list && list !== 'unavailable' ? list : null;
  const fresh = ready?.questions.filter((q) => q.status === 'shown') ?? [];
  const reviewing = ready?.questions.filter((q) => q.status === 'accepted') ?? [];
  const deferred = ready?.questions.filter((q) => q.status === 'deferred') ?? [];
  const additions = ready?.additions ?? [];
  const failed = reviewing.some((q) => q.applyFailed) || additions.some((a) => a.applyFailed);
  const empty = ready && !fresh.length && !reviewing.length && !deferred.length && !additions.length;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          </Pressable>
          <Text style={styles.heading}>묶음 제안</Text>
        </View>
        {list === null ? null : list === 'unavailable' ? (
          <Text style={styles.empty}>연결되면 묶음 제안을 볼 수 있어요.</Text>
        ) : (
          <>
            {failed && (
              <FailureBand
                title="묶음 제안을 반영하지 못했어요"
                body="고른 자료와 제안은 그대로예요. 아직 아무 묶음도 생기지 않았어요. 제안을 열어 다시 시도해 주세요."
              />
            )}
            {(fresh.length > 0 || additions.length > 0) && <Text style={styles.section}>새 제안</Text>}
            {fresh.map((q) => (
              <SuggestionCard
                key={q.id}
                title={`제안 · ${q.purpose}`}
                body={`${q.purpose} 단서가 같은 자료 ${q.materialCount}개`}
                onPress={() => openQuestion(q)}
              />
            ))}
            {additions.map((a) => (
              <SuggestionCard
                key={a.bundleId}
                title={`제안 · ${a.bundleName}에 추가`}
                body={`기존 묶음 ‘${a.bundleName}’에 넣을 만한 자료 ${a.count}개`}
                badge={a.applyFailed ? '추가 실패' : undefined}
                onPress={() => openAddition(a)}
              />
            ))}
            {reviewing.length > 0 && <Text style={styles.section}>검토 중</Text>}
            {reviewing.map((q) => (
              <SuggestionCard
                key={q.id}
                title={`제안 · ${q.purpose}`}
                body={`자료 ${q.materialCount}개 · 목적 확인함 · 묶음은 아직 만들지 않았어요`}
                badge={q.applyFailed ? '만들기 실패' : undefined}
                onPress={() => openQuestion(q)}
              />
            ))}
            {deferred.length > 0 && <Text style={styles.section}>보류한 제안 {deferred.length}</Text>}
            {deferred.map((q) => (
              <SuggestionCard
                key={q.id}
                title={`제안 · ${q.purpose}`}
                body="‘나중에’로 둔 제안이에요 · 언제든 다시 확인할 수 있어요"
                onPress={() => openQuestion(q)}
              />
            ))}
            {empty && (
              <Text style={styles.empty}>
                {'아직 제안이 없어요.\n서로 다른 자료가 같은 지역·주제로 모이면 여기에서 물어볼게요.'}
              </Text>
            )}
            {ready!.dismissed > 0 && (
              <View style={styles.neutral}>
                <Text style={styles.neutralTitle}>넘긴 제안 {ready!.dismissed}개는 다시 보이지 않아요</Text>
                <Text style={styles.neutralBody}>
                  ‘아니에요’로 넘긴 제안은 같은 자료로 다시 제안하지 않아요. 새 자료가 생기면 새로운 제안으로 다시 보일 수 있어요.
                </Text>
              </View>
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function SuggestionCard({ title, body, badge, onPress }: { title: string; body: string; badge?: string; onPress: () => void }) {
  return (
    <Pressable style={styles.card} onPress={onPress} accessibilityRole="button">
      <Text style={styles.cardTitle}>{title}</Text>
      <Text style={styles.cardBody}>{body}</Text>
      {badge && <Text style={styles.badge}>{badge}</Text>}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: 16, paddingBottom: 40, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 16 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  section: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: 14, padding: 14, gap: 8 },
  cardTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  cardBody: { fontSize: 12, color: colors.textMuted },
  badge: {
    alignSelf: 'flex-start',
    fontSize: 13,
    fontWeight: '500',
    color: colors.statusDangerText,
    backgroundColor: colors.statusDangerBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  neutral: { backgroundColor: colors.statusNeutralBg, borderRadius: 14, padding: 14, gap: 4 },
  neutralTitle: { fontSize: 15, fontWeight: '500', color: colors.textSecondary },
  neutralBody: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', lineHeight: 22, marginTop: 60 },
});
