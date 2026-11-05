/** ‘어제’, ‘3일 전’, ‘지난주’처럼 대략 말한다. */
export function relativeDay(iso: string, now = new Date()) {
  const day = (d: Date) => Math.floor((d.getTime() - d.getTimezoneOffset() * 60000) / 86400000);
  const days = day(now) - day(new Date(iso));
  if (days <= 0) return '오늘';
  if (days === 1) return '어제';
  if (days < 7) return `${days}일 전`;
  if (days < 14) return '지난주';
  if (days < 31) return `${Math.floor(days / 7)}주 전`;
  if (days < 62) return '지난달';
  return new Date(iso).toLocaleDateString();
}
