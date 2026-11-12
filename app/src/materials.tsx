import Ionicons from '@expo/vector-icons/Ionicons';
import { useNetworkState } from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { isOnline, store } from './core/expo';
import type { ImageRef, Kind, LocalMaterial, Processing, ReviewList, ServerMaterial } from './core/store';
import { relativeDay } from './core/days';
import { Chip, MaterialCardView, type Tone } from './design';
import { Icon } from './icons';
import { useFixture } from './fixture';
import { colors, radius, size, space, type } from './ui';

/** 배지가 없으면(정리됨) 표시하지 않는다. */
export type Card = { id: string; kind: Kind; savedAt: string; preview: string; badge?: string; image?: ImageRef };

/** 서버 처리 상태의 카드 배지(명세의 배지 일곱 가지 중 서버 쪽) */
const PROCESSING_BADGE: Record<Processing, string | undefined> = {
  processing: '저장됨 · 정리 중',
  waiting_budget: '정리 대기',
  problem: '정리 문제',
  done: undefined,
};

/** 서버 자료의 카드. 정리된 자료는 설명형 제목을 보여 준다. */
export const serverCard = (m: ServerMaterial): Card => ({
  id: m.id,
  kind: m.kind,
  savedAt: m.savedAt,
  preview: m.title ?? m.preview ?? '',
  badge: PROCESSING_BADGE[m.processing],
  image: m.thumbnail,
});

/** 기기에만 있는 자료의 배지. 전송 상태와 대기 사유로 정한다. */
export function badgeFor(m: LocalMaterial) {
  if (m.originalLost) return '원본 손실';
  if (m.transferState === 'sending') return '보내는 중';
  switch (m.waitReason) {
    case 'waiting_network':
      return '기기에 보관 · 연결되면 보내요';
    case 'waiting_wifi':
      return 'Wi-Fi 연결을 기다려요';
    case 'waiting_server_space':
      return '서버 공간을 기다려요';
    case 'waiting_login':
      return '기기에 보관 · 로그인하면 보내요';
    default:
      // 명세의 배지는 일곱 가지뿐이라, 재시도 대기와 사유 없는 대기는 ‘기기에 보관’으로 보인다.
      return '기기에 보관';
  }
}

export function useOnline() {
  const network = useNetworkState();
  return useFixture()?.online ?? isOnline(network);
}

/** 아직 기기에만 있는 자료와 서버 보관함 자료를 합쳐 최근 저장순으로 돌려준다. */
export function useMaterials() {
  const fixture = useFixture();
  const [cards, setCards] = useState<Card[]>([]);
  const refresh = useCallback(async () => {
    // 서버 목록을 못 받으면 코어가 마지막 목록(그 뒤 보낸 자료 포함)을 준다.
    const [pending, server] = await Promise.all([store.pending(), store.serverList()]);
    const onServer = new Set(server.map((m) => m.id));
    setCards(
      [
        ...pending
          .filter((m) => !onServer.has(m.id))
          .map((m) => ({ id: m.id, kind: m.kind, savedAt: m.savedAt, preview: m.preview, badge: badgeFor(m), image: m.image })),
        ...server.map(serverCard),
      ].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)),
    );
  }, []);
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      void refresh();
      return store.subscribe(() => void refresh());
    }, [refresh, fixture]),
  );
  return fixture ? (fixture.materials ?? []) : cards;
}

/** 홈 ‘확인할 내용’. 화면에 올 때와 자료가 바뀔 때마다 다시 읽어 홈 배지와 목록이 같은 값을 보인다. */
export function useReview() {
  const fixture = useFixture();
  const [review, setReview] = useState<ReviewList | 'unavailable' | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let current = true;
      // 늦게 온 이전 응답이 새 응답을 덮지 않게 마지막 요청만 반영한다.
      let latest = 0;
      const load = () => {
        const request = ++latest;
        void store.review().then((r) => current && request === latest && setReview(r));
      };
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [fixture]),
  );
  return fixture ? (fixture.review ?? null) : review;
}

