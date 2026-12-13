import { type BundleState, bundleBriefText } from './bundleBrief';

const bundle = (b: Partial<BundleState>): BundleState => ({ name: '묶음', materials: 0, total: 0, done: 0, finished: false, ...b });

describe('bundleBriefText', () => {
  it('묶음이 없으면 말하지 않는다', () => {
    expect(bundleBriefText([])).toBe('');
  });

  it('쓰고 있는 묶음과 모아 둔 자료 수를 말한다', () => {
    expect(bundleBriefText([bundle({ materials: 3, total: 3 }), bundle({ materials: 5, total: 4 })])).toBe('묶음 2개에 자료 8개를 모아 두었어요.');
  });

  it('챙긴 것이 있으면 어디까지 챙겼는지 말한다', () => {
    expect(bundleBriefText([bundle({ materials: 3, total: 3, done: 2 }), bundle({ materials: 5, total: 4 })])).toBe(
      '묶음 2개에 자료 8개를 모아 두었어요. 챙길 것 7개 중 2개를 챙겼어요.',
    );
  });

  it('남은 것이 없는 묶음은 끝내도 된다고 말한다', () => {
    expect(bundleBriefText([bundle({ name: '후쿠오카 여행', materials: 3, total: 3, done: 3 })])).toBe(
      '묶음 1개에 자료 3개를 모아 두었어요. 챙길 것 3개 중 3개를 챙겼어요. ‘후쿠오카 여행’ 묶음은 다 챙겨서 끝내도 돼요.',
    );
  });

  it('끝낸 묶음은 진행에서 뺀다', () => {
    expect(bundleBriefText([bundle({ materials: 3, total: 3, done: 3, finished: true }), bundle({ materials: 5, total: 4 })])).toBe(
      '묶음 1개에 자료 5개를 모아 두었어요.',
    );
    expect(bundleBriefText([bundle({ finished: true })])).toBe('쓰고 있는 묶음이 없어요. 끝낸 묶음 1개는 아래에 있어요.');
  });
});
