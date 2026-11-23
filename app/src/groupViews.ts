/**
 * 보관함 묶어 보기의 보기 목록. 보기를 더하려면 VIEWS에 한 줄을 더하고, 빼려면 그 줄의 on을 끈다(보관함 화면은 고치지 않는다).
 * group이 없는 보기(최근·목적)는 보관함 화면이 예전 방식으로 묶는다.
 */
import { type FacetIndex, type Group, groupByKind, groupByRegion } from './core/groups';
import { features } from './features';
import type { Card } from './materials';

export type LibraryView = 'recent' | 'purpose' | 'region' | 'kind';

type ViewDef = {
  key: LibraryView;
  label: string;
  on: boolean;
  /** 서버의 자료별 정리 값으로 묶는다. 정리 값을 못 받았으면 보관함 화면이 예전 방식으로 묶는다. */
  group?: (cards: Card[], facets: FacetIndex) => Group<Card>[];
};

const VIEWS: ViewDef[] = [
  { key: 'recent', label: '최근', on: true },
  { key: 'purpose', label: '목적', on: true },
  { key: 'region', label: '지역', on: true, group: features.groupFacets ? groupByRegion : undefined },
  { key: 'kind', label: '종류', on: true, group: features.groupFacets ? groupByKind : undefined },
];

/** 켜져 있는 보기(보이는 순서대로) */
export const LIBRARY_VIEWS = VIEWS.filter((v) => v.on);

/** 정리 값으로 묶은 그룹. 이 보기가 정리 값을 쓰지 않거나 정리 값이 없으면 null(예전 방식으로 묶는다). */
export function facetGroups(view: LibraryView, cards: Card[], facets: FacetIndex | null): Group<Card>[] | null {
  const group = LIBRARY_VIEWS.find((v) => v.key === view)?.group;
  // 큰 종류 목록이 없으면(서버 기능 ‘큰 종류’가 꺼짐) 종류 보기는 예전 낱말 규칙을 쓴다.
  if (!group || !facets || (view === 'kind' && !facets.kindGroups.length)) return null;
  return group(cards, facets);
}

/** 묶어 보기 가운데 서버의 정리 값을 쓰는 것이 하나라도 켜져 있다. */
export const usesFacets = LIBRARY_VIEWS.some((v) => v.group);
