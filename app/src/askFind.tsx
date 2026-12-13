import { type AskItem, findAsk, parseAsk } from './core/ask';
import { type FacetIndex, kindGroupsOf } from './core/groups';
import { useFacets } from './facets';
import { type Card, cardTitle, type Evidence, useMaterials } from './materials';

/** 자료 카드와 서버의 정리 값을 찾을 글(이름표 붙은 값)로 편다. 맞은 까닭은 앞의 이름표부터 고른다. */
export function askItems(cards: Card[], facets: FacetIndex | null): AskItem[] {
  return cards.map((card) => {
    const facet = facets?.byId.get(card.id);
    const kinds = facet?.kinds ?? (card.targetKind ? [card.targetKind] : []);
    const values = (label: string, list: (string | null | undefined)[]) =>
      [...new Set(list.filter((v): v is string => !!v))].map((value) => ({ label, value }));
    return {
      id: card.id,
      kind: card.kind,
      savedAt: card.savedAt,
      kindGroups: facets ? kindGroupsOf(kinds, facets.kindGroups) : [],
      fields: [
        ...values('이름', [card.targets, ...(facet?.targets.map((t) => t.name) ?? [])]),
        ...values('종류', [card.targetKind, ...kinds]),
        ...values('지역', [card.region, ...(facet?.regions.flatMap((r) => [r.parent ? `${r.parent} ${r.name}` : r.name]) ?? [])]),
        ...values('주제', [card.topic, ...(facet?.topics ?? [])]),
        ...values('묶음', facet?.bundles.map((b) => b.name) ?? []),
        ...values('출처', [facet?.source]),
        ...values('제목', [cardTitle(card.preview, card.kind)]),
      ],
    };
  });
}

export type AskRow = { id: string; card: Card; evidence: Evidence[] };

/**
 * 기능 ‘말하듯 바로 찾기’(features.askFind): 다시 찾기 화면에서 적는 동안 기기에 있는 자료 목록과 정리 값에서 바로 찾는다.
 * - 검색을 누르기 전에 결과가 보인다(서버에 묻지 않아 기다리지 않는다).
 * - ‘후쿠오카에서 저녁 먹을 데’·‘어제 적은 메모’처럼 말하듯 적어도 지역·종류·저장한 때·자료 형식으로 풀어 찾는다.
 * - 찾는 곳은 정리된 값(이름·종류·지역·주제·묶음·출처·제목)이다. 원문·메모 본문은 검색을 눌렀을 때 서버가 찾는다.
 * enabled가 꺼져 있으면 null(화면은 원래대로 동작한다).
 */
export function useAskFind(input: string, enabled: boolean): { understood: string[]; rows: AskRow[] } | null {
  const cards = useMaterials();
  const facets = useFacets(enabled);
  if (!enabled) return null;
  const ask = parseAsk(input, new Date(), facets?.kindGroups ?? []);
  const byId = new Map(cards.map((c) => [c.id, c]));
  const rows = findAsk(askItems(cards, facets), ask, input).map((hit) => ({
    id: hit.id,
    card: byId.get(hit.id)!,
    evidence: [{ label: '정리한 값', text: hit.reasons.join(' · ') }],
  }));
  return { understood: ask.understood, rows };
}
