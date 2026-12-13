/**
 * 말하듯 바로 찾기(features.askFind): 적는 동안 기기에 있는 자료 목록과 정리 값에서 바로 찾는다(모델을 쓰지 않는 규칙).
 * ‘후쿠오카에서 저녁 먹을 데’ → 지역 후쿠오카 + 종류 음식점, ‘어제 적은 메모’ → 어제 저장 + 글 자료처럼 말뜻을 풀어 조건으로 바꾼다.
 * 화면·저장소를 모른다. 원문·메모 본문까지 찾는 일은 서버 찾기가 한다(검색을 눌렀을 때).
 */

export type AskKind = 'text' | 'link' | 'image';

/** 찾을 자료 한 건: 이름표가 붙은 글(이름·종류·주제·지역·출처·묶음)과 큰 종류 */
export type AskItem = {
  id: string;
  kind: AskKind;
  savedAt: string;
  fields: { label: string; value: string }[];
  /** 큰 종류(음식점·카페·디저트 …) */
  kindGroups: string[];
};

type Condition =
  | { type: 'time'; from: number; to: number; label: string }
  | { type: 'term'; words: string[]; kindGroup?: string; material?: AskKind };

export type Ask = {
  /** 모두 맞아야 하는 조건. 없으면 찾지 않는다. */
  conditions: Condition[];
  /** 어떻게 알아들었는지(화면에 보인다): ‘후쿠오카’ · ‘종류 음식점’ · ‘어제 저장’ */
  understood: string[];
};

export type AskHit = { id: string; reasons: string[] };

// 말뜻이 큰 종류를 가리키는 낱말. 낱말 전체가 같을 때만 본다(‘밥솥’·‘책상’ 같은 물건 이름을 종류로 읽지 않게).
// 그 큰 종류가 내 보관함의 목록에 있을 때만 쓴다.
const CONCEPTS: [RegExp, string][] = [
  [/^(먹을|먹은|먹었던|먹고|맛집|밥|밥집|식당|음식|음식점|저녁|점심|식사)$/, '음식점'],
  [/^(마실|마신|술|술집|한잔|바|펍|이자카야)$/, '술집·바'],
  [/^(카페|커피|디저트|빵|빵집|베이커리|케이크)$/, '카페·디저트'],
  [/^(숙소|호텔|묵을|숙박)$/, '숙소'],
  [/^(관광|관광지|명소|구경|볼거리)$/, '관광·명소'],
  [/^(쇼핑|매장|가게)$/, '매장·쇼핑'],
  [/^(옷|패션|입을)$/, '패션'],
  [/^(화장품|뷰티)$/, '뷰티'],
  [/^(책|읽을)$/, '책·글'],
  [/^(영상|유튜브|음악)$/, '영상·음악'],
  [/^(행사|공연|전시|축제)$/, '행사·공연'],
];

// 자료의 형식을 가리키는 낱말
const MATERIALS: [RegExp, AskKind, string][] = [
  [/^(메모|적은|쓴|글)$/, 'text', '메모'],
  [/^(링크|주소|사이트)$/, 'link', '링크'],
  [/^(사진|캡처|스크린샷|스샷|이미지|찍은)$/, 'image', '사진'],
];

// 찾는 데 쓰지 않는 말(묻는 말·꾸미는 말)
const FILLERS = new Set([
  '어디', '어디였지', '어디지', '어디더라', '어디였더라', '뭐', '뭐였지', '뭐지', '뭐더라', '뭐였더라', '뭐가',
  '저장', '저장한', '저장했던', '저장해둔', '저장해', '맡긴', '맡겨둔', '곳', '데', '거', '것', '그', '그때', '내가', '좀',
  '찾아줘', '찾아', '보여줘', '알려줘', '있었지', '있나', '있어', '있지', '중에', '관련', '본', '봤던', '갈', '가볼', '갈만한', '할', '만한',
]);

// 낱말 끝에서 떼어 보는 조사(긴 것부터). 뗀 말이 두 글자 이상일 때만 쓴다.
const PARTICLES = ['에서는', '에서도', '에서', '에게', '으로', '이랑', '에는', '에도', '에', '의', '을', '를', '은', '는', '이', '가', '로', '랑', '도', '만'];

const DAY = 86400000;
const dayStart = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();

