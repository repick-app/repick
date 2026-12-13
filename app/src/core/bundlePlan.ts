/**
 * 묶음 쓰기(features.bundleChecklist): 묶음에 모은 자료를 하나씩 챙기는 데 쓰는 계산.
 * 화면·저장소를 모른다(그리기와 기기 저장은 app/src/bundlePlan.tsx).
 */

/** 챙길 것 하나: 자료와 그 자료의 대상 */
export type PlanSource = { id: string; targetId?: string | null; targetType?: string | null };

/**
 * 체크 열쇠. 대상이 있으면 대상이다: 같은 대상의 자료는 함께 체크되고, 대상 상세의 진행 상태(가 봤어요)와 같은 값을 쓴다.
 * 대상이 없는 자료는 자료 하나가 챙길 것 하나다.
 */
export const checkKey = (m: PlanSource) => m.targetId || m.id;

export type PlanKind = 'place' | 'product' | 'content' | 'mixed';

/** unit: 세는 말, obj: 세는 말 + 을/를, todo: 남은 것, done: 챙겼다는 말, past: 챙긴 것 */
export const PLAN_WORDS: Record<PlanKind, { unit: string; obj: string; todo: string; done: string; past: string }> = {
  place: { unit: '곳', obj: '곳을', todo: '갈 곳', done: '가 봤어요', past: '가 본 곳' },
  product: { unit: '개', obj: '개를', todo: '살 것', done: '샀어요', past: '산 것' },
  content: { unit: '개', obj: '개를', todo: '볼 것', done: '봤어요', past: '본 것' },
  mixed: { unit: '개', obj: '개를', todo: '해 볼 것', done: '해 봤어요', past: '해 본 것' },
};

const kindOf = (targetType?: string | null): PlanKind =>
  targetType === 'place' || targetType === 'product' || targetType === 'content' ? targetType : 'mixed';

/** 이 자료를 챙겼을 때의 말(장소는 ‘가 봤어요’, 상품은 ‘샀어요’ …) */
export const doneLabel = (targetType?: string | null) => PLAN_WORDS[kindOf(targetType)].done;

/** 묶음의 성격: 대상 종류가 모두 같으면 그 종류, 섞였거나 모르면 mixed */
export function planKind(items: PlanSource[]): PlanKind {
  const kinds = new Set(items.map((m) => kindOf(m.targetType)));
  return kinds.size === 1 ? [...kinds][0] : 'mixed';
}

export type PlanCounts = { total: number; done: number };

/** 챙길 것과 챙긴 것의 수. 같은 대상의 자료 여러 개는 하나로 센다. */
export function planCounts(items: PlanSource[], isDone: (key: string) => boolean): PlanCounts {
  const keys = new Set(items.map(checkKey));
  return { total: keys.size, done: [...keys].filter(isDone).length };
}

/** 남은 것이 위, 챙긴 것이 아래. 각각 받은 순서를 지킨다. */
export function planOrder<M extends PlanSource>(items: M[], isDone: (key: string) => boolean): { left: M[]; done: M[] } {
  return { left: items.filter((m) => !isDone(checkKey(m))), done: items.filter((m) => isDone(checkKey(m))) };
}

/** 한 줄로 줄인 진행: ‘3곳 중 1곳 가 봤어요’ · ‘3곳 모두 가 봤어요’. 챙긴 것이 없으면 빈 글 */
export function progressText({ total, done }: PlanCounts, kind: PlanKind): string {
  const w = PLAN_WORDS[kind];
  if (!total || !done) return '';
  return done >= total ? `${total}${w.unit} 모두 ${w.done}` : `${total}${w.unit} 중 ${done}${w.unit} ${w.done}`;
}

/**
 * 묶음 목록을 글로 보낼 때의 내용(features.bundleShare): 첫 줄은 묶음 이름과 수, 그 아래 한 줄에 하나씩.
 * 남은 것(☐)이 위, 챙긴 것(☑)이 아래다. 같은 줄(같은 대상의 자료)은 한 번만 적는다.
 */
export function shareText(name: string, kind: PlanKind, rows: { name: string; detail?: string; done: boolean }[]): string {
  const w = PLAN_WORDS[kind];
  const lines = [...rows.filter((r) => !r.done), ...rows.filter((r) => r.done)].map(
    (r) => `${r.done ? '☑' : '☐'} ${r.name}${r.detail ? ` (${r.detail})` : ''}`,
  );
  const unique = [...new Set(lines)];
  return [`${name} · ${w.todo} ${unique.length}${w.unit}`, ...unique].join('\n');
}

/** 남은 이름을 몇 개까지 적는가 */
const LEFT_NAMES = 3;

/**
 * 묶음 상세 머리의 에이전트 한마디: 지금 어디까지 했고 다음에 무엇을 하면 되는지(모델을 쓰지 않는다).
 * next: 이 상태에서 권할 다음 행동(끝내기·다시 열기). 화면이 버튼으로 보인다.
 */
export function planText(p: PlanCounts & { kind: PlanKind; left: string[]; finished?: boolean }): {
  title: string;
  line: string;
  next: 'finish' | 'reopen' | null;
} {
  const w = PLAN_WORDS[p.kind];
  const progress = progressText(p, p.kind);
  if (!p.total) return { title: '아직 담긴 자료가 없어요', line: '자료를 담으면 여기서 하나씩 챙길 수 있어요.', next: null };
  if (p.finished) {
    const rest = p.total - p.done;
    return {
      title: '끝낸 묶음이에요',
      line: !p.done
        ? '표시한 것 없이 끝냈어요. 자료는 그대로 있어요.'
        : rest > 0
          ? `${progress}. 남은 ${rest}${w.unit}도 그대로 두었어요.`
          : `${progress}.`,
      next: 'reopen',
    };
  }
  if (p.done >= p.total) return { title: progress, line: '남은 것이 없어요.', next: 'finish' };
  if (!p.done) {
    return {
      title: `${w.todo} ${p.total}${w.obj} 모아 두었어요`,
      line: `${w.past}은 앞의 ○를 눌러 표시해 두세요.`,
      next: null,
    };
  }
  const names = p.left.slice(0, LEFT_NAMES).join(' · ');
  const more = p.left.length > LEFT_NAMES ? ` 외 ${p.left.length - LEFT_NAMES}${w.unit}` : '';
  return { title: progress, line: `남은 ${w.todo}: ${names}${more}`, next: null };
}
