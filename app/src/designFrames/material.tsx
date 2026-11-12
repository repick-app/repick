import EditOrganization from '../app/edit/[id]';
import MaterialDetail from '../app/material/[id]';
import type { Detail, Organization, Proposal } from '../core/store';
import type { Fixture } from '../fixture';
import type { Frame } from './index';

// G5 자료 상세·정리 정보 수정. 시안의 문구·데이터로 만든 자료(Detail)를 실제 화면이 그린다.
type Item = Organization['items'][number];
type Value = NonNullable<Organization['descriptiveTitle']>;
type Basis = Value['basis'];

const v = (key: string, value: string, basis: Basis = 'inferred', locationBased = false): Value => ({
  key,
  value,
  basis,
  locationBased,
  evidence: [],
});
const item = (id: string, over: Partial<Item>): Item => ({
  id,
  mentionNo: 1,
  status: 'identified',
  supplementNeeded: 'none',
  reason: '',
  attributes: [],
  classifications: [],
  clues: [],
  proposals: [],
  ...over,
});
const linked = (targetId: string, materialCount: number, over: Partial<NonNullable<Item['link']>> = {}): Item['link'] => ({
  state: 'linked',
  targetId,
  materialCount,
  candidateCount: 0,
  needsConfirmation: false,
  ...over,
});
const org = (over: Partial<Organization>): Organization => ({ keywords: [], classifications: [], items: [], proposals: [], ...over });
const server = (snapshot: Partial<Extract<Detail, { snapshot: unknown }>['snapshot']>, over: object = {}): Detail => ({
  source: 'server',
  processing: 'done',
  problem: null,
  hasLocation: false,
  snapshot: { kind: 'image', title: '', ...snapshot },
  ...over,
});
const proposal = (id: string, field: Proposal['field'], key: string, value: string): Proposal => ({
  id,
  field,
  key,
  value,
  basis: 'inferred',
  state: 'proposed',
  evidence: [],
});

const detail = () => <MaterialDetail />;
const edit = () => <EditOrganization />;
const at = (d: Detail, more: Fixture = {}): Fixture => ({ online: true, auth: 'signed_in', detail: d, ...more });

// N1·N2A·N3·N4·N5: 오름결 카페 · 책방 무사 두 항목
const cafe = (over: Partial<Item> = {}) =>
  item('i-cafe', {
    name: v('', '오름결 카페', 'original'),
    classifications: [v('kind', '카페'), v('region', '제주시', 'inferred', true)],
    attributes: [v('분위기', '오션뷰')],
    link: linked('t-cafe', 2),
    ...over,
  });
const bookshop = item('i-book', {
  mentionNo: 2,
  name: v('', '책방 무사', 'original'),
  classifications: [v('kind', '서점'), v('region', '서울 종로구')],
  link: linked('t-book', 1),
});
const travel = (items: Item[]) =>
  org({
    descriptiveTitle: v('', '제주 카페와 서울 서점 추천'),
    classifications: [v('kind', '카페'), v('kind', '서점'), v('topic', '여행')],
    keywords: [v('', '오션뷰'), v('', '독립서점')],
    items,
  });
const busan = cafe({ classifications: [v('kind', '카페'), v('region', '부산 해운대구', 'user')] });

