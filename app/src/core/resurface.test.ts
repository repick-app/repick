import { oldOnes, pickOld } from './resurface';

describe('oldOnes · pickOld', () => {
  const NOW = new Date(2026, 10, 26, 10);
  const at = (day: number) => new Date(2026, 10, day, 12).toISOString();
  const items = [
    { id: 'a', savedAt: at(25), key: 'a' },
    { id: 'b', savedAt: at(13), key: 'b' },
    { id: 'c', savedAt: at(10), key: 't1' },
    { id: 'd', savedAt: at(12), key: 't1' },
    { id: 'e', savedAt: at(5), key: 'e' },
    { id: 'f', savedAt: at(19), key: 'f' },
  ];

  it('일주일이 넘었고 표시하지 않은 것만, 같은 대상은 한 번, 오래된 것부터', () => {
    expect(oldOnes(items, (key) => key === 'e', NOW).map((i) => i.id)).toEqual(['c', 'b', 'f']);
  });

  it('고를 것이 적으면 그대로 다 보인다', () => {
    const eligible = oldOnes(items, () => false, NOW).slice(0, 2);
    expect(pickOld(eligible, NOW, 2)).toEqual(eligible);
  });

  it('날이 바뀌거나 다른 것 보기를 누르면 다음 것으로 넘어간다', () => {
    const eligible = oldOnes(items, () => false, NOW);
    const today = pickOld(eligible, NOW, 2).map((i) => i.id);
    const next = pickOld(eligible, NOW, 2, 1).map((i) => i.id);
    const tomorrow = pickOld(eligible, new Date(2026, 10, 27, 10), 2).map((i) => i.id);
    expect(today).toHaveLength(2);
    expect(next).not.toEqual(today);
    expect(tomorrow).toEqual(next);
  });
});
