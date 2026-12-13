import { knownIn } from './noteAware';

describe('knownIn', () => {
  const items = [
    { id: 'm1', name: '하카타 잇소', targetId: 't1' },
    { id: 'm2', name: '하카타 잇소', targetId: 't1' },
    { id: 'm3', name: '온기' },
    { id: 'm4', name: 'GU' },
    { id: 'm5', name: 'GU 미나 텐진점', targetId: 't5' },
    { id: 'm6', name: null },
  ];

  it('적은 글에 들어 있는 이름을 자료 수와 함께 찾는다(띄어쓰기는 가리지 않는다)', () => {
    expect(knownIn('후쿠오카 하카타잇소 다시 가기', items)).toEqual([{ id: 'm1', name: '하카타 잇소', count: 2, targetId: 't1' }]);
  });

  it('긴 이름부터 돌려준다', () => {
    expect(knownIn('온기 갔다가 gu 미나 텐진점', items).map((k) => k.name)).toEqual(['GU 미나 텐진점', '온기']);
  });

  it('짧은 영문 이름은 이름으로 보지 않는다', () => {
    expect(knownIn('gum 사기', items)).toEqual([]);
  });

  it('빈 글이면 아무것도 없다', () => {
    expect(knownIn('  ', items)).toEqual([]);
  });
});
