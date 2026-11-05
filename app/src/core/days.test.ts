import { relativeDay } from './days';

test('relative days read the way the bundle list shows them', () => {
  const now = new Date(2026, 10, 20, 9, 0);
  const at = (d: number, h = 23) => new Date(2026, 10, d, h, 0).toISOString();
  expect(relativeDay(at(20, 1), now)).toBe('오늘');
  expect(relativeDay(at(19), now)).toBe('어제');
  expect(relativeDay(at(17), now)).toBe('3일 전');
  expect(relativeDay(at(12), now)).toBe('지난주');
  expect(relativeDay(at(1), now)).toBe('2주 전');
  expect(relativeDay(new Date(2026, 9, 1).toISOString(), now)).toBe('지난달');
});
