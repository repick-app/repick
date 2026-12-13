import { checkKey, doneLabel, planCounts, planKind, planOrder, planText, progressText, shareText } from './bundlePlan';

const place = (id: string, targetId?: string) => ({ id, targetId, targetType: 'place' });

describe('checkKey', () => {
  it('대상이 있으면 대상, 없으면 자료가 열쇠다', () => {
    expect(checkKey({ id: 'm1', targetId: 't1' })).toBe('t1');
    expect(checkKey({ id: 'm1', targetId: null })).toBe('m1');
  });
});

describe('planKind', () => {
  it('대상 종류가 모두 같으면 그 종류다', () => {
    expect(planKind([place('a'), place('b')])).toBe('place');
    expect(planKind([{ id: 'a', targetType: 'product' }])).toBe('product');
  });

  it('섞였거나 종류를 모르면 mixed다', () => {
    expect(planKind([place('a'), { id: 'b', targetType: 'product' }])).toBe('mixed');
    expect(planKind([place('a'), { id: 'b' }])).toBe('mixed');
    expect(planKind([])).toBe('mixed');
  });
});

describe('planCounts', () => {
  it('같은 대상의 자료 여러 개는 하나로 센다', () => {
    const items = [place('m1', 't1'), place('m2', 't1'), place('m3')];
    expect(planCounts(items, (key) => key === 't1')).toEqual({ total: 2, done: 1 });
  });
});

describe('planOrder', () => {
  it('남은 것을 위로, 챙긴 것을 아래로 나눈다', () => {
    const items = [place('m1'), place('m2'), place('m3')];
    const { left, done } = planOrder(items, (key) => key === 'm1');
    expect(left.map((m) => m.id)).toEqual(['m2', 'm3']);
    expect(done.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('progressText', () => {
  it('종류에 맞는 말로 진행을 적는다', () => {
    expect(progressText({ total: 3, done: 1 }, 'place')).toBe('3곳 중 1곳 가 봤어요');
    expect(progressText({ total: 3, done: 3 }, 'product')).toBe('3개 모두 샀어요');
    expect(progressText({ total: 3, done: 0 }, 'place')).toBe('');
  });
});

describe('planText', () => {
  const base = { kind: 'place' as const, left: ['신신라멘', 'GU 미나 텐진점'] };

  it('아직 챙긴 것이 없으면 모아 둔 수와 표시하는 법을 말한다', () => {
    expect(planText({ ...base, total: 3, done: 0 })).toEqual({
      title: '갈 곳 3곳을 모아 두었어요',
      line: '가 본 곳은 앞의 ○를 눌러 표시해 두세요.',
      next: null,
    });
  });

  it('챙기는 중이면 진행과 남은 이름을 말한다', () => {
    expect(planText({ ...base, total: 3, done: 1 })).toEqual({
      title: '3곳 중 1곳 가 봤어요',
      line: '남은 갈 곳: 신신라멘 · GU 미나 텐진점',
      next: null,
    });
    expect(planText({ kind: 'mixed', total: 6, done: 1, left: ['가', '나', '다', '라', '마'] }).line).toBe(
      '남은 해 볼 것: 가 · 나 · 다 외 2개',
    );
  });

  it('모두 챙겼으면 끝내기를 권한다', () => {
    expect(planText({ ...base, left: [], total: 3, done: 3 })).toEqual({ title: '3곳 모두 가 봤어요', line: '남은 것이 없어요.', next: 'finish' });
  });

  it('끝낸 묶음은 어디까지 했는지 말하고 다시 열기를 권한다', () => {
    expect(planText({ ...base, total: 3, done: 2, finished: true })).toEqual({
      title: '끝낸 묶음이에요',
      line: '3곳 중 2곳 가 봤어요. 남은 1곳도 그대로 두었어요.',
      next: 'reopen',
    });
    expect(planText({ ...base, total: 3, done: 3, finished: true }).line).toBe('3곳 모두 가 봤어요.');
    expect(planText({ ...base, total: 3, done: 0, finished: true }).line).toBe('표시한 것 없이 끝냈어요. 자료는 그대로 있어요.');
  });

  it('담긴 자료가 없으면 끝내기를 권하지 않는다', () => {
    expect(planText({ kind: 'mixed', total: 0, done: 0, left: [] }).next).toBeNull();
  });
});

describe('shareText', () => {
  it('남은 것을 위에, 챙긴 것을 아래에 한 줄씩 적는다', () => {
    expect(
      shareText('후쿠오카 여행', 'place', [
        { name: '하카타 잇소', detail: '바·술집 · 일본 후쿠오카 텐진', done: true },
        { name: '신신라멘', detail: '라멘집 · 일본 후쿠오카', done: false },
        { name: 'GU 미나 텐진점', done: false },
      ]),
    ).toBe('후쿠오카 여행 · 갈 곳 3곳\n☐ 신신라멘 (라멘집 · 일본 후쿠오카)\n☐ GU 미나 텐진점\n☑ 하카타 잇소 (바·술집 · 일본 후쿠오카 텐진)');
  });

  it('같은 대상의 자료는 한 번만 적는다', () => {
    const row = { name: '세리', detail: '바·술집', done: false };
    expect(shareText('을지로', 'place', [row, row])).toBe('을지로 · 갈 곳 1곳\n☐ 세리 (바·술집)');
  });
});

describe('doneLabel', () => {
  it('대상 종류에 맞는 말을 준다', () => {
    expect(doneLabel('place')).toBe('가 봤어요');
    expect(doneLabel('product')).toBe('샀어요');
    expect(doneLabel(undefined)).toBe('해 봤어요');
  });
});