/** 홈·보관함 상단 오프라인 띠 */
export function OfflineBanner() {
  if (useOnline()) return null;
  return (
    <View style={styles.banner} accessibilityLiveRegion="polite">
      <Ionicons name="cloud-offline-outline" size={16} color={colors.textPrimary} />
      <Text style={styles.bannerText}>오프라인이에요. 저장한 자료는 연결되면 보내요.</Text>
    </View>
  );
}

/** AI 사용 한도로 정리를 기다리는 자료가 있을 때의 띠. 실패가 아니라 자동으로 이어 간다. */
export function BudgetBanner({ cards }: { cards: Card[] }) {
  if (!cards.some((card) => card.badge === PROCESSING_BADGE.waiting_budget)) return null;
  // 보관함 목록 머리처럼 gap이 없는 곳에서도 띄도록 오프라인 띠와 같은 위 여백을 둔다.
  return (
    <View style={styles.bannerSpacing}>
      <WaitingBudgetBand />
    </View>
  );
}

/** AI 사용 한도로 정리를 기다릴 때의 띠(Figma B7). 실패가 아니므로 할 일은 없다고 알린다. */
export function WaitingBudgetBand() {
  return (
    <View style={styles.waiting} accessibilityLiveRegion="polite">
      <Text style={styles.waitingTitle}>정리를 잠시 기다리고 있어요</Text>
      <Text style={styles.waitingBody}>
        원본은 보관함에 저장됐어요. 정리할 수 있게 되면 순서대로 이어서 정리해요. 따로 할 일은 없어요.
      </Text>
    </View>
  );
}

/** 검색 자리. 누르면 다시 찾기 화면으로 간다. 오프라인에서는 흐리게 두고 이유를 보여 준다. */
export function SearchBar() {
  const online = useOnline();
  return (
    <View style={!online && styles.dimmed}>
      <Pressable
        style={styles.search}
        disabled={!online}
        onPress={() => router.push('/search')}
        accessibilityRole="button"
        accessibilityLabel="기억나는 단어로 찾기"
        accessibilityState={{ disabled: !online }}
      >
        <Icon name="search" color={colors.textMuted} size={size.iconSmall} />
        <Text style={[type.body, styles.searchText]}>기억나는 단어로 찾기</Text>
      </Pressable>
      {!online && <Text style={styles.searchHint}>연결되면 쓸 수 있어요</Text>}
    </View>
  );
}

/** 빠른 검색어 칩. 누르면 그 말 하나로 찾는다(여러 칩을 조건으로 묶지 않는다). */
/** title이 있으면 칩 위에 작은 제목을 단다(홈 50:456 ‘내 보관함에서 자주 나온 말’). */
export function QuickTerms({ onPick, title }: { onPick?: (term: string) => void; title?: string }) {
  const online = useOnline();
  const fixture = useFixture();
  const [loaded, setTerms] = useState<string[]>([]);
  const terms = fixture ? (fixture.quickTerms ?? []) : loaded;
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let alive = true;
      void store.quickTerms().then((t) => alive && setTerms(t));
      return () => {
        alive = false;
      };
    }, [fixture]),
  );
  if (!online || !terms.length) return null;
  return (
    <View style={styles.quickTerms}>
      {title && <Text style={[type.label, styles.quickTitle]}>{title}</Text>}
      <View style={styles.chips}>
        {terms.map((term) => (
          <Chip
            key={term}
            label={term}
            onPress={() => (onPick ? onPick(term) : router.push({ pathname: '/search', params: { q: term } }))}
            accessibilityLabel={`${term}로 찾기`}
          />
        ))}
      </View>
    </View>
  );
}

const FALLBACK_TITLE: Record<Kind, string> = { text: '텍스트 메모', link: '링크', image: '사진' };
/** 썸네일이 없을 때 썸네일 자리의 종류 이름(시안 31:63 ‘캡처’·‘사진’ 자리) */
const KIND_LABEL: Record<Kind, string> = { text: '메모', link: '링크', image: '사진' };

