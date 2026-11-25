import { router, useFocusEffect } from 'expo-router';
import { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ReauthNotice } from '../../account';
import { AgentBrief } from '../../agentBrief';
import { AgentReport } from '../../agentReport';
import { AutoFileReport } from '../../autoFile';
import { AiSuggestions } from '../../aiSuggestions';
import { freshSuggestions, useBundles, useSuggestions } from '../../bundles';
import { Logo, SectionHeader } from '../../design';
import { features } from '../../features';
import { HomeBrowse } from '../../homeBrowse';
import { HomeShelves } from '../../homeShelves';
import { useFixture } from '../../fixture';
import { Icon } from '../../icons';
import {
  BudgetBanner,
  type Card,
  cardTitle,
  MaterialCard,
  OfflineBanner,
  QuickTerms,
  SearchBar,
  useMaterials,
  useReview,
} from '../../materials';
import { MemoHome } from '../../memoHome';
import { PickDeck } from '../../picks';
import { QuickNote } from '../../quickNote';
import { Resurface } from '../../resurface';
import { FirstGuide, PURPOSE, SaveWays } from '../../saveWays';
import { TalkHome } from '../../talk';
import { colors, radius, screenTop, size, space, type } from '../../ui';
import { useAuthState } from '../_layout';
import { useHideSave } from './_layout';

const JUST_SAVED = 5;
// 시안(50:489)은 자주 여는 묶음 두 개를 한 줄에 나눠 놓는다.
const FREQUENT = 2;

// 홈 · 채택(Figma 50:438). ‘최근 본 대상’은 앱에 최근 본 대상 기록이 없어 비워 둔다(#114 기능 없음).
export default function Home() {
  const fixture = useFixture();
  const reauth = useAuthState() === 'reauth_required';
  // 대화 홈(features.talkHome): 홈을 에이전트와 주고받는 대화로 그린다. 재로그인 필요·고정 데이터·한 화면은 원래 홈이다.
  if (features.talkHome && !fixture && !reauth && !features.oneScreen) return <TalkHome />;
  // 메모 벽(features.memoHome): 홈을 메모 앱의 첫 화면(적는 칸 + 메모 카드 벽)으로 그린다. 같은 경우에 원래 홈으로 돌아간다.
  if (features.memoHome && !fixture && !reauth && !features.oneScreen) return <MemoHome />;
  return <ClassicHome />;
}

