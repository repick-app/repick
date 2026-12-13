import { type LibraryCounts, libraryBriefText } from './libraryBrief';

const counts = (c: Partial<LibraryCounts>): LibraryCounts => ({ total: 0, view: 'kind', groups: 0, processing: 0, unsorted: 0, ...c });

describe('libraryBriefText', () => {
  it('자료가 없으면 말하지 않는다', () => {
    expect(libraryBriefText(counts({}))).toBe('');
  });

  it('보기에 맞춰 어떻게 나눴는지 말한다', () => {
    expect(libraryBriefText(counts({ total: 17, groups: 6 }))).toBe('자료 17개를 종류 6가지로 나눠 두었어요.');
    expect(libraryBriefText(counts({ total: 17, groups: 4, view: 'region' }))).toBe('자료 17개를 지역 4곳으로 나눠 두었어요.');
    expect(libraryBriefText(counts({ total: 17, groups: 9, view: 'source' }))).toBe('자료 17개를 출처 9곳으로 나눠 두었어요.');
  });

  it('나눈 것이 없거나 날짜순 보기면 저장한 순서라고 말한다', () => {
    expect(libraryBriefText(counts({ total: 3, view: 'recent' }))).toBe('자료 3개를 저장한 순서대로 두었어요.');
    expect(libraryBriefText(counts({ total: 3, groups: 0 }))).toBe('자료 3개를 저장한 순서대로 두었어요.');
  });

  it('아직 못 한 것을 덧붙인다', () => {
    expect(libraryBriefText(counts({ total: 17, groups: 6, processing: 2, unsorted: 1 }))).toBe(
      '자료 17개를 종류 6가지로 나눠 두었어요. 2개는 아직 정리하고 있어요. 1개는 종류를 정하지 못했어요.',
    );
  });

  it('종류를 정하지 못한 수는 종류별 보기에서만 말한다', () => {
    expect(libraryBriefText(counts({ total: 17, groups: 4, view: 'region', unsorted: 1 }))).toBe('자료 17개를 지역 4곳으로 나눠 두었어요.');
  });
});
