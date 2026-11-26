import { bundleHeadline } from './bundleBoard';

describe('bundleHeadline', () => {
  const state = (over: Partial<Parameters<typeof bundleHeadline>[0][number]>) => ({ name: '여행', materials: 3, total: 3, done: 0, finished: false, ...over });

  it('남은 일을 먼저 말한다', () => {
    expect(bundleHeadline([state({ done: 1 }), state({ name: '서울', materials: 5, total: 4, done: 1 })])).toEqual({
      title: '챙길 것이 5개 남았어요',
      line: '묶음 2개에 메모 8개를 담아 두었어요. 챙길 것 7개 중 2개를 챙겼어요.',
    });
    expect(bundleHeadline([state({})]).line).toBe('묶음 1개에 메모 3개를 담아 두었어요. 아직 챙긴 것은 없어요.');
  });

  it('다 챙겼거나 챙길 것이 없거나 모두 끝낸 때를 가린다', () => {
    expect(bundleHeadline([state({ done: 3 })]).title).toBe('챙길 것을 다 챙겼어요');
    expect(bundleHeadline([state({ total: 0 })])).toEqual({ title: '묶음 1개에 메모 3개를 담아 두었어요', line: '' });
    expect(bundleHeadline([state({ finished: true })])).toEqual({ title: '쓰고 있는 묶음이 없어요', line: '끝낸 묶음 1개는 아래에 있어요.' });
    expect(bundleHeadline([])).toEqual({ title: '', line: '' });
  });

  it('끝낸 묶음은 남은 일에서 뺀다', () => {
    expect(bundleHeadline([state({ done: 1 }), state({ finished: true })]).title).toBe('챙길 것이 2개 남았어요');
  });
});
