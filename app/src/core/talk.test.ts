import { threadOf } from './talk';

const at = (day: number, hour = 12) => new Date(2026, 10, day, hour).toISOString();
const material = (id: string, day: number, hour?: number) => ({ id, savedAt: at(day, hour) });
const dayOf = (time: number) => `${new Date(time).getDate()}일`;

describe('threadOf', () => {
  it('오래된 것이 위로 오게 놓고 날이 바뀌는 곳에 날짜 줄을 넣는다', () => {
    const turns = threadOf([material('c', 25), material('a', 24, 9), material('b', 24, 15)], [], 10, dayOf);
    expect(turns.map((t) => (t.type === 'day' ? t.label : t.key))).toEqual(['24일', 'a', 'b', '25일', 'c']);
  });

  it('최근 limit개만 놓는다', () => {
    const turns = threadOf([material('a', 20), material('b', 21), material('c', 22)], [], 2, dayOf);
    expect(turns.filter((t) => t.type === 'material').map((t) => t.key)).toEqual(['b', 'c']);
  });

  it('물어본 것은 그때의 자리에 끼운다', () => {
    const events = [{ key: 'ask1', at: new Date(2026, 10, 24, 12).getTime() }];
    const turns = threadOf([material('a', 24, 9), material('b', 24, 15)], events, 10, dayOf);
    expect(turns.map((t) => (t.type === 'day' ? t.label : t.key))).toEqual(['24일', 'a', 'ask1', 'b']);
  });

  it('자료가 없어도 물어본 것은 놓는다', () => {
    const turns = threadOf([], [{ key: 'ask1', at: new Date(2026, 10, 26, 10).getTime() }], 10, dayOf);
    expect(turns.map((t) => t.type)).toEqual(['day', 'event']);
  });
});
