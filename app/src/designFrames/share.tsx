import TargetShare from '../app/target-share/[id]';
import type { ServerMaterial, ShareContent, ShareEntry, ShareOption, ShareOptions, SharePage, SharePreview } from '../core/store';
import type { Fixture } from '../fixture';
import type { Frame } from './index';

// G9 대상 공유(#122). 시안의 문구·데이터를 그대로 넣는다.
const now = new Date().toISOString();
const on = (month: number, date: number) => new Date(2026, month - 1, date, 12).toISOString();
// 시안의 사진 자리는 bg/wallpaper 상자다. 투명한 1×1 사진을 넣어 그 바탕만 보이게 한다.
const blank = { uri: 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=' };
const url = 'https://repick.app/s/7Kq2';

const material = (id: string, kind: ServerMaterial['kind'], title: string, savedAt: string): ServerMaterial => ({
  id,
  kind,
  title,
  savedAt,
  hasThumbnail: false,
  processing: 'done',
});
const option = (m: ServerMaterial, extra: Partial<ShareOption> = {}): ShareOption => ({
  material: m,
  selectable: true,
  excluded: false,
  alsoShows: [],
  ...extra,
});
const entry = (id: string, materialId: string, kind: ShareEntry['kind'], extra: Partial<ShareEntry> = {}): ShareEntry => ({
  id,
  materialId,
  kind,
  linkFailed: false,
  hasImage: kind === 'image',
  camera: false,
  ...(kind === 'image' ? { image: blank } : {}),
  ...extra,
});
const content = (targetName: string, kinds: string[], entries: ShareEntry[], extra: Partial<ShareContent> = {}): ShareContent => ({
  targetName,
  kinds,
  includeAi: false,
  includeMemo: false,
  includeMap: false,
  entries,
  ...extra,
});

// 나이키 에어 조던 1(S1~S7)
const youtube = material('m1', 'image', '유튜브 캡처', now);
const store = material('m2', 'image', '매장 진열 사진', on(10, 20));
const mall = material('m3', 'link', '쇼핑몰 상품 링크', on(10, 12));
const resell = material('m4', 'image', '리셀 앱 캡처', now);
const shoes: ShareOptions = {
  targetName: '나이키 에어 조던 1',
  memo: '다음 달 세일 때 다시 보기',
  map: null,
  materials: [option(youtube), option(store, { alsoShows: ['가방'] }), option(mall), option(resell, { selectable: false })],
};
const youtubeEntry = entry('e1', 'm1', 'image', { url: 'https://youtu.be/7Kq2' });
const storeEntry = entry('e2', 'm2', 'image', { camera: true });
const created: SharePage = {
  url,
  createdAt: on(10, 25),
  updatedAt: on(10, 25),
  content: content('나이키 에어 조던 1', ['신발'], [youtubeEntry, storeEntry]),
  held: [],
  changes: [],
  mapHidden: false,
};
// S4: 매장 진열 사진은 확인이 필요해 공개 보류, 쇼핑몰 링크를 새로 연결하고 메모를 고쳤다.
const managed: SharePage = {
  url,
  createdAt: on(10, 25),
  updatedAt: on(10, 31),
  content: content('나이키 에어 조던 1', ['신발'], [youtubeEntry]),
  held: [storeEntry],
  changes: [{ kind: 'added', materialId: 'm3' }, { kind: 'memo' }],
  mapHidden: false,
};
const preview: SharePreview = {
  content: content('나이키 에어 조던 1', ['신발'], [youtubeEntry, storeEntry]),
  fingerprint: 'f',
  warnings: [{ materialId: 'm2', alsoShows: ['가방'] }],
};
// S5: 매장 진열 사진은 연결을 확인했고, 리셀 앱 캡처를 새로 연결했다.
const refreshing: SharePage = {
  ...managed,
  changes: [
    { kind: 'released', materialId: 'm2' },
    { kind: 'added', materialId: 'm3' },
    { kind: 'added', materialId: 'm4' },
    { kind: 'memo' },
  ],
};
const refreshOptions: ShareOptions = { ...shoes, materials: shoes.materials.map((o) => ({ ...o, selectable: true })) };
const refreshPreview: SharePreview = {
  ...preview,
  content: content('나이키 에어 조던 1', ['신발'], [
    youtubeEntry,
    storeEntry,
    entry('e3', 'm3', 'link', { linkTitle: '쇼핑몰 상품 링크', url: 'https://shop.example/aj1', linkFailed: true }),
  ]),
};

// 오름결 카페(P6·P7)
const cafeMap: NonNullable<ShareOptions['map']> = {
  id: 'map1',
  kind: 'map_link',
  url: 'https://naver.me/cafe',
  placeName: '오름결 카페',
  address: '제주 제주시 애월읍 애월해안로 ○○',
};
const cafe: ShareOptions = {
  targetName: '오름결 카페',
  memo: '일몰 시간 맞춰 가기',
  map: cafeMap,
  materials: [option(material('c1', 'link', '오름결 카페 소개 글', now)), option(material('c2', 'image', '오션뷰 창가 사진', on(10, 20)))],
};
const cafePage: SharePage = {
  url: 'https://repick.app/s/9Fm1',
  createdAt: on(10, 25),
  updatedAt: on(11, 1),
  content: content('오름결 카페', ['카페'], [
    entry('f1', 'c1', 'link', { linkTitle: '오름결 카페 소개 글', url: 'https://blog.example/cafe' }),
    entry('f2', 'c2', 'image', { camera: true }),
  ]),
  held: [],
  changes: [{ kind: 'map' }],
  mapHidden: true,
};

const frame = (fixture: Fixture): Frame => ({ fixture, render: () => <TargetShare /> });

export const share: Record<string, Frame> = {
  // S1 69:877
  '69:877': frame({ share: false, shareFlow: { options: shoes, selected: ['m1', 'm2'] } }),
  // S2 69:940
  '69:940': frame({ share: false, shareFlow: { options: shoes, step: 'preview', preview, selected: ['m1', 'm2'] } }),
  // S3 69:971
  '69:971': frame({ share: created, shareFlow: { options: shoes, step: 'done' } }),
  // S4 70:883
  '70:883': frame({ share: managed, shareFlow: { options: shoes } }),
  // S5 70:932
  '70:932': frame({
    share: refreshing,
    shareFlow: { options: refreshOptions, step: 'refresh', preview: refreshPreview, selected: ['m1', 'm2', 'm3'] },
  }),
  // S6 70:981
  '70:981': frame({ share: managed, shareFlow: { options: shoes, ending: 'open' } }),
  // S7 70:1042은 세 실패 띠를 모은 프레임이다. 각 상태를 따로 올려 띠 부분을 비교한다.
  '70:1042': frame({ share: false, shareFlow: { options: shoes, step: 'preview', preview, selected: ['m1', 'm2'], failure: 'create' } }),
  '70:1042-refresh': frame({
    share: refreshing,
    shareFlow: { options: refreshOptions, step: 'refresh', preview: refreshPreview, selected: ['m1', 'm2', 'm3'], failure: 'refresh' },
  }),
  '70:1042-end': frame({ share: managed, shareFlow: { options: shoes, ending: 'failed' } }),
  // P6 78:939
  '78:939': frame({ share: false, shareFlow: { options: cafe, selected: ['c1', 'c2'], include: { map: true } } }),
  // P7 78:979
  '78:979': frame({ share: cafePage, shareFlow: { options: cafe } }),
};
