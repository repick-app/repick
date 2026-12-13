import { bundleEmoji, categoryEmoji, categoryPreview } from './categories';

test('카테고리 그림은 종류의 낱말, 나라, 기준으로 고른다', () => {
  expect(categoryEmoji('kind', '음식점')).toBe('🍜');
  expect(categoryEmoji('kind', '술집·바')).toBe('🍷');
  expect(categoryEmoji('kind', '카페·디저트')).toBe('☕');
  // 목록에 없는 종류와 ‘없음’ 그룹
  expect(categoryEmoji('kind', '악기')).toBe('📁');
  expect(categoryEmoji('kind', '그 밖의 종류')).toBe('📦');
  expect(categoryEmoji('kind', '종류 없음')).toBe('📝');
  expect(categoryEmoji('region', '일본')).toBe('🇯🇵');
  expect(categoryEmoji('region', '서울특별시')).toBe('📍');
  expect(categoryEmoji('region', '지역 없음')).toBe('🧭');
  expect(categoryEmoji('source', '네이버 블로그')).toBe('🔗');
  expect(categoryEmoji('source', '출처 없음')).toBe('📎');
});

test('타일 설명은 작은 묶음 이름, 그룹 설명, 자료 이름 순으로 쓴다', () => {
  const cards = [{ targets: '르템플', preview: '을지로 와인바' }, { preview: '메모 첫 줄\n둘째 줄' }];
  expect(categoryPreview({ sections: [{ name: '후쿠오카' }, { name: '오사카' }], note: '무시', cards })).toBe('후쿠오카 · 오사카');
  expect(categoryPreview({ note: '라멘집 · 우동집', cards })).toBe('라멘집 · 우동집');
  expect(categoryPreview({ cards })).toBe('르템플 · 메모 첫 줄');
});

test('묶음 그림은 이름의 낱말로 고르고 맞는 낱말이 없으면 서류철이다', () => {
  expect(bundleEmoji('후쿠오카 여행')).toBe('✈️');
  expect(bundleEmoji('엄마 생일 선물')).toBe('🎁');
  expect(bundleEmoji('살 것')).toBe('🛍️');
  expect(bundleEmoji('2026 정리')).toBe('🗂️');
});
