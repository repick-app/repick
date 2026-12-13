import { revisitDeck, revisitDone } from './revisit';

const NOW = new Date(2026, 10, 26, 12);
const daysAgo = (n: number) => new Date(2026, 10, 26 - n, 9).toISOString();

describe('revisitDeck', () => {
  const items = [
    { id: 'new', savedAt: daysAgo(2) },
    { id: 'old2', savedAt: daysAgo(10) },
    { id: 'old1', savedAt: daysAgo(30) },
    { id: 'pinned', savedAt: daysAgo(20) },
    { id: 'edge', savedAt: daysAgo(7) },
  ];

  it('일주일이 넘은 것만 오래된 것부터 고르고 건너뛸 것은 뺀다', () => {
    expect(revisitDeck(items, (id) => id === 'pinned', NOW).map((i) => i.id)).toEqual(['old1', 'old2', 'edge']);
  });

  it('한도보다 많으면 한도만큼 고르고 날이 바뀌면 다음 것으로 넘어간다', () => {
    const many = Array.from({ length: 5 }, (_, i) => ({ id: `m${i}`, savedAt: daysAgo(40 - i) }));
    const today = revisitDeck(many, () => false, NOW, 2).map((i) => i.id);
    const tomorrow = revisitDeck(many, () => false, new Date(2026, 10, 27, 12), 2).map((i) => i.id);
    expect(today).toHaveLength(2);
    expect(tomorrow).toHaveLength(2);
    expect(tomorrow).not.toEqual(today);
  });

  it('마친 뒤 한 일을 정리해 말한다', () => {
    expect(revisitDone({ seen: 6, pinned: 2, removed: 1 })).toBe('메모 6개를 다시 봤어요. 2개는 맨 위에 고정했어요. 1개는 지웠어요.');
    expect(revisitDone({ seen: 3, pinned: 0, removed: 0 })).toBe('메모 3개를 다시 봤어요. 모두 그대로 남겨 두었어요.');
  });
});
