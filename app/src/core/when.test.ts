import { dueLine, dueSoon, dueWord, memoDates } from './when';

const ymd = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;
// 2026-12-01은 화요일이다.
const saved = new Date(2026, 11, 1, 15, 30);
const dates = (text: string, at = saved) => memoDates(text, at).map(ymd);

describe('memoDates', () => {
  it('해가 있는 날짜를 읽는다', () => {
    expect(dates('예약 2026-12-05 저녁 7시')).toEqual(['2026-12-5']);
    expect(dates('2026.12.5 전시 시작, 2026/12/20 끝')).toEqual(['2026-12-5', '2026-12-20']);
    expect(dates('2027년 1월 3일 출발')).toEqual(['2027-1-3']);
  });

  it('해가 없는 날짜는 맡긴 해의 그날로 읽고, 한참 지난 날이면 다음 해로 본다', () => {
    expect(dates('12월 5일 예약')).toEqual(['2026-12-5']);
    expect(dates('1월 3일 출발')).toEqual(['2027-1-3']);
    expect(dates('11월 20일에 다녀옴')).toEqual(['2026-11-20']);
    expect(dates('세일 12/7까지')).toEqual(['2026-12-7']);
  });

  it('맡긴 날에서 센 말을 읽는다', () => {
    expect(dates('내일 예약 필수')).toEqual(['2026-12-2']);
    expect(dates('모레까지 답 주기')).toEqual(['2026-12-3']);
    expect(dates('이번 주 토요일에 가기')).toEqual(['2026-12-5']);
    expect(dates('다음 주 월요일 마감')).toEqual(['2026-12-7']);
    expect(dates('이번 주 일요일')).toEqual(['2026-12-6']);
  });

  it('날짜가 아닌 것은 읽지 않는다', () => {
    expect(dates('난바역 14번 출구 앞')).toEqual([]);
    expect(dates('1/2인분, 12.5만원, 3/4지점')).toEqual([]);
    expect(dates('내일배움카드 신청')).toEqual([]);
    expect(dates('2월 30일')).toEqual([]);
    expect(dates('오늘의 메뉴, 토요일에 가기')).toEqual([]);
    expect(dates('https://example.com/2026/12/05/post 12/7')).toEqual(['2026-12-7']);
  });

  it('같은 날짜는 한 번만, 이른 날부터 준다', () => {
    expect(dates('12월 9일 마감. 12월 5일 예약, 2026-12-05 확인')).toEqual(['2026-12-5', '2026-12-9']);
  });
});

describe('dueSoon', () => {
  const now = new Date(2026, 11, 4, 9);
  const item = (id: string, text: string, savedAt = saved) => ({ id, text, savedAt: savedAt.toISOString() });

  it('오늘부터 사흘 안의 날짜가 적힌 메모를 가까운 날부터 꺼낸다', () => {
    const due = dueSoon([item('a', '12월 7일 마감'), item('b', '12월 4일 예약'), item('c', '12월 8일'), item('d', '12월 3일 지남'), item('e', '그냥 메모')], now);
    expect(due.map((d) => [d.id, d.inDays])).toEqual([
      ['b', 0],
      ['a', 3],
    ]);
  });

  it('메모마다 가장 가까운 다가오는 날 하나만 고른다', () => {
    const due = dueSoon([item('a', '12월 2일 시작, 12월 5일 중간, 12월 6일 끝')], now);
    expect(due.map((d) => [d.id, ymd(d.date)])).toEqual([['a', '2026-12-5']]);
  });

  it('맡긴 날에서 센 말은 맡긴 날을 기준으로 한다', () => {
    expect(dueSoon([item('a', '내일 예약', new Date(2026, 11, 3, 22))], now).map((d) => d.inDays)).toEqual([0]);
    expect(dueSoon([item('a', '내일 예약', new Date(2026, 10, 20))], now)).toEqual([]);
  });
});

describe('dueWord · dueLine', () => {
  const at = (inDays: number) => ({ date: new Date(2026, 11, 4 + inDays), inDays });

  it('가까운 날은 말로, 먼 날은 날짜로 부른다', () => {
    expect([0, 1, 2, 3].map((n) => dueWord(at(n)))).toEqual(['오늘', '내일', '모레', '12월 7일(월)']);
  });

  it('한 줄로 적는다', () => {
    expect(dueLine(at(0), '온기', 2)).toBe('오늘이에요 · 온기 외 1개');
    expect(dueLine(at(1), '르템플', 1)).toBe('내일이에요 · 르템플');
    expect(dueLine(at(2), '세리', 1)).toBe('모레예요 · 세리');
    expect(dueLine(at(3), '세리', 3)).toBe('12월 7일(월)이 다가와요 · 세리 외 2개');
  });
});
