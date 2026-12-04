/**
 * 추천과 승인(features.agentApprove)에 쓰는 계산. 화면·저장소를 모른다.
 * 에이전트가 내 것을 바꾸자고 추천하는 일은 두 가지다: 새 묶음을 만들자는 것, 있는 묶음에 메모를 넣자는 것.
 * 추천은 한 번에 하나씩 보이고, ‘승인’을 눌러야만 바뀐다.
 */

/** 서버가 주는 추천 목록에서 여기서 쓰는 것만(SuggestionList와 같은 모양) */
export type RecSource = {
  questions: { id: string; status: 'shown' | 'deferred' | 'accepted'; purpose: string; materialCount: number }[];
  additions: { bundleId: string; bundleName: string; count: number }[];
};

export type Rec =
  /** 새 묶음을 만들자는 추천. accepted: 전에 ‘맞아요’라고 답했지만 아직 묶음이 없다(승인하면 바로 만든다) */
  | { key: string; kind: 'bundle'; id: string; name: string; title: string; accepted: boolean }
  /** 있는 묶음에 메모를 넣자는 추천 */
  | { key: string; kind: 'add'; bundleId: string; name: string; title: string };

/**
 * 지금 승인하거나 거절할 수 있는 추천. 새 묶음 → 있는 묶음에 넣기 순서다.
 * - ‘나중에’로 미룬 새 묶음 추천은 넣지 않는다. 끝낸 묶음(finished)에 넣자는 추천도 넣지 않는다.
 * - first: 지금 보고 있는 묶음. 그 묶음에 넣자는 추천이 있으면 맨 앞에 놓는다.
 */
export function recommendations(list: RecSource, finished: Set<string>, first?: string): Rec[] {
  const bundles: Rec[] = list.questions
    .filter((q) => q.status !== 'deferred')
    .map((q) => ({
      key: `q:${q.id}`,
      kind: 'bundle',
      id: q.id,
      name: q.purpose,
      title: `‘${q.purpose}’ 메모 ${q.materialCount}개를 묶어 둘까요?`,
      accepted: q.status === 'accepted',
    }));
  const adds: Rec[] = list.additions
    .filter((a) => a.count > 0 && !finished.has(a.bundleId))
    .map((a) => ({
      key: `a:${a.bundleId}`,
      kind: 'add',
      bundleId: a.bundleId,
      name: a.bundleName,
      title: `‘${a.bundleName}’에 메모 ${a.count}개를 넣을까요?`,
    }));
  const here = adds.filter((rec) => rec.kind === 'add' && rec.bundleId === first);
  return [...here, ...bundles, ...adds.filter((rec) => !here.includes(rec))];
}

/** 추천 아래에 적는 메모 이름: ‘단보 · 신신 · 쿠쿠루 외 2개’ */
export function namesLine(names: string[], shown = 3): string {
  const head = names.slice(0, shown).join(' · ');
  return names.length > shown ? `${head} 외 ${names.length - shown}개` : head;
}

/** 승인한 뒤에 하는 말. name: 만든 묶음의 이름(새 묶음), count: 넣은 메모 수(있는 묶음에 넣기) */
export function approvedText(rec: Rec, result: { name?: string; count?: number }): string {
  return rec.kind === 'bundle' ? `‘${result.name ?? rec.name}’ 묶음을 만들었어요` : `‘${rec.name}’에 메모 ${result.count ?? 0}개를 넣었어요`;
}

/** 추천이 여럿일 때 몇 번째인지: ‘1/3’. 하나면 적지 않는다. */
export function position(total: number): string {
  return total > 1 ? `1/${total}` : '';
}
