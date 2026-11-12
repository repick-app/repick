import { objectParticle } from './particle';

test('object particle follows the final consonant', () => {
  expect(objectParticle('제주 여행')).toBe('을');
  expect(objectParticle('선물 후보')).toBe('를');
  expect(objectParticle('카페 ')).toBe('를');
  expect(objectParticle('Paris')).toBe('을(를)');
  expect(objectParticle('')).toBe('을(를)');
});
