import { canCheck, doneSplit, listText } from './libraryDone';

const card = (id: string, targetType?: string, targetId?: string) => ({ id, targetType, targetId });

describe('canCheck', () => {
  it('장소·상품·콘텐츠로 구분한 메모만 챙긴 표시를 한다', () => {
    expect(['place', 'product', 'content'].map((t) => canCheck(card('m', t)))).toEqual([true, true, true]);
    expect(canCheck(card('m', 'info'))).toBe(false);
    expect(canCheck(card('m'))).toBe(false);
  });
});

describe('doneSplit', () => {
  const cards = [card('m1', 'place', 't1'), card('m2', 'place'), card('m3', 'place', 't1'), card('m4', 'product')];

  it('남은 것과 챙긴 것으로 나누고 받은 순서를 지킨다', () => {
    const split = doneSplit(cards, (key) => key === 't1');
    expect(split.left.map((c) => c.id)).toEqual(['m2', 'm4']);
    expect(split.done.map((c) => c.id)).toEqual(['m1', 'm3']);
  });

  it('챙긴 것의 구획 이름은 그 메모들의 종류를 따른다', () => {
    expect(doneSplit(cards, (key) => key === 't1').past).toBe('가 본 곳');
    expect(doneSplit(cards, (key) => key === 'm4').past).toBe('산 것');
    expect(doneSplit(cards, () => true).past).toBe('해 본 것');
  });

  it('챙긴 것이 없으면 구획 이름도 없다', () => {
    expect(doneSplit(cards, () => false)).toEqual({ left: cards, done: [], past: '' });
  });
});

describe('listText', () => {
  it('모두 갈 곳이면 남은 것과 챙긴 것을 나눠 적는다', () => {
    const text = listText('후쿠오카', [card('m1', 'place'), card('m2', 'place')], [
      { name: '이치란', detail: '라멘집', done: true },
      { name: '신신라멘', done: false },
    ]);
    expect(text).toBe('후쿠오카 · 갈 곳 2곳\n☐ 신신라멘\n☑ 이치란 (라멘집)');
  });

  it('섞였으면 메모 목록으로 적고 같은 줄은 한 번만 적는다', () => {
    const text = listText('여행', [card('m1', 'place'), card('m2'), card('m3')], [
      { name: '이치란', done: true },
      { name: '준비물', detail: '글', done: false },
      { name: '준비물', detail: '글', done: false },
    ]);
    expect(text).toBe('여행 · 메모 2개\n· 이치란\n· 준비물 (글)');
  });
});
