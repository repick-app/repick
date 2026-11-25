/**
 * 보관함 대화(features.talkLibrary)에 쓰는 계산. 화면·저장소를 모른다.
 * 보관함은 목록이 아니라 에이전트와 주고받으며 꺼내는 대화다: 에이전트가 무엇을 꺼낼지 묻고,
 * 고르거나 말로 물을 때마다 꺼내 놓은 자료가 좁혀진다. 한 번 주고받은 것이 Step 하나다.
 */

/** 좁히는 기준 */
export type Axis = 'kind' | 'region' | 'when' | 'bundle';

export const AXES: { key: Axis; label: string }[] = [
  { key: 'kind', label: '종류' },
  { key: 'region', label: '지역' },
  { key: 'when', label: '맡긴 때' },
  { key: 'bundle', label: '묶음' },
];

/** 한 기준으로 나눈 무더기 하나. last: ‘없음’ 무더기(고를 것의 맨 뒤에 놓는다) */
export type Pile = { name: string; ids: string[]; last?: boolean };

/** 고를 것 하나: 이 무더기로 좁히면 남는 자료 */
export type Option = { axis: Axis; name: string; ids: string[] };

/**
 * 주고받은 한 번. said: 내가 고르거나 적은 말, ids: 그 뒤에 꺼내 놓은 자료.
 * how — pick: 고를 것을 눌렀다. ask: 말로 물어 찾았다. ask-all: 꺼내 놓은 것 안에는 없어 전체에서 찾았다. ask-none: 찾지 못했다(꺼내 놓은 것은 그대로).
 */
export type Step = { said: string; ids: string[]; how: 'pick' | 'ask' | 'ask-all' | 'ask-none'; understood: string[] };

/** 자료를 이름(여러 개일 수 있다)으로 나눈다. 무더기는 처음 나온 순서, 자료는 받은 순서를 지킨다. */
export function pilesBy<C extends { id: string }>(cards: C[], namesOf: (card: C) => string[], lastName?: string): Pile[] {
  const map = new Map<string, string[]>();
  for (const card of cards) {
    for (const name of new Set(namesOf(card))) {
      const ids = map.get(name) ?? [];
      map.set(name, ids);
      ids.push(card.id);
    }
  }
  return [...map.entries()].map(([name, ids]) => ({ name, ids, last: name === lastName }));
}

/**
 * 지금 꺼내 놓은 자료(current)를 더 좁힐 수 있는 것만 고를 것으로 준다: 하나도 안 남거나 전부 남는 무더기는 뺀다.
 * 많이 남는 것부터 놓고 ‘없음’ 무더기는 맨 뒤다. 맡긴 때는 무더기 순서(가까운 날부터)를 지킨다.
 */
export function optionsOf(piles: Pile[], current: string[], axis: Axis): Option[] {
  const options = piles
    .map((pile) => {
      const inPile = new Set(pile.ids);
      return { axis, name: pile.name, ids: current.filter((id) => inPile.has(id)), last: !!pile.last };
    })
    .filter((o) => o.ids.length > 0 && o.ids.length < current.length);
  if (axis !== 'when') options.sort((a, b) => Number(a.last) - Number(b.last) || b.ids.length - a.ids.length);
  return options.map(({ last: _last, ...option }) => option);
}

export const pickStep = (option: Option): Step => ({ said: option.name, ids: option.ids, how: 'pick', understood: [] });

/**
 * 말로 물은 한 번. 이미 좁혀 놓았으면(narrowed) 그 안에서 먼저 찾고, 없으면 보관함 전체에서 찾은 것을 꺼낸다.
 * 어디에도 없으면 꺼내 놓은 것을 그대로 둔다. hits: 보관함 전체에서 찾은 자료(최근 저장순)
 */
export function askStep(said: string, current: string[], hits: string[], understood: string[], narrowed: boolean): Step {
  const found = new Set(hits);
  const within = current.filter((id) => found.has(id));
  if (narrowed && within.length) return { said, ids: within, how: 'ask', understood };
  if (hits.length) return { said, ids: hits, how: narrowed ? 'ask-all' : 'ask', understood };
  return { said, ids: current, how: 'ask-none', understood };
}

/** 에이전트의 답 한 줄 */
export function answerText(step: Step): string {
  const n = step.ids.length;
  if (step.how === 'pick') return `‘${step.said}’ ${n}개를 꺼냈어요`;
  if (step.how === 'ask') return `자료 ${n}개를 집었어요`;
  if (step.how === 'ask-all') return `꺼내 놓은 것 안에는 없어서 보관함 전체에서 ${n}개를 집었어요`;
  return '정리한 값에서는 찾지 못했어요';
}

/** 에이전트의 첫 말: 무엇을 맡고 있는지와 어떻게 꺼내는지 */
export function rootText(total: number, processing: number): { title: string; line: string } {
  if (!total) return { title: '아직 맡긴 것이 없어요', line: '대화 탭에서 맡기면 여기서 꺼내 드려요.' };
  return {
    title: `자료 ${total}개를 맡고 있어요`,
    line: `${processing > 0 ? `${processing}개는 아직 정리하고 있어요. ` : ''}어떤 것을 꺼낼까요? 고르거나 아래에 말로 물어보세요.`,
  };
}