/** 카드 배지 색(Figma B10 121:1178). 원본 손실은 B10에 없어 처리 문제와 같은 ‘문제’로 둔다. */
export function badgeTone(badge: string): Tone {
  if (badge === '정리 문제' || badge === '원본 손실') return 'danger';
  if (badge === 'Wi-Fi 연결을 기다려요' || badge === '서버 공간을 기다려요') return 'warn';
  if (badge === '보내는 중' || badge === PROCESSING_BADGE.processing) return 'info';
  return 'neutral';
}
/** 카드 제목: 미리보기 첫 줄, 없으면 종류 이름 */
export const cardTitle = (preview: string, kind: Kind) => preview.split('\n')[0] || FALLBACK_TITLE[kind];

/**
 * evidence: 다시 찾기에서 어디서 일치했는지(카드 아래 띠).
 * selected가 있으면 선택 모드다: 체크 표시를 붙이고 누르면 onPress(선택 바꾸기)를 부른다.
 */
export function MaterialCard({
  card,
  evidence,
  selected,
  onPress,
}: {
  card: Card;
  evidence?: string;
  selected?: boolean;
  onPress?: () => void;
}) {
  const title = cardTitle(card.preview, card.kind);
  const selecting = selected !== undefined;
  const body = (
    <Pressable
      style={selecting && styles.selectable}
      onPress={onPress ?? (() => router.push({ pathname: '/material/[id]', params: { id: card.id } }))}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityState={selecting ? { checked: selected } : undefined}
    >
      <MaterialCardView
        title={title}
        meta={relativeDay(card.savedAt)}
        kindLabel={KIND_LABEL[card.kind]}
        image={card.image}
        badge={card.badge ? { tone: badgeTone(card.badge), label: card.badge } : undefined}
        footer={
          evidence ? (
            <Text style={styles.evidence} numberOfLines={2}>
              {evidence}
            </Text>
          ) : undefined
        }
      />
    </Pressable>
  );
  if (!selecting) return body;
  return (
    <View style={styles.selectRow}>
      {/* 체크 표시를 눌러도 선택이 바뀐다. 읽기 도구에는 카드(체크박스 역할) 하나로 알린다. */}
      <Pressable
        style={[styles.check, selected && styles.checked]}
        onPress={onPress}
        hitSlop={10}
        accessible={false}
        importantForAccessibility="no"
      >
        {selected && <Text style={[type.caption, styles.checkMark]}>✓</Text>}
      </Pressable>
      {body}
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.statusWarnBg,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 12,
  },
  bannerText: { fontSize: 13, color: colors.textPrimary, flex: 1 },
  bannerSpacing: { marginTop: 12 },
  waiting: { backgroundColor: colors.borderSubtle, borderRadius: 12, padding: 14, gap: 4 },
  waitingTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  waitingBody: { fontSize: 13, color: colors.textPrimary, lineHeight: 19 },
  dimmed: { opacity: 0.45 },
  search: {
    height: size.search,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    paddingHorizontal: space.s14 - size.border,
  },
  searchText: { flex: 1, color: colors.textMuted },
  searchHint: { fontSize: 13, color: colors.textMuted, marginTop: 6 },
  selectable: { flex: 1 },
  selectRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  // 체크 상자(Figma M5 53:636·53:658): 고르면 action/primary 바탕에 글자 ‘✓’(left 6, top 2)
  check: {
    width: size.check,
    height: size.check,
    borderRadius: radius.badge,
    borderWidth: size.checkBorder,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPage,
  },
  checked: { backgroundColor: colors.actionPrimary, borderWidth: 0 },
  checkMark: { position: 'absolute', left: space.s6, top: space.s2, color: colors.textOnAction },
  evidence: {
    fontSize: 13,
    color: colors.textPrimary,
    backgroundColor: colors.statusWarnBg,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    overflow: 'hidden',
  },
  quickTerms: { gap: space.s8 },
  quickTitle: { color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 },
});
