/**
 * 에이전트 말 통일(features.agentSay)에 쓰는 계산. 화면·저장소를 모른다.
 * 탭마다 달랐던 에이전트 말의 모양을 ‘굵은 한 문장 + 덧붙이는 말’ 하나로 맞춘다.
 */

/** 에이전트 말을 굵게 보일 첫 문장과 그 뒤에 덧붙이는 말로 나눈다. */
export function splitSay(text: string): { main: string; rest: string } {
  const all = text.trim();
  const end = all.indexOf('. ');
  return end < 0 ? { main: all, rest: '' } : { main: all.slice(0, end + 1), rest: all.slice(end + 2) };
}

/**
 * 카테고리 화면의 에이전트 말: 이 카테고리의 자료를 어떻게 나눠 두었는지.
 * view: 묶어 보는 기준(kind·region·source), sections: 그 안을 나눈 구획 수(나누지 않았으면 0이나 1)
 */
export function categorySay(name: string, count: number, view: string, sections: number): string {
  if (/없음$/.test(name)) {
    const what = view === 'region' ? '지역' : view === 'source' ? '출처' : '종류';
    // 종류는 사용자가 고치면 다음 정리에 반영된다(고친 것 배우기). 지역·출처가 없는 것은 원래 없는 자료일 수 있다.
    return view === 'kind'
      ? `${what}를 정하지 못한 자료 ${count}개예요. 자료에서 ${what}를 고쳐 주시면 다음 정리부터 따를게요.`
      : `${what}${view === 'region' ? '이' : '가'} 없는 자료 ${count}개예요.`;
  }
  if (sections >= 2) {
    return `‘${name}’ 자료 ${count}개를 ${view === 'kind' ? '지역 ' : ''}${sections}곳으로 나눠 두었어요.`;
  }
  return `‘${name}’ 자료 ${count}개를 모아 두었어요.`;
}
