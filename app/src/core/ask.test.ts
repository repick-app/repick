import { type AskItem, findAsk, parseAsk } from './ask';

// 2026-11-25(수) 낮
const NOW = new Date(2026, 10, 25, 14, 0, 0);
const GROUPS = ['음식점', '카페·디저트', '술집·바', '패션'];
const at = (y: number, m: number, d: number) => new Date(y, m - 1, d, 12).toISOString();

const item = (id: string, over: Partial<AskItem> & { name: string; region?: string; kind2?: string }): AskItem => ({
  id,
  kind: over.kind ?? 'text',
  savedAt: over.savedAt ?? at(2026, 11, 24),
  kindGroups: over.kindGroups ?? [],
  fields: [
    { label: '이름', value: over.name },
    ...(over.kind2 ? [{ label: '종류', value: over.kind2 }] : []),
    ...(over.region ? [{ label: '지역', value: over.region }] : []),
    ...(over.fields ?? []),
  ],
});

const ITEMS: AskItem[] = [
  item('ramen', { name: '신신라멘', kind2: '라멘집', region: '일본 후쿠오카', kindGroups: ['음식점'] }),
  item('izakaya', { name: '하카타 잇소', kind2: '바·술집', region: '일본 후쿠오카 텐진', kindGroups: ['술집·바'] }),
  item('osaka', { name: '쿠쿠루', kind2: '타코야키 가게', region: '일본 오사카 도톤보리', kindGroups: ['음식점'] }),
  item('bar', { name: '르템플', kind2: '와인바', region: '서울 중구 을지로', kindGroups: ['술집·바'], savedAt: at(2026, 11, 17) }),
  item('bakery', { name: '온기', kind2: '소금빵 베이커리', region: '서울 마포구 연남동', kindGroups: ['카페·디저트'] }),
  item('jacket', { name: '글로니 레더 재킷', kind2: '레더 재킷', kind: 'link', kindGroups: ['패션'], savedAt: at(2026, 11, 10) }),
  item('gu', { name: 'GU 미나 텐진점', kind2: '의류 매장', region: '일본 후쿠오카 텐진', kind: 'image', savedAt: at(2026, 11, 13) }),
];

const find = (input: string) => findAsk(ITEMS, parseAsk(input, NOW, GROUPS), input).map((h) => h.id);

describe('parseAsk', () => {
  it('묻는 말과 꾸미는 말은 조건에서 뺀다', () => {
    expect(parseAsk('을지로 술집 어디였지?', NOW, GROUPS).understood).toEqual(['을지로', '종류 술집·바']);
  });

  it('때를 가리키는 말은 저장한 때로 읽는다(띄어 써도)', () => {
    expect(parseAsk('지난 주에 저장한 카페', NOW, GROUPS).understood).toEqual(['지난주 저장', '종류 카페·디저트']);
    expect(parseAsk('어제 적은 메모', NOW, GROUPS).understood).toEqual(['어제 저장', '메모']);
  });

  it('보관함에 없는 큰 종류는 말뜻으로 고르지 않는다', () => {
    expect(parseAsk('호텔', NOW, GROUPS).understood).toEqual(['호텔']);
  });

  it('물건 이름을 종류로 읽지 않는다', () => {
    expect(parseAsk('밥솥', NOW, GROUPS).understood).toEqual(['밥솥']);
  });
});

describe('findAsk', () => {
  it('낱말이 이름·종류·지역 어디에 있어도 찾는다', () => {
    expect(find('신신')).toEqual(['ramen']);
    expect(find('텐진')).toEqual(['izakaya', 'gu']);
  });

  it('여러 낱말은 모두 맞아야 한다', () => {
    expect(find('후쿠오카 라멘')).toEqual(['ramen']);
  });

  it('조사가 붙어도, 말뜻으로 종류를 골라 찾는다', () => {
    expect(find('후쿠오카에서 저녁 먹을 데')).toEqual(['ramen']);
    expect(find('오사카에서 먹을 곳')).toEqual(['osaka']);
    expect(find('을지로 술집 어디였지')).toEqual(['bar']);
    expect(find('연남동 빵집')).toEqual(['bakery']);
  });

  it('때와 형식으로 좁힌다', () => {
    expect(find('지난주 술집')).toEqual(['bar']);
    expect(find('재킷 링크')).toEqual(['jacket']);
    expect(find('어제 메모')).toEqual(['ramen', 'izakaya', 'osaka', 'bakery']);
    expect(find('사진')).toEqual(['gu']);
  });

  it('맞은 까닭을 조건 순서대로 적는다', () => {
    const [hit] = findAsk(ITEMS, parseAsk('후쿠오카에서 먹을 데', NOW, GROUPS), '후쿠오카에서 먹을 데');
    expect(hit.reasons).toEqual(['지역: 일본 후쿠오카', '종류: 음식점']);
  });

  it('한 글자나 조건이 없는 말로는 찾지 않는다', () => {
    expect(find('라')).toEqual([]);
    expect(find('어디였지')).toEqual([]);
  });
});
