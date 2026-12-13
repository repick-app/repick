import { findInText } from './textFind';

const cards = [
  { id: 'danbo', preview: 'Fukuoka Ramen Danbo Tenjin branch - tonkotsu ramen' },
  { id: 'link', preview: 'https://example.com/ramen', given: 'Fukuoka trip dinner list' },
  { id: 'udon', preview: '하카타역 지하 우동집 다이치노 우동' },
];

describe('findInText', () => {
  it('메모 글에 든 낱말을 대소문자 없이 찾는다', () => {
    expect(findInText(cards, 'fukuoka').map((c) => c.id)).toEqual(['danbo', 'link']);
  });

  it('맡긴 그대로의 글에서도 찾는다', () => {
    expect(findInText(cards, 'dinner').map((c) => c.id)).toEqual(['link']);
  });

  it('낱말이 여럿이면 모두 든 메모만 고른다', () => {
    expect(findInText(cards, 'Fukuoka  ramen').map((c) => c.id)).toEqual(['danbo', 'link']);
    expect(findInText(cards, 'fukuoka tonkotsu').map((c) => c.id)).toEqual(['danbo']);
    expect(findInText(cards, '다이치노 우동').map((c) => c.id)).toEqual(['udon']);
  });

  it('빈 말은 아무것도 찾지 않는다', () => {
    expect(findInText(cards, '   ')).toEqual([]);
  });
});
