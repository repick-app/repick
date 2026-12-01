/**
 * 때맞춰 꺼내기(features.dueSoon)에 쓰는 계산. 화면·저장소를 모른다.
 * 메모에 적힌 날짜(예약·마감·기간)를 읽어, 그날이 다가오면 그 메모를 먼저 꺼낸다(모델을 쓰지 않는다).
 */

const DAY = 86400000;
const WEEKDAYS = '일월화수목금토';

/** 그날의 0시(기기의 시간대) */
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
/** 두 날의 차이(일). 서머타임으로 하루가 23·25시간이어도 날 수로 센다. */
const daysBetween = (from: Date, to: Date) => Math.round((dayStart(to).getTime() - dayStart(from).getTime()) / DAY);

/** 있는 날짜인지(2월 30일 같은 것을 거른다) */
function dateOf(year: number, month: number, day: number): Date | null {
  const d = new Date(year, month - 1, day);
  return d.getFullYear() === year && d.getMonth() === month - 1 && d.getDate() === day ? d : null;
}

/** 해가 없는 ‘12월 5일’: 맡긴 해의 그날이다. 맡긴 날보다 석 달 넘게 앞이면 다음 해로 본다(12월에 적은 ‘1월 3일’). */
function nearYear(month: number, day: number, saved: Date): Date | null {
  const same = dateOf(saved.getFullYear(), month, day);
  if (same && daysBetween(saved, same) >= -92) return same;
  return dateOf(saved.getFullYear() + 1, month, day) ?? same;
}

/**
 * 글에 적힌 날짜들(0시). 읽는 것:
 * - 해가 있는 날짜: 2026-12-05 · 2026.12.5 · 2026/12/05 · 2026년 12월 5일
 * - 해가 없는 날짜: 12월 5일 · 12/5(앞이 숫자·글자와 붙지 않고, 뒤가 빈칸·문장 부호·‘까지’ 같은 말인 것)
 * - 맡긴 날에서 센 말: 내일 · 모레 · 이번 주 토요일 · 다음 주 금요일
 * ‘오늘’과 요일만 적은 말(‘토요일에’)은 읽지 않는다(날짜가 아닌 뜻으로 너무 자주 쓰인다).
 */
export function memoDates(text: string, savedAt: Date): Date[] {
  const found: Date[] = [];
  const add = (d: Date | null) => {
    if (d && !found.some((f) => f.getTime() === d.getTime())) found.push(d);
  };
  // 웹 주소 속의 숫자는 날짜로 읽지 않는다.
  let rest = text.replace(/https?:\/\/\S+/g, ' ');
  // 읽은 자리는 지워서 같은 글자를 두 번 읽지 않는다(‘2026.12.5’를 ‘12.5’로 다시 읽지 않게).
  const take = (pattern: RegExp, read: (m: RegExpExecArray) => Date | null) => {
    rest = rest.replace(pattern, (...args) => {
      add(read(args as unknown as RegExpExecArray));
      return ' ';
    });
  };
  take(/(?<!\d)(20\d{2})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})(?!\d)일?/g, (m) => dateOf(+m[1], +m[2], +m[3]));
  take(/(\d{1,2})월\s*(\d{1,2})일/g, (m) => nearYear(+m[1], +m[2], savedAt));
  take(/(?<![\d.\/가-힣A-Za-z])(\d{1,2})\/(\d{1,2})(?=$|[\s,)(~·]|까지|부터|에|은|는|도)/g, (m) => (+m[1] >= 1 && +m[1] <= 12 ? nearYear(+m[1], +m[2], savedAt) : null));
  take(/(이번|다음)\s*주\s*([일월화수목금토])요일/g, (m) => {
    // 한 주는 월요일에 시작한다.
    const monday = addDays(savedAt, -((savedAt.getDay() + 6) % 7));
    return addDays(monday, ((WEEKDAYS.indexOf(m[2]) + 6) % 7) + (m[1] === '다음' ? 7 : 0));
  });
  take(/(?<![가-힣])(내일|모레)(?![가-힣])|(?<![가-힣])(내일|모레)(?=까지|부터|은|는|에|도|이)/g, (m) =>
    addDays(savedAt, (m[1] ?? m[2]) === '내일' ? 1 : 2),
  );
  return found.sort((a, b) => a.getTime() - b.getTime());
}

/** 며칠 앞부터 꺼내는가(오늘 · 내일 · 모레 · 글피) */
export const DUE_DAYS = 3;

export type Due = { id: string; date: Date; inDays: number };

/**
 * 다가오는 날짜가 적힌 메모. 가까운 날부터, 메모마다 가장 가까운 날 하나만 고른다.
 * 지난 날짜와 DUE_DAYS보다 먼 날짜는 꺼내지 않는다.
 */
export function dueSoon(items: { id: string; text: string; savedAt: string }[], now: Date, days = DUE_DAYS): Due[] {
  const due: Due[] = [];
  for (const item of items) {
    const next = memoDates(item.text, new Date(item.savedAt))
      .map((date) => ({ id: item.id, date, inDays: daysBetween(now, date) }))
      .find((d) => d.inDays >= 0 && d.inDays <= days);
    if (next) due.push(next);
  }
  return due.sort((a, b) => a.inDays - b.inDays);
}

/** 그날을 부르는 말: 오늘 · 내일 · 모레 · 12월 4일(금) */
export function dueWord({ date, inDays }: Pick<Due, 'date' | 'inDays'>): string {
  if (inDays <= 0) return '오늘';
  if (inDays === 1) return '내일';
  if (inDays === 2) return '모레';
  return `${date.getMonth() + 1}월 ${date.getDate()}일(${WEEKDAYS[date.getDay()]})`;
}

/** 띠에 적는 한 줄: ‘내일이에요 · 르템플’ · ‘모레예요 · 온기’ · ‘12월 4일(금)이 다가와요 · 세리 외 1개’ */
export function dueLine(first: Pick<Due, 'date' | 'inDays'>, name: string, count: number): string {
  const word = dueWord(first);
  // ‘모레’는 받침이 없어 ‘예요’가 붙는다.
  const head = first.inDays > 2 ? `${word}이 다가와요` : word === '모레' ? '모레예요' : `${word}이에요`;
  return `${head} · ${name}${count > 1 ? ` 외 ${count - 1}개` : ''}`;
}
