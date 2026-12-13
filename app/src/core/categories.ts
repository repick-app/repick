/**
 * 보관함 카테고리(features.categoryLibrary): 묶어 보기의 그룹을 카테고리 타일로 보일 때 쓰는 계산.
 * 화면·저장소를 모른다(타일 그리기는 app/src/categoryGrid.tsx).
 */

// 큰 종류 이름의 낱말로 고르는 그림. 목록(repick.broad-kinds)이 바뀌어도 낱말이 맞으면 따라간다.
const KIND_EMOJI: [RegExp, string][] = [
  [/카페|디저트/, '☕'],
  [/술|바$|바·/, '🍷'],
  [/음식|식당/, '🍜'],
  [/숙소|호텔/, '🛏️'],
  [/관광|명소/, '🗺️'],
  [/매장|쇼핑/, '🛍️'],
  [/패션/, '👕'],
  [/뷰티/, '💄'],
  [/식품/, '🥫'],
  [/생활|주방/, '🍳'],
  [/가전|디지털/, '💻'],
  [/책|글/, '📚'],
  [/영상|음악/, '🎬'],
  [/행사|공연/, '🎟️'],
  [/콘텐츠|커뮤니티/, '💬'],
];

const COUNTRY_EMOJI: Record<string, string> = {
  일본: '🇯🇵', 미국: '🇺🇸', 중국: '🇨🇳', 대만: '🇹🇼', 홍콩: '🇭🇰', 태국: '🇹🇭', 베트남: '🇻🇳', 싱가포르: '🇸🇬',
  프랑스: '🇫🇷', 영국: '🇬🇧', 이탈리아: '🇮🇹', 스페인: '🇪🇸', 독일: '🇩🇪', 캐나다: '🇨🇦', 호주: '🇦🇺',
};

/** 카테고리 타일의 그림. view: 묶어 보는 기준(kind·region·source), name: 그룹 이름 */
export function categoryEmoji(view: string, name: string): string {
  // ‘없음’ 그룹
  if (/없음$/.test(name)) return view === 'region' ? '🧭' : view === 'source' ? '📎' : '📝';
  if (name === '그 밖의 종류') return '📦';
  if (view === 'region') return COUNTRY_EMOJI[name.split(/\s+/)[0]] ?? '📍';
  if (view === 'source') return '🔗';
  return KIND_EMOJI.find(([re]) => re.test(name))?.[1] ?? '📁';
}

/** 타일 아래 한두 줄: 그룹 설명(자세한 종류·작은 지역)이 있으면 그것, 없으면 그 안의 자료 이름 몇 개 */
export function categoryPreview(group: { note?: string; sections?: { name: string }[]; cards: { targets?: string; preview: string }[] }): string {
  if (group.sections?.length) return group.sections.map((s) => s.name).join(' · ');
  if (group.note) return group.note;
  return group.cards
    .slice(0, 3)
    .map((c) => c.targets || c.preview.split('\n')[0])
    .filter(Boolean)
    .join(' · ');
}

// 묶음 이름의 낱말로 고르는 그림(사용자가 지은 이름이라 맞는 낱말이 없으면 서류철)
const BUNDLE_EMOJI: [RegExp, string][] = [
  [/여행|휴가|출장/, '✈️'],
  [/맛집|식당|먹|술|카페/, '🍽️'],
  [/선물|기념일|생일/, '🎁'],
  [/쇼핑|살 것|위시|구매/, '🛍️'],
  [/데이트/, '💕'],
  [/이사|집|인테리어/, '🏠'],
  [/공부|수업|시험|논문|과제/, '📚'],
  [/운동|건강/, '🏃'],
  [/결혼|웨딩/, '💍'],
];

/** 묶음 타일의 그림 */
export function bundleEmoji(name: string): string {
  return BUNDLE_EMOJI.find(([re]) => re.test(name))?.[1] ?? '🗂️';
}
