/** 목적격 조사: 받침이 있으면 ‘을’, 없으면 ‘를’. 한글로 끝나지 않으면 ‘을(를)’로 둘 다 적는다. */
export function objectParticle(word: string) {
  const code = word.trim().charCodeAt(word.trim().length - 1) - 0xac00;
  if (!(code >= 0 && code < 11172)) return '을(를)';
  return code % 28 ? '을' : '를';
}
