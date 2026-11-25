import { checkReply, checkSaid, type Room, roomLine } from './bundleRooms';

const room = (over: Partial<Room>): Room => ({
  materials: 3,
  total: 3,
  done: 0,
  kind: 'place',
  left: ['GU 미나 텐진점', '테츠나베', '다이치노 우동'],
  names: ['GU 미나 텐진점', '테츠나베', '다이치노 우동'],
  additions: 0,
  finished: false,
  ...over,
});

describe('roomLine', () => {
  it('아직 챙긴 것이 없으면 담긴 자료 이름을 보인다', () => {
    expect(roomLine(room({}))).toEqual({ text: 'GU 미나 텐진점 · 테츠나베 · 다이치노 우동', tone: 'plain' });
  });

  it('어디까지 챙겼고 다음은 무엇인지 말한다', () => {
    expect(roomLine(room({ done: 1, left: ['테츠나베', '다이치노 우동'] }))).toEqual({
      text: '3곳 중 1곳 가 봤어요. 다음은 테츠나베',
      tone: 'plain',
    });
  });

  it('넣을 만한 새 자료가 있으면 그 말이 먼저다', () => {
    expect(roomLine(room({ done: 1, additions: 2 }))).toEqual({ text: '넣을 만한 새 자료 2개가 있어요. 살펴보실래요?', tone: 'info' });
  });

  it('다 챙겼으면 끝내도 된다고 말한다', () => {
    expect(roomLine(room({ done: 3, left: [] }))).toEqual({ text: '3곳 모두 가 봤어요. 끝내셔도 돼요', tone: 'info' });
  });

  it('빈 방과 끝낸 방은 조용히 말한다', () => {
    expect(roomLine(room({ materials: 0, total: 0, left: [], names: [] })).tone).toBe('muted');
    expect(roomLine(room({ done: 2, finished: true, additions: 4 }))).toEqual({ text: '끝냈어요 · 3곳 중 2곳 가 봤어요', tone: 'muted' });
    expect(roomLine(room({ finished: true })).text).toBe('끝낸 묶음이에요');
  });

  it('이름을 모르면 자료 수를 말한다', () => {
    expect(roomLine(room({ names: [] })).text).toBe('자료 3개를 모아 두었어요');
  });
});

describe('checkSaid · checkReply', () => {
  it('챙기면 어디까지 왔는지와 다음 것을 말한다', () => {
    expect(checkSaid('테츠나베', '가 봤어요', true)).toBe('‘테츠나베’ 가 봤어요');
    expect(checkReply({ total: 3, done: 2, kind: 'place', checked: true, next: '다이치노 우동' })).toBe(
      '표시해 두었어요. 3곳 중 2곳 가 봤어요. 다음은 ‘다이치노 우동’ 어때요?',
    );
  });

  it('다 챙기면 끝내도 된다고 말한다', () => {
    expect(checkReply({ total: 3, done: 3, kind: 'place', checked: true })).toBe('표시해 두었어요. 3곳 모두 가 봤어요. 남은 것이 없으니 끝내셔도 돼요.');
  });

  it('표시를 풀면 다시 남겨 둔다', () => {
    expect(checkSaid('테츠나베', '가 봤어요', false)).toBe('‘테츠나베’ 아직이에요');
    expect(checkReply({ total: 3, done: 1, kind: 'place', checked: false })).toBe('다시 남겨 두었어요. 3곳 중 1곳 가 봤어요.');
    expect(checkReply({ total: 3, done: 0, kind: 'place', checked: false })).toBe('다시 남겨 두었어요.');
  });
});
