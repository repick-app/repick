import { answerText, askStep, optionsOf, pickStep, pilesBy, rootText } from './libraryTalk';

const cards = [
  { id: 'a', kinds: ['음식점'] },
  { id: 'b', kinds: ['음식점', '카페'] },
  { id: 'c', kinds: ['패션'] },
  { id: 'd', kinds: [] as string[] },
];
const piles = pilesBy(cards, (c) => (c.kinds.length ? c.kinds : ['종류 없음']), '종류 없음');

describe('pilesBy', () => {
  it('이름마다 무더기를 만들고 한 자료가 여러 무더기에 들어갈 수 있다', () => {
    expect(piles).toEqual([
      { name: '음식점', ids: ['a', 'b'], last: false },
      { name: '카페', ids: ['b'], last: false },
      { name: '패션', ids: ['c'], last: false },
      { name: '종류 없음', ids: ['d'], last: true },
    ]);
  });
});

describe('optionsOf', () => {
  it('많이 남는 것부터 놓고 ‘없음’ 무더기는 맨 뒤에 둔다', () => {
    const extra = [{ name: '종류 없음', ids: ['c', 'd', 'x'], last: true }, ...piles.slice(0, 3)];
    expect(optionsOf(extra, ['a', 'b', 'c', 'd', 'x'], 'kind').map((o) => o.name)).toEqual(['음식점', '카페', '패션', '종류 없음']);
  });

  it('하나도 안 남거나 전부 남아 좁혀지지 않는 무더기는 뺀다', () => {
    // 꺼내 놓은 것이 a·b면 음식점은 전부라서 빠지고, 패션·종류 없음은 하나도 없어 빠진다.
    expect(optionsOf(piles, ['a', 'b'], 'kind')).toEqual([{ axis: 'kind', name: '카페', ids: ['b'] }]);
  });

  it('남는 자료는 꺼내 놓은 순서를 지킨다', () => {
    expect(optionsOf(piles, ['d', 'b', 'a'], 'kind')[0].ids).toEqual(['b', 'a']);
  });

  it('맡긴 때는 무더기 순서를 지킨다', () => {
    const when = [
      { name: '오늘', ids: ['a'] },
      { name: '이번 주', ids: ['b', 'c'] },
    ];
    expect(optionsOf(when, ['a', 'b', 'c', 'd'], 'when').map((o) => o.name)).toEqual(['오늘', '이번 주']);
  });
});

describe('askStep', () => {
  it('좁혀 놓았으면 그 안에서 먼저 찾는다', () => {
    expect(askStep('라멘', ['a', 'b'], ['c', 'b'], ['라멘'], true)).toEqual({ said: '라멘', ids: ['b'], how: 'ask', understood: ['라멘'] });
  });

  it('꺼내 놓은 것 안에 없으면 전체에서 찾은 것을 꺼낸다', () => {
    expect(askStep('재킷', ['a', 'b'], ['c'], [], true)).toMatchObject({ ids: ['c'], how: 'ask-all' });
  });

  it('처음 묻는 말은 전체에서 찾는다', () => {
    expect(askStep('재킷', ['a', 'b', 'c'], ['c'], [], false)).toMatchObject({ ids: ['c'], how: 'ask' });
  });

  it('어디에도 없으면 꺼내 놓은 것을 그대로 둔다', () => {
    expect(askStep('없는 말', ['a', 'b'], [], [], true)).toMatchObject({ ids: ['a', 'b'], how: 'ask-none' });
  });
});

describe('answerText', () => {
  it('고른 것과 물은 것을 다르게 말한다', () => {
    expect(answerText(pickStep({ axis: 'kind', name: '음식점', ids: ['a', 'b'] }))).toBe('‘음식점’ 2개를 꺼냈어요');
    expect(answerText(askStep('라멘', ['a'], ['a'], [], false))).toBe('자료 1개를 집었어요');
    expect(answerText(askStep('재킷', ['a'], ['c'], [], true))).toBe('꺼내 놓은 것 안에는 없어서 보관함 전체에서 1개를 집었어요');
    expect(answerText(askStep('없는 말', ['a'], [], [], false))).toBe('정리한 값에서는 찾지 못했어요');
  });
});

describe('rootText', () => {
  it('맡은 수와 정리 중인 수를 말한다', () => {
    expect(rootText(17, 0).title).toBe('자료 17개를 맡고 있어요');
    expect(rootText(17, 2).line).toContain('2개는 아직 정리하고 있어요');
    expect(rootText(0, 0).title).toBe('아직 맡긴 것이 없어요');
  });
});
