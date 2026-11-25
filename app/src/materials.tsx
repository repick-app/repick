import { useNetworkState } from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useAutoRefresh } from './autoRefresh';
import { isOnline, store } from './core/expo';
import type { ImageRef, Kind, LocalMaterial, Processing, ReviewList, ServerMaterial } from './core/store';
import { relativeDay } from './core/days';
import { Band, Chip, MaterialCardView, StatusBadge, type Tone } from './design';
import { Icon } from './icons';
import { useFixture } from './fixture';
import { colors, radius, size, space, type } from './ui';

/** 배지가 없으면(정리됨) 표시하지 않는다. */
export type Card = {
  id: string;
  kind: Kind;
  savedAt: string;
  preview: string;
  /** 맡긴 그대로의 글(메모 앞부분·링크 주소). 대화 홈의 내 말풍선에 쓴다 */
  given?: string;
  badge?: string;
  image?: ImageRef;
  // [로컬 시연 전용 — 커밋 금지] 보관함 줄의 대상 이름·종류
  targets?: string;
  targetType?: string;
  targetKind?: string;
  region?: string;
  topic?: string;
  targetId?: string;
};

/** 서버 처리 상태의 카드 배지(명세의 배지 일곱 가지 중 서버 쪽) */
export const PROCESSING_BADGE: Record<Processing, string | undefined> = {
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
  given: m.preview ?? undefined,
  badge: PROCESSING_BADGE[m.processing],
  image: m.thumbnail,
  targets: (m as { targets?: string }).targets,
  targetType: (m as { targetType?: string }).targetType,
  targetKind: (m as { targetKind?: string }).targetKind,
  region: (m as { region?: string }).region,
  topic: (m as { topic?: string }).topic,
  targetId: (m as { targetId?: string }).targetId,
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
          .map((m) => ({ id: m.id, kind: m.kind, savedAt: m.savedAt, preview: m.preview, given: m.preview, badge: badgeFor(m), image: m.image })),
        ...server.map(serverCard),
      ].sort((a, b) => Date.parse(b.savedAt) - Date.parse(a.savedAt)),
    );
  }, []);
  // 정리 중인 자료가 있으면 끝날 때까지 주기적으로 다시 읽는다(화면을 나갔다 오지 않아도 결과가 보인다).
  useAutoRefresh(!fixture && cards.some((c) => c.badge === PROCESSING_BADGE.processing), refresh);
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
  // B1 120:1031 ‘띠 · 중립’
  return (
    <Band
      tone="neutral"
      title="인터넷에 연결되어 있지 않아요"
      body="최근 본 자료만 볼 수 있어요. 새로 저장한 자료는 이 기기에 두었다가 연결되면 보내요."
    />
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
  // B7 121:1100 ‘띠 · 중립’
  return (
    <Band
      tone="neutral"
      title="정리를 잠시 기다리고 있어요"
      body="원본은 보관함에 저장됐어요. 정리할 수 있게 되면 순서대로 이어서 정리해요. 따로 할 일은 없어요."
    />
  );
}

/**
 * 검색 자리. 누르면 다시 찾기 화면으로 간다. 오프라인에서는 흐리게 두고 칸 안에 이유를 보여 준다(B1 120:1032).
 * library는 보관함(D1 130:1221): 테두리 없는 칸에 돋보기 search-alt(text/secondary).
 */
export function SearchBar({ variant = 'home' }: { variant?: 'home' | 'library' }) {
  const online = useOnline();
  const library = variant === 'library';
  return (
    <Pressable
      style={online ? (library ? styles.searchLibrary : styles.search) : styles.searchOffline}
      disabled={!online}
      onPress={() => router.push('/search')}
      accessibilityRole="button"
      accessibilityLabel="기억나는 단어로 찾기"
      accessibilityState={{ disabled: !online }}
    >
      <Icon
        name={online && !library ? 'search' : 'search-alt'}
        color={online && library ? colors.textSecondary : colors.textMuted}
        size={size.iconSmall}
      />
      <Text style={[type.body, styles.searchText]}>{online ? '기억나는 단어로 찾기' : '검색은 연결되면 쓸 수 있어요'}</Text>
    </Pressable>
  );
}