function ClassicHome() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const fixture = useFixture();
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
  // 홈에서 바로 보기(features.homeBrowse): 저장한 자료를 촘촘한 목록과 한 번 누르는 칩으로 보인다.
  // 재로그인 필요일 때와 고정 데이터 화면은 원래 모습 그대로다.
  const browse = features.homeBrowse && !reauth && !fixture && cards.length > 0;
  // 목적과 저장 방법 보이기(features.homeGuide): 제목 아래 한 줄로 앱이 하는 일을, 검색 위에 저장하는 방법 다섯 가지를 보인다.
  // 저장 줄이 있는 동안 홈에서는 떠 있는 ‘＋ 저장’을 숨긴다(같은 일을 하는 버튼이 겹치지 않게). 고정 데이터 화면은 원래 홈이다.
  const guide = features.homeGuide && !fixture;
  // AI 제안 카드(features.aiCard): 머리의 ‘확인할 내용’ 알약과 한 줄짜리 ‘묶음 제안’을 카드 하나로 모은다.
  const aiCard = features.aiCard && !fixture;
  // 한 화면(features.oneScreen): 하단 탭 없이 묶음·카테고리·최근 저장까지 홈에 차례로 놓는다. 재로그인 필요와 고정 데이터 화면은 원래 홈이다.
  const one = features.oneScreen && !fixture && !reauth;
  // 다시 집어 드릴게요(features.repickHome): 에이전트 알림 넷을 종이 묶음 하나로 모은다. 재로그인 필요·고정 데이터·한 화면은 원래대로다.
  const deck = features.repickHome && !fixture && !reauth && !one;
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      if (!guide) return;
      hideSave(true);
      return () => hideSave(false);
    }, [guide, hideSave]),
  );
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
      // 바로 적기: 자판이 떠 있어도 ‘맡기기’가 한 번에 눌리게 한다.
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.header}>
        <Logo variant="home" />
        {hasReview && !aiCard && (
          // 배지 수는 확인 필요 자료 수만(처리 문제는 목록에서만 보인다).
          <Pressable style={styles.reviewPill} onPress={() => router.push('/review')} accessibilityRole="button">
            <Text style={[type.label, { color: colors.statusWarnText }]}>
              확인할 내용{review.badge > 0 ? ` ${review.badge}` : ''}
            </Text>
          </Pressable>
        )}
        <View style={styles.spacer} />
        <Pressable
          onPress={() => router.push('/settings')}
          accessibilityRole="button"
          accessibilityLabel="설정"
          hitSlop={8}
        >
          <Icon name="account" color={colors.textPrimary} size={size.icon} />
        </Pressable>
      </View>
      {reauth && <ReauthNotice />}
      <OfflineBanner />
      <BudgetBanner cards={cards} />
      {/* 에이전트 한마디(features.agentBrief): 제목과 앱 설명 자리에 에이전트가 맡고 있는 것과 하고 있는 일을 말한다. */}
      {features.agentBrief && !fixture && !reauth ? (
        <AgentBrief cards={cards} />
      ) : (
        <>
          <Text style={[type.title, styles.text]}>무엇을 다시 찾을까요?</Text>
          {guide && <Text style={[type.caption, styles.purpose]}>{PURPOSE}</Text>}
        </>
      )}
      {/* 바로 적기(features.quickNote): 저장 줄 대신 적는 칸을 둔다. */}
      {guide && !reauth && (features.quickNote ? <QuickNote cards={cards} /> : <SaveWays />)}
      <View style={styles.searchTools}>
        <View style={styles.search}>
          <SearchBar />
        </View>
        {/* 단순한 화면(features.simpleUi): 좁혀 찾기는 검색 칸을 누르면 나오는 다시 찾기 화면에 있다. */}
        {!features.simpleUi && (
          <Pressable
            style={styles.narrow}
            onPress={() => router.push({ pathname: '/search', params: { narrow: '1' } })}
            accessibilityRole="button"
            accessibilityLabel="좁혀 찾기"
          >
            <Icon name="sliders" color={colors.textPrimary} size={size.iconSmall} />
          </Pressable>
        )}
      </View>
      {/* 바로 보기의 칩이 같은 자리 일을 하므로(눌러서 좁히기) 자주 나온 말은 겹치지 않게 뺀다. */}
      {!browse && <QuickTerms title="내 보관함에서 자주 나온 말" />}
      {/* 기능 나누기(features.separate): 묶음은 묶음 탭에서만 본다. */}
      {!features.separate && !one && frequent.length > 0 && (
        <>
          <SectionHeader title="자주 여는 묶음" link="묶음 전체" onLink={() => router.navigate('/collections')} />
          <View style={styles.frequent}>
            {frequent.map((b) => (
              <Pressable
                key={b.id}
                style={styles.bundle}
                onPress={() => router.push({ pathname: '/bundle/[id]', params: { id: b.id } })}
                accessibilityRole="button"
              >
                <Text style={[type.bodyStrong, styles.text]} numberOfLines={1}>
                  {b.name}
                </Text>
                <Text style={[type.caption, styles.muted]}>자료 {b.materialCount}</Text>
              </Pressable>
            ))}
          </View>
        </>
      )}
      {/* 기능 나누기: 홈의 AI 제안은 정리 확인(확인할 내용)만. 묶음 제안은 묶음 탭에서 본다. */}
      {aiCard && !reauth && !(deck && features.separate) && (
        <AiSuggestions review={deck ? null : review} suggestions={features.separate ? null : suggestions} />
      )}
      {deck && <PickDeck cards={cards} review={review} />}
      {/* 기능 나누기: 방금 정리한 자료 알림은 저장하는 곳(홈)에서 본다. */}
      {(features.separate || one) && !reauth && !fixture && !deck && <AgentReport cards={cards} />}
      {!reauth && !fixture && !deck && <AutoFileReport />}
      {/* 다시 꺼내기(features.resurface): 맡긴 지 오래됐는데 아직 표시하지 않은 것을 에이전트가 먼저 꺼내 보인다. */}
      {features.resurface && !reauth && !fixture && !one && !deck && <Resurface cards={cards} />}
      {!aiCard && fresh && fresh.count > 0 && (
        <Pressable style={styles.suggestion} onPress={() => router.push('/suggestions')} accessibilityRole="button">
          <Text style={[type.label, styles.suggestionText]} numberOfLines={1}>
            묶음 제안 {fresh.count} · {fresh.line}
          </Text>
          <Text style={[type.label, { color: colors.actionPrimary }]}>보기</Text>
        </Pressable>
      )}
      {one ? (
        <HomeShelves cards={cards} />
      ) : browse ? (
        <HomeBrowse cards={cards} />
      ) : cards.length ? (
        <>
          <SectionHeader title="방금 저장" link="보관함에서 보기" onLink={() => router.navigate('/library')} />
          <View style={styles.cards}>
            {cards
              .slice(0, JUST_SAVED)
              .map((card) =>
                reauth ? <ReauthCard key={card.id} card={card} /> : <MaterialCard key={card.id} card={card} />,
              )}
          </View>
        </>
      ) : (
        // 재인증 필요면 서버 자료가 숨겨져 있을 뿐이라 ‘저장한 자료가 없어요’라고 하지 않는다.
        !reauth &&
        (guide ? (
          <FirstGuide />
        ) : (
          <Text style={[type.body, styles.muted, styles.empty]}>
            {'아직 저장한 자료가 없어요.\n‘+ 저장’으로 첫 자료를 남겨 보세요.'}
          </Text>
        ))
      )}
    </ScrollView>
  );
}

