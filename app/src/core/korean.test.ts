import { josa } from './korean';

test('받침에 따라 조사를 고른다', () => {
  expect(josa('산 곳 후보', '이', '가')).toBe('가');
  expect(josa('가격', '이', '가')).toBe('이');
  expect(josa('와인 라벨 사진', '은', '는')).toBe('은');
  expect(josa('전시 포스터 캡처', '은', '는')).toBe('는');
  expect(josa('Wi-Fi', '이', '가')).toBe('가');
  expect(josa('', '이', '가')).toBe('가');
});
