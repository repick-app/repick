// [로컬 시연 전용 — 커밋 금지] 보관함 그룹 보기: 목적(AI) · 지역(계층 접기) · 종류(큰 분류).
import { useEffect, useState } from 'react';
import { store } from './core/expo';
import type { Card } from './materials';

export type GroupView = 'recent' | 'purpose' | 'region' | 'kind';
export type Group = { name: string; cards: Card[]; note?: string };

// 나라 이름으로 시작하면 ‘나라 도시’까지, 아니면 첫 낱말(서울·부산·제주…)로 접는다.
const COUNTRIES = new Set(['일본', '미국', '중국', '대만', '홍콩', '태국', '베트남', '싱가포르', '프랑스', '영국', '이탈리아', '스페인', '독일', '캐나다', '호주']);

export function regionTop(region?: string) {
  if (!region) return null;
  const words = region.trim().split(/\s+/);
  return COUNTRIES.has(words[0]) && words[1] ? `${words[0]} ${words[1]}` : words[0];
}

// 종류는 AI가 자유롭게 짓는다. 시연에서는 낱말로 큰 분류를 고른다(정식은 AI가 고정 목록에서 고르게 한다).
const KIND_RULES: [string, RegExp][] = [
  ['음식점·술집', /식당|레스토랑|술집|바$|바·|펍|카페|라멘|맛집|베이커리|요리|분식|이자카야/],
  ['매장·쇼핑', /매장|상점|백화점|마트|쇼핑|드럭|편의점|팩$|기념품/],
  ['패션', /재킷|자켓|의류|옷|신발|아우터|가방|니트|코트|모자/],
  ['뷰티', /마스크팩|화장품|스킨|향수|립|세럼/],
  ['생활용품', /조리도구|주방|가구|가전|그릇|냄비|생활/],
  ['콘텐츠·커뮤니티', /커뮤니티|영상|채널|책|글|팟캐스트|게시판/],
];

function kindTop(card: Card) {
  const kind = card.targetKind ?? '';
  for (const [name, re] of KIND_RULES) if (re.test(kind)) return name;
  return card.targetKind ? '그 밖의 종류' : '대상 없음';
}

/** 지역·종류 그룹. 자료가 많은 그룹부터, ‘없음’ 그룹은 맨 뒤. */
export function groupBy(view: 'region' | 'kind', cards: Card[]): Group[] {
  const map = new Map<string, Card[]>();
  for (const c of cards) {
    const name = view === 'region' ? (regionTop(c.region) ?? '지역 없음') : kindTop(c);
    map.set(name, [...(map.get(name) ?? []), c]);
  }
  const last = new Set(['지역 없음', '대상 없음', '그 밖의 종류']);
  return [...map.entries()]
    .map(([name, cs]) => ({
      name,
      cards: cs,
      note:
        view === 'region' && name !== '지역 없음'
          ? [...new Set(cs.map((c) => c.region?.replace(name, '').trim()).filter(Boolean))].join(' · ') || undefined
          : undefined,
    }))
    .sort((a, b) => Number(last.has(a.name)) - Number(last.has(b.name)) || b.cards.length - a.cards.length);
}

/** 목적 그룹: 서버가 AI에 묻는다(지난 그룹 이름 재사용). 어디에도 안 들어간 자료는 ‘기타’. */
export function usePurposeGroups(active: boolean, cards: Card[]) {
  const [state, setState] = useState<'idle' | 'loading' | 'ready' | 'unavailable'>('idle');
  const [raw, setRaw] = useState<{ name: string; materialIds: string[]; reason: string }[]>([]);
  const key = cards.map((c) => c.id).join(',');
  useEffect(() => {
    if (!active) return;
    let current = true;
    setState((s) => (s === 'ready' ? s : 'loading'));
    void store.materialGroups().then((result) => {
      if (!current) return;
      if (result === 'unavailable') return setState('unavailable');
      setRaw(result.groups);
      setState('ready');
    });
    return () => {
      current = false;
    };
  }, [active, key]);

  const byId = new Map(cards.map((c) => [c.id, c]));
  const used = new Set<string>();
  const groups: Group[] = raw
    .map((g) => {
      const cs = g.materialIds.map((id) => byId.get(id)).filter((c): c is Card => !!c);
      cs.forEach((c) => used.add(c.id));
      return { name: g.name, cards: cs, note: g.reason };
    })
    .filter((g) => g.cards.length > 0);
  const rest = cards.filter((c) => !used.has(c.id));
  if (state === 'ready' && rest.length) groups.push({ name: '기타', cards: rest });
  return { state, groups };
}
