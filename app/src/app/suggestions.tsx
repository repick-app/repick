import { AgentEmpty } from '../agentWay';
import { features } from '../features';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { clueText, useSuggestions } from '../bundles';
import type { SuggestionList } from '../core/store';
import { Band, StatusBadge } from '../design';
import { Icon } from '../icons';
import { colors, radius, screenTop, size, space, type } from '../ui';

type Question = SuggestionList['questions'][number];
type Addition = SuggestionList['additions'][number];

const openQuestion = (q: Question) => router.push({ pathname: '/suggestion/[id]', params: { id: q.id } });
const openAddition = (a: Addition) =>
  router.push({
    pathname: '/bundle-candidates/[id]',
    params: { id: a.bundleId, name: a.bundleName },
  });

/** ‘성수에서 저장한 카페 자료 5개’(Figma D4 130:1394). 지역 단서가 없으면 단서 이름으로 말한다. */
function gathered(q: Question) {
  const region = q.clues.find((c) => c.axis === 'region')?.name;
  const topics = q.clues
    .filter((c) => c.axis === 'topic')
    .map((c) => `${c.name} `)
    .join('');
  return region
    ? `${region}에서 저장한 ${topics}자료 ${q.materialCount}개`
    : `${clueText(q.clues)} 단서가 같은 자료 ${q.materialCount}개`;
}

/**
 * 제안 모음(Figma D3·D4): 새 제안, 검토 중, 보류한 제안 n, 넘긴 제안 개수 띠.
 * 저장 직후 팝업은 없고 여기와 홈 한 줄에서만 제안을 본다.
 */
