import { noteToMaterial } from './quickNote';

describe('noteToMaterial', () => {
  it('빈 글은 저장하지 않는다', () => {
    expect(noteToMaterial('')).toBeNull();
    expect(noteToMaterial('  \n ')).toBeNull();
  });

  it('글만 있으면 글 자료다', () => {
    expect(noteToMaterial('  엄마 생신 선물은 스카프  ')).toEqual({ kind: 'text', text: '엄마 생신 선물은 스카프' });
  });

  it('웹 주소 하나뿐이면 링크 자료다', () => {
    expect(noteToMaterial(' https://example.com/a?b=1 ')).toEqual({ kind: 'link', url: 'https://example.com/a?b=1' });
  });

  it('웹 주소 하나에 짧은 한 줄이 붙으면 링크 자료에 메모로 붙인다', () => {
    expect(noteToMaterial('https://example.com/ramen  다음에   가 볼 곳')).toEqual({
      kind: 'link',
      url: 'https://example.com/ramen',
      memo: '다음에 가 볼 곳',
    });
    expect(noteToMaterial('후쿠오카 라멘 https://example.com/ramen')).toEqual({
      kind: 'link',
      url: 'https://example.com/ramen',
      memo: '후쿠오카 라멘',
    });
  });

  it('글이 길거나 여러 줄이면 글 자료로 두고 링크는 글에 남긴다', () => {
    const long = `https://example.com/a ${'가'.repeat(101)}`;
    expect(noteToMaterial(long)).toEqual({ kind: 'text', text: long });
    const lines = '회의 메모\n참고 https://example.com/a';
    expect(noteToMaterial(lines)).toEqual({ kind: 'text', text: lines });
  });

  it('웹 주소가 여럿이면 글 자료다', () => {
    const two = 'https://a.example.com https://b.example.com';
    expect(noteToMaterial(two)).toEqual({ kind: 'text', text: two });
  });

  it('http로 시작하지 않는 주소는 글로 둔다', () => {
    expect(noteToMaterial('example.com/a')).toEqual({ kind: 'text', text: 'example.com/a' });
  });
});
