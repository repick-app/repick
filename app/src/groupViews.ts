/**
 * 보관함 묶어 보기의 보기 목록. 보기를 더하려면 VIEWS에 한 줄을 더하고, 빼려면 그 줄의 on을 끈다(보관함 화면은 고치지 않는다).
 * group도 legacy도 없는 보기(최근·목적)는 보관함 화면이 직접 묶는다.
 */
import { type FacetIndex, type Group, groupByKind, groupByRegion, groupBySource, NO_SOURCE } from './core/groups';
import { features } from './features';
import { groupBy } from './grouping';
import type { Card } from './materials';

export type LibraryView = 'recent' | 'purpose' | 'region' | 'kind' | 'source';

type ViewDef = {
  key: LibraryView;
  label: string;
  on: boolean;
  /** 서버의 자료별 정리 값으로 묶는다. */
  group?: (cards: Card[], facets: FacetIndex) => Group<Card>[];
  /** 정리 값을 못 받았을 때(서버 기능이 꺼졌거나 연결 없음) 묶는 방식 */
  legacy?: (cards: Card[]) => Group<Card>[];
};

const VIEWS: ViewDef[] = [
  { key: 'recent', label: '최근', on: true },
  // 겹치는 기능 줄이기(features.lean): 목적별로 모으는 일은 묶음(사용자가 만드는 목적별 묶음·묶음 제안)과 겹쳐 뺀다.
  { key: 'purpose', label: '목적', on: !features.lean },
  {
    key: 'region',
    label: '지역',
    on: true,
    group: features.groupFacets ? groupByRegion : undefined,
    legacy: (cards) => groupBy('region', cards),
  },
  {
    key: 'kind',
    label: '종류',
    on: true,
    group: features.groupFacets ? groupByKind : undefined,
    legacy: (cards) => groupBy('kind', cards),
  },
  {
    key: 'source',
    label: '출처',
    on: features.sourceView,
    group: groupBySource,
    legacy: (cards) => (cards.length ? [{ name: NO_SOURCE, cards }] : []),
  },
];

/** 켜져 있는 보기(보이는 순서대로) */
export const LIBRARY_VIEWS = VIEWS.filter((v) => v.on);

/** 묶어 보기 가운데 서버의 정리 값을 쓰는 것이 하나라도 켜져 있다. */
export const usesFacets = LIBRARY_VIEWS.some((v) => v.group);

/** 이 보기의 그룹. 정리 값이 있으면 그것으로, 없으면 예전 방식으로 묶는다. */
export function viewGroups(view: LibraryView, cards: Card[], facets: FacetIndex | null): Group<Card>[] {
  const def = LIBRARY_VIEWS.find((v) => v.key === view);
  // 큰 종류 목록이 없으면(서버 기능 ‘큰 종류’가 꺼짐) 종류 보기는 예전 낱말 규칙을 쓴다.
  if (def?.group && facets && !(view === 'kind' && !facets.kindGroups.length)) return def.group(cards, facets);
  return def?.legacy?.(cards) ?? [];
}