export const material: Record<string, Frame> = {
  // D · 자료 상세 — 명확하게 정리됨
  '33:91': {
    fixture: at(
      server({
        organization: org({
          descriptiveTitle: v('', '나이키 에어 조던 1', 'original'),
          classifications: [v('kind', '신발'), v('kind', '운동화')],
          items: [item('i1', { name: v('', '나이키 에어 조던 1', 'original'), classifications: [v('kind', '신발')], link: linked('t1', 3) })],
        }),
      }),
    ),
    render: detail,
  },
  // E · 확인할 내용 있음
  '33:133': {
    fixture: at(
      server({
        organization: org({
          descriptiveTitle: v('', '가방과 신발 사진', 'user'),
          proposals: [proposal('p1', 'descriptive_title', '', '성수 편집숍의 가방과 신발')],
          items: [
            item('i1', {
              name: v('', '뉴발란스 530', 'original'),
              classifications: [v('kind', '신발')],
              link: linked('t1', 1, { reason: '자동 연결' }),
            }),
            item('i2', {
              mentionNo: 2,
              status: 'candidate',
              name: v('', '브랜드 미확인'),
              classifications: [v('kind', '가방')],
              link: { state: 'candidates', candidateCount: 2, needsConfirmation: false },
            }),
          ],
        }),
      }),
    ),
    render: detail,
  },
  // F · 처리 문제
  '33:190': {
    fixture: at(
      server(
        {
          kind: 'link',
          title: '제주 독립서점',
          url: 'https://jeju-bookshop.example.kr',
          organization: org({ descriptiveTitle: v('', '제주 독립서점 링크 (임시)') }),
        },
        { processing: 'problem', problem: { stage: 'A', errorClass: 'transient' } },
      ),
    ),
    render: detail,
  },
  // G · 대상 미확인 (안내 띠·촬영 위치 카드는 G6의 enrich.tsx가 그린다)
  '33:227': {
    fixture: at(
      server(
        {
          organization: org({
            items: [
              item('i1', {
                status: 'undeterminable',
                supplementNeeded: 'missing_clues',
                reason: '부족한 단서 · 생산자 이름, 빈티지',
                classifications: [v('kind', '와인'), v('kind', '레드')],
                attributes: [v('라벨 글자', '“Château …” 일부만 읽힘', 'original')],
              }),
            ],
          }),
        },
        { hasLocation: true, locationEnabled: false },
      ),
    ),
    render: detail,
  },
  // D10 · 대상 항목 줄의 ‘지도’ 바로가기
  '131:1462': {
    fixture: at(
      server({
        organization: org({
          items: [
            item('i1', {
              name: v('', '오름길 카페', 'original'),
              targetType: 'place',
              classifications: [v('kind', '장소')],
              link: linked('t1', 1, { mapKind: 'map_link' }),
            }),
            item('i2', { mentionNo: 2, name: v('', '한라봉 에이드', 'original'), classifications: [v('kind', '음료')] }),
          ],
        }),
      }),
    ),
    render: detail,
  },
  // B2 · 오프라인 자료 상세 (최근 본 사본)
  '120:1078': {
    fixture: at(
      {
        source: 'recent',
        snapshot: {
          kind: 'image',
          title: '',
          memo: '선물용으로 괜찮았음',
          organization: org({
            items: [
              item('i1', {
                name: v('', '샤토 벨몽 2015', 'original'),
                classifications: [v('kind', '와인'), v('kind', '레드'), v('region', '보르도')],
                attributes: [v('산 곳 후보', '성수동 ○○와인숍')],
              }),
            ],
          }),
        },
      },
      { online: false },
    ),
    render: detail,
  },
  // B7 · AI 사용 한도 소진 — 정리 대기
  '121:1084': { fixture: at(server({}, { processing: 'waiting_budget' })), render: detail },
  // N1 · 정리 정보 수정 진입 (복수 대상)
  '57:711': { fixture: at(server({ organization: travel([cafe(), bookshop]) })), render: detail },
  // N2A · 정리 정보 수정 (항목 탭)
  '57:787': {
    fixture: at(server({ organization: travel([cafe(), bookshop]) }), { edit: { tab: 'i-cafe' } }),
    render: edit,
  },
  // N3 · 저장 후 — 묶음 구성 유지 안내 (저장 알림은 수정 화면의 알림창이라 그리지 않는다)
  '58:714': {
    fixture: at(server({ organization: travel([busan, bookshop]) }), { bundleNotice: [{ id: 'b1', name: '제주 여행' }] }),
    render: detail,
  },
  // N4 · 다시 분석 후 — 내가 고친 값 보호와 새 제안
  '58:757': {
    fixture: at(
      server({
        organization: travel([{ ...busan, proposals: [proposal('p1', 'classification', 'region', '제주시')] }, bookshop]),
      }),
    ),
    render: detail,
  },
  // N5 · 저장 실패 — 입력 유지와 다시 시도
  '58:791': {
    fixture: at(server({ organization: travel([cafe(), bookshop]) }), {
      edit: {
        tab: 'i-cafe',
        failed: true,
        drafts: { 'i-cafe': { classes: [{ key: 'kind', value: '카페' }, { key: 'region', value: '부산 해운대구' }] } },
      },
    }),
    render: edit,
  },
};
