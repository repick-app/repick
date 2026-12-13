import { approvedText, askLabel, namesLine, position, recAction, recommendations, whyLine } from './recommend';

const list = {
  questions: [
    { id: 'q1', status: 'shown' as const, purpose: '제주 서점', materialCount: 4 },
    { id: 'q2', status: 'deferred' as const, purpose: '성수 카페', materialCount: 3 },
    { id: 'q3', status: 'accepted' as const, purpose: '서울특별시', materialCount: 5 },
  ],
  additions: [
    { bundleId: 'b1', bundleName: '후쿠오카 여행', count: 3 },
    { bundleId: 'b2', bundleName: '선물', count: 1 },
    { bundleId: 'b3', bundleName: '끝낸 여행', count: 2 },
  ],
};

describe('recommendations', () => {
  it('새 묶음 추천을 먼저, 있는 묶음에 넣자는 추천을 그 뒤에 놓는다', () => {
    expect(recommendations(list, new Set()).map((rec) => rec.key)).toEqual(['q:q1', 'q:q3', 'a:b1', 'a:b2', 'a:b3']);
  });

  it('무엇을 바꾸자는 것인지 한 문장으로 묻는다', () => {
    const recs = recommendations(list, new Set());
    expect(recs[0].title).toBe('‘제주 서점’ 메모 4개를 묶어 둘까요?');
    expect(recs[2].title).toBe('‘후쿠오카 여행’에 메모 3개를 넣을까요?');
  });

  it('나중에로 미룬 추천과 끝낸 묶음에 넣자는 추천은 넣지 않는다', () => {
    const keys = recommendations(list, new Set(['b3'])).map((rec) => rec.key);
    expect(keys).not.toContain('q:q2');
    expect(keys).not.toContain('a:b3');
  });

  it('전에 맞다고 답하고 묶음을 만들지 않은 추천은 승인하면 바로 만들 수 있게 표시한다', () => {
    const recs = recommendations(list, new Set());
    expect(recs.find((rec) => rec.key === 'q:q3')).toMatchObject({ kind: 'bundle', accepted: true });
    expect(recs.find((rec) => rec.key === 'q:q1')).toMatchObject({ kind: 'bundle', accepted: false });
  });

  it('지금 보고 있는 묶음에 넣자는 추천을 맨 앞에 놓는다', () => {
    expect(recommendations(list, new Set(), 'b2').map((rec) => rec.key)).toEqual(['a:b2', 'q:q1', 'q:q3', 'a:b1', 'a:b3']);
  });

  it('넣을 메모가 없는 묶음은 추천하지 않는다', () => {
    const none = { questions: [], additions: [{ bundleId: 'b1', bundleName: '후쿠오카 여행', count: 0 }] };
    expect(recommendations(none, new Set())).toEqual([]);
  });
});

describe('namesLine', () => {
  it('이름을 셋까지 적고 나머지는 수로 적는다', () => {
    expect(namesLine(['단보', '신신'])).toBe('단보 · 신신');
    expect(namesLine(['단보', '신신', '쿠쿠루', '온기', '르템플'])).toBe('단보 · 신신 · 쿠쿠루 외 2개');
  });
});

describe('approvedText', () => {
  it('승인한 뒤에 무엇이 바뀌었는지 말한다', () => {
    const [bundle, , add] = recommendations(list, new Set());
    expect(approvedText(bundle, { name: '제주 서점 나들이' })).toBe('‘제주 서점 나들이’ 묶음을 만들었어요');
    expect(approvedText(bundle, {})).toBe('‘제주 서점’ 묶음을 만들었어요');
    expect(approvedText(add, { count: 3 })).toBe('‘후쿠오카 여행’에 메모 3개를 넣었어요');
  });
});

describe('position', () => {
  it('추천이 여럿일 때만 몇 번째인지 적는다', () => {
    expect(position(1)).toBe('');
    expect(position(3)).toBe('1/3');
  });
});

describe('알기 쉬운 추천의 말', () => {
  it('머리에 권하는 행동과 몇 번째인지 적는다', () => {
    expect(askLabel('묶음에 넣기', 3)).toBe('에이전트 추천 · 묶음에 넣기 · 1/3');
    expect(askLabel('카테고리 만들기', 1)).toBe('에이전트 추천 · 카테고리 만들기');
  });

  it('추천마다 행동의 이름이 있다', () => {
    const recs = recommendations(list, new Set());
    expect(recAction(recs[0])).toBe('묶음 만들기');
    expect(recAction(recs[2])).toBe('묶음에 넣기');
  });

  it('많이 나온 단서 두 개로 까닭을 적는다', () => {
    expect(whyLine(['후쿠오카', '여행', '후쿠오카', '맛집', '여행', '후쿠오카'])).toBe('‘후쿠오카’·‘여행’이 겹치는 메모예요');
    expect(whyLine(['후쿠오카'])).toBe('‘후쿠오카’가 겹치는 메모예요');
    expect(whyLine(['서울특별시'])).toBe('‘서울특별시’가 겹치는 메모예요');
    expect(whyLine(['성수동'])).toBe('‘성수동’이 겹치는 메모예요');
    expect(whyLine([])).toBe('');
  });
});