/** 때를 가리키는 낱말 → [부터, 까지) 와 보일 말 */
function timeOf(word: string, now: Date): { from: number; to: number; label: string } | null {
  const today = dayStart(now);
  // 한 주는 월요일에 시작한다.
  const monday = today - ((now.getDay() + 6) % 7) * DAY;
  const month = (offset: number) => new Date(now.getFullYear(), now.getMonth() + offset, 1).getTime();
  switch (word) {
    case '오늘':
      return { from: today, to: today + DAY, label: '오늘 저장' };
    case '어제':
      return { from: today - DAY, to: today, label: '어제 저장' };
    case '그제':
    case '그저께':
      return { from: today - 2 * DAY, to: today - DAY, label: '그저께 저장' };
    case '이번주':
      return { from: monday, to: today + DAY, label: '이번 주 저장' };
    case '지난주':
    case '저번주':
      return { from: monday - 7 * DAY, to: monday, label: '지난주 저장' };
    case '이번달':
      return { from: month(0), to: today + DAY, label: '이번 달 저장' };
    case '지난달':
    case '저번달':
      return { from: month(-1), to: month(0), label: '지난달 저장' };
    case '최근':
    case '요즘':
    case '요새':
      return { from: today - 6 * DAY, to: today + DAY, label: '최근 7일 저장' };
    default:
      return null;
  }
}

/** 낱말과, 끝의 조사를 뗀 말(두 글자 이상일 때) */
function variants(word: string): string[] {
  const out = [word];
  for (const p of PARTICLES) {
    if (word.endsWith(p) && word.length - p.length >= 2) {
      out.push(word.slice(0, -p.length));
      break;
    }
  }
  return out;
}

/** 적은 글을 조건으로 푼다. kindGroups: 내 보관함의 큰 종류 목록(없으면 말뜻으로 종류를 고르지 않는다) */
export function parseAsk(input: string, now: Date, kindGroups: string[]): Ask {
  const text = input
    .toLowerCase()
    .replace(/[?!.,~]/g, ' ')
    // 띄어 쓴 때 말을 한 낱말로 붙인다(이번 주 → 이번주).
    .replace(/(이번|지난|저번)\s+(주|달)/g, '$1$2');
  const conditions: Condition[] = [];
  const understood: string[] = [];
  for (const raw of text.split(/\s+/).filter(Boolean)) {
    const words = variants(raw);
    const time = words.map((w) => timeOf(w, now)).find(Boolean);
    if (time) {
      conditions.push({ type: 'time', ...time });
      understood.push(time.label);
      continue;
    }
    if (words.some((w) => FILLERS.has(w))) continue;
    const material = MATERIALS.find(([re]) => words.some((w) => re.test(w)));
    const concept = CONCEPTS.find(([re, group]) => kindGroups.includes(group) && words.some((w) => re.test(w)));
    conditions.push({ type: 'term', words, kindGroup: concept?.[1], material: material?.[1] });
    // 보일 말: 두 글자 넘는 조사(에서·으로)는 떼고 보인다. 한 글자 조사는 낱말의 끝 글자일 수 있어(을지로) 그대로 둔다.
    const shown = words.length > 1 && raw.length - words[1].length >= 2 ? words[1] : raw;
    understood.push(concept ? `종류 ${concept[1]}` : material ? material[2] : shown);
  }
  return { conditions, understood: [...new Set(understood)] };
}

/** 한 글자만 적었을 때는 찾지 않는다(너무 많이 맞는다). */
const MIN_LENGTH = 2;

/**
 * 조건에 모두 맞는 자료와 맞은 까닭. 받은 순서(최근 저장순)를 지킨다.
 * 낱말 조건은 이름표 붙은 글에 들어 있거나, 말뜻의 큰 종류·자료 형식이 맞으면 맞은 것으로 본다.
 */
export function findAsk(items: AskItem[], ask: Ask, input: string): AskHit[] {
  if (input.trim().length < MIN_LENGTH || !ask.conditions.length) return [];
  const hits: AskHit[] = [];
  for (const item of items) {
    const reasons: string[] = [];
    const saved = Date.parse(item.savedAt);
    const ok = ask.conditions.every((c) => {
      if (c.type === 'time') {
        if (saved < c.from || saved >= c.to) return false;
        reasons.push(c.label);
        return true;
      }
      // 말뜻(큰 종류·형식)이 먼저다: ‘먹을’이 글에 없어도 음식점이면 맞는다.
      if (c.kindGroup && item.kindGroups.includes(c.kindGroup)) {
        reasons.push(`종류: ${c.kindGroup}`);
        return true;
      }
      const field = item.fields.find((f) => c.words.some((w) => f.value.toLowerCase().includes(w)));
      if (field) {
        reasons.push(`${field.label}: ${field.value}`);
        return true;
      }
      if (c.material && item.kind === c.material) {
        reasons.push(c.material === 'text' ? '메모' : c.material === 'link' ? '링크' : '사진');
        return true;
      }
      return false;
    });
    if (ok) hits.push({ id: item.id, reasons: [...new Set(reasons)] });
  }
  return hits;
}
