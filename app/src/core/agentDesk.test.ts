import { type DeskHead, type DeskItem, deskHead, deskPick, tally } from './agentDesk';

// 2026-12-04 낮
const now = new Date(2026, 11, 4, 14, 0);
const at = (day: number, hour = 10) => new Date(2026, 11, day, hour).toISOString();
const item = (id: string, savedAt: string, tag = '', state: DeskItem['state'] = 'done'): DeskItem => ({ id, savedAt, state, name: id, tag });

describe('tally', () => {
  it('많이 든 분류부터 셋까지 적고 분류가 없는 것은 세지 않는다', () => {
    expect(tally(['음식점', '쇼핑', '음식점', '', '카페', '전시'])).toBe('음식점 2 · 쇼핑 1 · 카페 1');
    expect(tally(['', ''])).toBe('');
  });
});

describe('deskHead', () => {
  it('메모가 없으면 없다', () => {
    expect(deskHead([], now)).toBeNull();
  });

  it('정리하는 중인 메모가 있으면 그것을 먼저 말한다', () => {
    const items = [item('르템플', at(4), '', 'working'), item('단보', at(4), '음식점'), item('온기', at(1), '음식점')];
    expect(deskHead(items, now)).toEqual({ title: '1개를 정리하고 있어요', detail: '르템플', open: 'memos', ids: ['르템플'], working: true, fresh: true });
  });

  it('정리하는 중인 메모가 많으면 둘까지만 이름을 적는다', () => {
    const items = ['가', '나', '다'].map((id) => item(id, at(4), '', 'working'));
    expect(deskHead(items, now)?.detail).toBe('가 · 나 외 1개');
  });

  it('오늘 맡긴 것을 정리했으면 어디에 두었는지 말한다', () => {
    const items = [item('단보', at(4, 9), '음식점'), item('신발', at(4, 11), '쇼핑'), item('신신', at(4, 12), '음식점'), item('온기', at(1), '카페')];
    expect(deskHead(items, now)).toEqual({
      title: '오늘 맡긴 3개를 정리했어요',
      detail: '음식점 2 · 쇼핑 1',
      open: 'memos',
      ids: ['단보', '신발', '신신'],
      working: false,
      // 두 시간 전에 맡긴 것이라 ‘방금 한 일’은 아니다.
      fresh: false,
    });
  });

  it('오늘 정리한 것이 하나면 그 메모를 어디에 두었는지 적는다', () => {
    expect(deskHead([item('르템플', at(4), '술집·바'), item('온기', at(1), '카페')], now)?.detail).toBe('르템플 → 술집·바');
  });

  it('오늘 정리한 것에 분류가 없으면 이름을 적는다', () => {
    expect(deskHead([item('장 볼 것', at(4))], now)?.detail).toBe('장 볼 것');
    expect(deskHead([item('장 볼 것', at(4)), item('할 일', at(4))], now)?.detail).toBe('장 볼 것 · 할 일');
  });

  it('오늘 맡긴 것이 없으면 그동안 정리해 둔 것을 말하고 보관함으로 보낸다', () => {
    const items = [item('단보', at(2), '음식점'), item('온기', at(1), '카페'), item('신신', at(1), '음식점'), item('문제', at(3), '', 'held')];
    expect(deskHead(items, now)).toEqual({ title: '메모 3개를 정리해 두었어요', detail: '음식점 2 · 카페 1', open: 'library', ids: [], working: false, fresh: false });
  });

  it('오늘 맡겼어도 아직 정리하지 못한 것은 정리했다고 하지 않는다', () => {
    const items = [item('대기', at(4), '', 'held'), item('온기', at(1), '카페')];
    expect(deskHead(items, now)?.title).toBe('메모 1개를 정리해 두었어요');
  });

  it('정리가 끝난 것이 하나도 없으면 맡아 두고 있다고만 말한다', () => {
    const items = [item('대기', at(4), '', 'held'), item('문제', at(3), '', 'held')];
    expect(deskHead(items, now)).toEqual({ title: '메모 2개를 맡아 두고 있어요', detail: '', open: 'memos', ids: ['대기', '문제'], working: false, fresh: false });
  });
});

describe('deskPick', () => {
  const summary: DeskHead = { title: '메모 17개를 정리해 두었어요', detail: '', open: 'library', ids: [], working: false, fresh: false };
  const today: DeskHead = { ...summary, title: '오늘 맡긴 1개를 정리했어요', open: 'memos', fresh: true };

  it('한 가지만 고른다: 근처에 맡겨 둔 곳이 있으면 그동안 해 둔 일의 요약 대신 그것을 말한다', () => {
    expect(deskPick(summary, { near: true })).toBe('near');
    expect(deskPick(summary, {})).toBe('head');
  });

  it('방금 맡긴 것의 일은 꺼내 줄 것보다 먼저 말한다', () => {
    expect(deskPick(today, { near: true, due: true })).toBe('head');
  });

  it('방금 승인한 추천의 결과는 되돌릴 수 있게 바로 말한다', () => {
    expect(deskPick(today, { approved: true, rec: true, near: true })).toBe('rec');
  });

  it('알아서 담은 일을 가장 먼저 말한다', () => {
    expect(deskPick(today, { lead: true, near: true })).toBe('lead');
  });

  it('꺼내 줄 것은 날짜 → 근처 → 추천 → 확인할 내용 → 켤지 묻기 순서다', () => {
    expect(deskPick(summary, { setup: true, asked: true, rec: true, near: true, due: true })).toBe('due');
    expect(deskPick(summary, { setup: true, asked: true, rec: true, near: true })).toBe('near');
    expect(deskPick(summary, { setup: true, asked: true, rec: true })).toBe('rec');
    expect(deskPick(summary, { setup: true, asked: true })).toBe('asked');
    expect(deskPick(summary, { setup: true })).toBe('setup');
  });
});

describe('방금 한 일', () => {
  it('30분 안에 맡긴 것을 정리했으면 방금 한 일이다', () => {
    const justNow = new Date(now.getTime() - 10 * 60 * 1000).toISOString();
    expect(deskHead([item('르템플', justNow, '술집·바')], now)?.fresh).toBe(true);
  });

  it('정리하는 중이면 방금 한 일이다', () => {
    expect(deskHead([item('르템플', at(1), '', 'working')], now)?.fresh).toBe(true);
  });
});
