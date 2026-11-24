import { type BriefCounts, briefText } from './brief';

const counts = (c: Partial<BriefCounts>): BriefCounts => ({ total: 0, today: 0, processing: 0, unsent: 0, waiting: 0, problem: 0, ...c });

describe('briefText', () => {
  it('자료가 없으면 맡겨 달라고 말한다', () => {
    expect(briefText(counts({})).title).toBe('기억해 둘 것을 맡겨 주세요');
  });

  it('할 일이 없으면 모두 정리했다고 말한다', () => {
    expect(briefText(counts({ total: 17 }))).toEqual({ title: '자료 17개를 맡아 두고 있어요', line: '모두 정리해 두었어요.' });
    expect(briefText(counts({ total: 17, today: 2 })).line).toBe('오늘 2개를 받았어요. 모두 정리해 두었어요.');
  });

  it('하고 있는 일과 못 한 일을 차례로 말한다', () => {
    expect(briefText(counts({ total: 20, today: 3, processing: 1, unsent: 2, waiting: 1, problem: 1 })).line).toBe(
      '오늘 3개를 받았어요. 1개를 정리하고 있어요. 2개는 기기에 두었다가 보낼게요. 1개는 정리할 차례를 기다려요. 1개는 정리하지 못했어요.',
    );
  });

  it('남은 일이 있으면 모두 정리했다고 하지 않는다', () => {
    expect(briefText(counts({ total: 5, problem: 1 })).line).toBe('1개는 정리하지 못했어요.');
  });
});
