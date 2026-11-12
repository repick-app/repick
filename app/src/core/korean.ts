/**
 * 낱말 뒤 조사: 받침이 있으면 withFinal(‘이’·‘은’), 없으면 without(‘가’·‘는’).
 * 한글이 아닌 글자로 끝나면 받침 없음으로 본다(숫자·영문은 읽는 법이 여러 가지다).
 */
export function josa(word: string, withFinal: string, without: string) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code < 11172 && code % 28 ? withFinal : without;
}

/** 목적격 조사: 받침이 있으면 ‘을’, 없으면 ‘를’. 한글로 끝나지 않으면 ‘을(를)’로 둘 다 적는다. */
export function objectParticle(word: string) {
  const w = word.trim();
  const code = w.charCodeAt(w.length - 1) - 0xac00;
  return code >= 0 && code < 11172 ? josa(w, '을', '를') : '을(를)';
}