/** 빠른 검색어 칩. 누르면 그 말 하나로 찾는다(여러 칩을 조건으로 묶지 않는다). */
/** title이 있으면 칩 위에 작은 제목을 단다(홈 50:456 ‘내 보관함에서 자주 나온 말’). */
/** library는 보관함·다시 찾기(D1 130:1232·130:1233): 제목 Caption, 제목과 칩 사이 14, 테두리 없는 칩 사이 6. */
export function QuickTerms({
  onPick,
  title,
  variant = 'home',
}: {
  onPick?: (term: string) => void;
  title?: string;
  variant?: 'home' | 'library';
}) {
  const library = variant === 'library';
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
    <View style={library ? styles.quickTermsLibrary : styles.quickTerms}>
      {title && <Text style={[library ? type.caption : type.label, styles.quickTitle]}>{title}</Text>}
      <View style={library ? styles.chipsLibrary : styles.chips}>
        {terms.map((term) => (
          <Chip
            key={term}
            label={term}
            variant={library ? 'quick' : 'page'}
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
const KIND_LABEL: Record<Kind, string> = { text: '텍스트', link: '링크', image: '사진' };

/** 카드 배지 색(Figma B10 121:1178). 원본 손실은 B10에 없어 처리 문제와 같은 ‘문제’로 둔다. */
export function badgeTone(badge: string): Tone {
  if (badge === '정리 문제' || badge === '원본 손실') return 'danger';
  if (badge === 'Wi-Fi 연결을 기다려요' || badge === '서버 공간을 기다려요') return 'warn';
  if (badge === '보내는 중' || badge === PROCESSING_BADGE.processing) return 'info';
  return 'neutral';
}
/** 카드 제목: 미리보기 첫 줄, 없으면 종류 이름 */
export const cardTitle = (preview: string, kind: Kind) => preview.split('\n')[0] || FALLBACK_TITLE[kind];

/** 카드 아래 근거 한 줄: 앞머리(‘조건 일치’ 등)와 내용 */
export type Evidence = { label: string; text: string };

/**
 * evidence: 다시 찾기에서 어디서 일치했는지(카드 아래 띠). 글 하나면 앞머리 없이 그 글만 쓴다.
 * selected가 있으면 선택 모드다: 체크 표시를 붙이고 누르면 onPress(선택 바꾸기)를 부른다.
 */
export function MaterialCard({
  card,
  evidence,
  selected,
  onPress,
}: {
  card: Card;
  evidence?: string | Evidence[];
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
      <View style={evidence ? styles.evidenceCard : undefined}>
        <MaterialCardView
          title={title}
          meta={relativeDay(card.savedAt)}
          kindLabel={KIND_LABEL[card.kind]}
          image={card.image}
          badge={card.badge ? { tone: badgeTone(card.badge), label: card.badge } : undefined}
        />
      </View>
      {evidence ? <EvidenceStrip lines={typeof evidence === 'string' ? [{ label: '', text: evidence }] : evidence} /> : null}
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

/** 일치 근거 띠(43:337): 카드 아래에 6만큼 겹쳐 붙는 정보 띠. 앞머리 Label(info) + 내용 Caption(secondary). */
function EvidenceStrip({ lines }: { lines: Evidence[] }) {
  return (
    <View style={styles.evidence}>
      {lines.map((line) => (
        <View key={line.label + line.text} style={styles.evidenceLine}>
          {line.label ? <Text style={[type.label, styles.evidenceLabel]}>{line.label}</Text> : null}
          <Text style={[type.caption, styles.evidenceText]}>{line.text}</Text>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bannerSpacing: { marginTop: 12 },
  search: {
    height: size.search,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
  },
  // B1 120:1032: 오프라인 검색 칸은 테두리 없이 흐리게
  searchOffline: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
    opacity: 0.6,
  },
  searchText: { flex: 1, color: colors.textMuted },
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
  // 시안은 카드 아래 여백 -6으로 띠가 카드 아래 모서리를 덮는다.
  evidenceCard: { marginBottom: -space.s6 },
  evidence: {
    backgroundColor: colors.statusInfoBg,
    borderBottomLeftRadius: radius.input,
    borderBottomRightRadius: radius.input,
    paddingHorizontal: space.s12,
    paddingVertical: space.s8,
    gap: space.s4,
  },
  evidenceLine: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s8 },
  evidenceLabel: { color: colors.statusInfoText },
  evidenceText: { flex: 1, color: colors.textSecondary },
  quickTerms: { gap: space.s8 },
  quickTermsLibrary: { gap: space.s14 },
  chipsLibrary: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
  searchLibrary: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
  },
  quickTitle: { color: colors.textMuted },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 },
});

// ───────── [로컬 시연 전용 — 커밋 금지] 보관함 압축 목록 ─────────

export const TARGET_TYPE: Record<string, string> = { place: '장소', product: '상품', content: '콘텐츠', info: '일반 정보', other: '기타' };

/** 날짜 묶음 이름: 오늘 / 어제 / 이번 주 / 이번 달 / 그 전은 ‘YYYY년 M월’ */
export function dayGroup(iso: string, now = new Date()) {
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const d = new Date(iso);
  const days = day(now) - day(d);
  if (days <= 0) return '오늘';
  if (days === 1) return '어제';
  if (days < 7) return '이번 주';
  if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth()) return '이번 달';
  return `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
}

/** 한 줄 자료: 썸네일 · 대상 이름(없으면 제목) · 종류 줄 · 상태 배지 */
export function CompactRow({ card }: { card: Card }) {
  const title = cardTitle(card.preview, card.kind);
  const primary = card.targets || title;
  const typeLabel = card.targetType ? TARGET_TYPE[card.targetType] ?? card.targetType : KIND_LABEL[card.kind];
  const secondary = [typeLabel, card.targetKind, card.targets ? title : undefined].filter(Boolean).join(' · ');
  return (
    <Pressable
      style={compact.row}
      onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
      accessibilityRole="button"
      accessibilityLabel={`${primary}, ${secondary}`}
    >
      <View style={compact.thumb}>
        {card.image ? (
          <Image source={card.image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        ) : (
          <Text style={[type.caption, { color: colors.textMuted }]}>{KIND_LABEL[card.kind]}</Text>
        )}
      </View>
      <View style={compact.body}>
        <Text style={[type.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
          {primary}
        </Text>
        <Text style={[type.caption, { color: colors.textMuted }]} numberOfLines={1}>
          {secondary}
        </Text>
      </View>
      {card.badge ? <StatusBadge tone={badgeTone(card.badge)} label={card.badge.replace('저장됨 · ', '')} /> : null}
    </Pressable>
  );
}

const compact = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  thumb: {
    width: 52,
    height: 52,
    borderRadius: radius.control,
    overflow: 'hidden',
    backgroundColor: colors.bgWallpaper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  body: { flex: 1, gap: space.s2 },
});
