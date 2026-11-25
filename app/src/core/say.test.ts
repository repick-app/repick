import { categorySay, splitSay } from './say';

describe('splitSay', () => {
  it('첫 문장과 나머지로 나눈다', () => {
    expect(splitSay('자료 17개를 종류 6가지로 나눠 두었어요. 1개는 종류를 정하지 못했어요.')).toEqual({
      main: '자료 17개를 종류 6가지로 나눠 두었어요.',
      rest: '1개는 종류를 정하지 못했어요.',
    });
  });

  it('한 문장이면 나머지가 없다', () => {
    expect(splitSay('묶음 2개에 자료 8개를 모아 두었어요.')).toEqual({ main: '묶음 2개에 자료 8개를 모아 두었어요.', rest: '' });
  });

  it('나머지가 여러 문장이어도 그대로 둔다', () => {
    expect(splitSay('가. 나. 다.').rest).toBe('나. 다.');
  });
});

describe('categorySay', () => {
  it('종류 카테고리는 지역 몇 곳으로 나눴는지 말한다', () => {
    expect(categorySay('음식점', 8, 'kind', 2)).toBe('‘음식점’ 자료 8개를 지역 2곳으로 나눠 두었어요.');
  });

  it('지역 카테고리는 몇 곳으로 나눴는지 말한다', () => {
    expect(categorySay('일본', 9, 'region', 4)).toBe('‘일본’ 자료 9개를 4곳으로 나눠 두었어요.');
  });

  it('나누지 않았으면 모아 두었다고 말한다', () => {
    expect(categorySay('패션', 1, 'kind', 1)).toBe('‘패션’ 자료 1개를 모아 두었어요.');
  });

  it('종류를 정하지 못한 자료는 고쳐 주면 따른다고 말한다', () => {
    expect(categorySay('종류 없음', 1, 'kind', 0)).toBe('종류를 정하지 못한 자료 1개예요. 자료에서 종류를 고쳐 주시면 다음 정리부터 따를게요.');
    expect(categorySay('지역 없음', 3, 'region', 0)).toBe('지역이 없는 자료 3개예요.');
    expect(categorySay('출처 없음', 2, 'source', 0)).toBe('출처가 없는 자료 2개예요.');
  });
});