/** 재로그인 필요(A6 116:996)의 방금 저장 카드: 제목과 상태 한 줄만. 누르면 자료 카드처럼 자료 화면으로 간다. */
function ReauthCard({ card }: { card: Card }) {
  return (
    <Pressable
      style={styles.reauthCard}
      onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
      accessibilityRole="button"
    >
      <Text style={[type.bodyStrong, styles.text]}>{cardTitle(card.preview, card.kind)}</Text>
      {/* 시안의 출처(‘앱에서 촬영’)는 자료에 없어 상태 배지 문구만 쓴다. */}
      {card.badge ? <Text style={[type.caption, styles.muted]}>{card.badge}</Text> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  // 아래 156: 시안의 ‘＋ 저장’ 버튼과 탭 바에 가리지 않는 여백(50:438 pb).
  content: { paddingHorizontal: space.s16, paddingBottom: 156, gap: space.s18 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  spacer: { flex: 1 },
  reviewPill: {
    backgroundColor: colors.statusWarnBg,
    borderRadius: radius.pill,
    paddingHorizontal: space.s12,
    paddingVertical: space.s8,
  },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  // 제목 바로 아래에 붙인다(홈 요소 사이 간격 18을 줄인다).
  purpose: { color: colors.textSecondary, marginTop: -space.s10 },
  searchTools: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s8 },
  search: { flex: 1 },
  narrow: {
    width: size.searchTool,
    height: size.search,
    paddingHorizontal: space.s14,
    justifyContent: 'center',
    backgroundColor: colors.bgPage,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    borderRadius: radius.control,
  },
  frequent: { flexDirection: 'row', gap: space.s8 },
  bundle: {
    flex: 1,
    gap: space.s2,
    padding: space.s14,
    backgroundColor: colors.bgCard,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    borderRadius: radius.card,
  },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  suggestionText: { flex: 1, color: colors.statusInfoText },
  cards: { gap: space.s10 },
  reauthCard: { gap: space.s8, padding: space.s14, backgroundColor: colors.bgPage, borderRadius: radius.card },
  empty: { textAlign: 'center', marginTop: 120 },
});