export default function Suggestions() {
  const insets = useSafeAreaInsets();
  const list = useSuggestions();
  const ready = list && list !== 'unavailable' ? list : null;
  const fresh = ready?.questions.filter((q) => q.status === 'shown') ?? [];
  const reviewing = ready?.questions.filter((q) => q.status === 'accepted') ?? [];
  const deferred = ready?.questions.filter((q) => q.status === 'deferred') ?? [];
  const additions = ready?.additions ?? [];
  const failedQuestion = reviewing.find((q) => q.applyFailed);
  const failed = !!failedQuestion || additions.some((a) => a.applyFailed);
  const empty = ready && !fresh.length && !reviewing.length && !deferred.length && !additions.length;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.header}>
        <Pressable
          style={styles.back}
          onPress={() => router.back()}
          accessibilityRole="button"
          accessibilityLabel="뒤로"
          hitSlop={8}
        >
          <Icon name="back" color={colors.textPrimary} size={size.icon} />
          <Text style={[type.heading, styles.text]} accessibilityRole="header">
            묶음 제안
          </Text>
        </Pressable>
      </View>
      {list === null ? null : list === 'unavailable' ? (
        <Text style={[type.body, styles.empty]}>연결되면 묶음 제안을 볼 수 있어요.</Text>
      ) : (
        <>
          {failed &&
            (failedQuestion ? (
              <Band
                tone="danger"
                title={`‘${failedQuestion.purpose}’ 묶음을 만들지 못했어요`}
                body="고른 자료와 제안은 그대로예요. 아직 아무 묶음도 생기지 않았어요."
              />
            ) : (
              <Band
                tone="danger"
                title="묶음 제안을 반영하지 못했어요"
                body="고른 자료와 제안은 그대로예요. 아직 아무 묶음도 생기지 않았어요. 제안을 열어 다시 시도해 주세요."
              />
            ))}
          {failedQuestion ? (
            // 만들기에 실패하면(D3) 섹션 제목 없이 실패한 검토 중 제안을 먼저 보인다.
            <>
              {reviewing.map((q) => (
                <SuggestionCard
                  key={q.id}
                  title={`제안 · ${q.purpose}`}
                  body={`${gathered(q)} · 목적 확인함`}
                  spoken={`자료 ${q.materialCount}개 · 목적 확인함 · 묶음은 아직 만들지 않았어요`}
                  badge={q.applyFailed ? '만들기 실패' : undefined}
                  onPress={() => openQuestion(q)}
                />
              ))}
              {fresh.map((q) => (
                <SuggestionCard
                  key={q.id}
                  title={`제안 · ${q.purpose}`}
                  body={gathered(q)}
                  spoken={`${q.purpose} 단서가 같은 자료 ${q.materialCount}개`}
                  onPress={() => openQuestion(q)}
                />
              ))}
              {additions.map((a) => (
                <SuggestionCard
                  key={a.bundleId}
                  title={`제안 · ${a.bundleName}에 추가`}
                  body={`기존 묶음 ‘${a.bundleName}’에 자료 ${a.count}개 추가 · 대기 중`}
                  spoken={`기존 묶음 ‘${a.bundleName}’에 넣을 만한 자료 ${a.count}개`}
                  badge={a.applyFailed ? '추가 실패' : undefined}
                  onPress={() => openAddition(a)}
                />
              ))}
            </>
          ) : (
            <>
              {(fresh.length > 0 || additions.length > 0) && <Section title="새 제안" />}
              {fresh.map((q) => (
                <SuggestionCard
                  key={q.id}
                  title={`제안 · ${q.purpose}`}
                  body={gathered(q)}
                  spoken={`${q.purpose} 단서가 같은 자료 ${q.materialCount}개`}
                  onPress={() => openQuestion(q)}
                />
              ))}
              {additions.map((a) => (
                <SuggestionCard
                  key={a.bundleId}
                  title={`제안 · ${a.bundleName}에 추가`}
                  body={`기존 묶음 ‘${a.bundleName}’에 자료 ${a.count}개 추가 · 대기 중`}
                  spoken={`기존 묶음 ‘${a.bundleName}’에 넣을 만한 자료 ${a.count}개`}
                  badge={a.applyFailed ? '추가 실패' : undefined}
                  onPress={() => openAddition(a)}
                />
              ))}
              {reviewing.length > 0 && <Section title="검토 중" />}
              {reviewing.map((q) => (
                <SuggestionCard
                  key={q.id}
                  title={`제안 · ${q.purpose}`}
                  body={`${gathered(q)} · 목적 확인함`}
                  spoken={`자료 ${q.materialCount}개 · 목적 확인함 · 묶음은 아직 만들지 않았어요`}
                  badge={q.applyFailed ? '만들기 실패' : undefined}
                  onPress={() => openQuestion(q)}
                />
              ))}
            </>
          )}
          {deferred.length > 0 && <Section title={`보류한 제안 ${deferred.length}`} />}
          {deferred.map((q) => (
            <SuggestionCard
              key={q.id}
              title={`제안 · ${q.purpose}`}
              body="‘나중에’로 둔 제안이에요 · 언제든 다시 확인할 수 있어요"
              onPress={() => openQuestion(q)}
            />
          ))}
          {empty &&
            (features.agentWay ? (
              <AgentEmpty text="아직 제안할 묶음이 없어요. 서로 다른 자료가 같은 지역·주제로 모이면 여기서 여쭤볼게요." />
            ) : (
              <Text style={[type.body, styles.empty]}>
                {'아직 제안이 없어요.\n서로 다른 자료가 같은 지역·주제로 모이면 여기에서 물어볼게요.'}
              </Text>
            ))}
          {ready!.dismissed > 0 && (
            <Band
              tone="neutral"
              title={`넘긴 제안 ${ready!.dismissed}개는 다시 보이지 않아요`}
              body="‘아니에요’로 넘긴 제안은 같은 자료로 다시 제안하지 않아요. 새 자료가 생기면 새로운 제안으로 다시 보일 수 있어요."
            />
          )}
        </>
      )}
    </ScrollView>
  );
}

function Section({ title }: { title: string }) {
  return (
    <Text style={[type.heading, styles.text]} accessibilityRole="header">
      {title}
    </Text>
  );
}

/** spoken: 시안 문구로 바뀌기 전 본문. 접근성 이름은 이전 그대로 둔다. */
function SuggestionCard(props: { title: string; body: string; spoken?: string; badge?: string; onPress: () => void }) {
  const { title, body, spoken, badge, onPress } = props;
  return (
    <Pressable
      style={styles.card}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[title, spoken ?? body, badge].filter(Boolean).join(', ')}
    >
      <Text style={[type.bodyStrong, styles.text]}>{title}</Text>
      <Text style={[type.caption, styles.muted]}>{body}</Text>
      {badge && <StatusBadge tone="danger" label={badge} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: 40, gap: space.s14 },
  // 시안 헤더 줄은 빈 Frame(130:1358, 높이 100) 때문에 높이가 100이다.
  // 다른 화면의 머리 줄과 같은 공통 값을 쓴다(화면 머리 통일이 꺼져 있으면 시안 값 100).
  header: { height: size.headerSpacer, flexDirection: 'row', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  card: {
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
    gap: space.s8,
  },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: 60 },
});
