import { Fragment } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Targets from '../app/(tabs)/targets';
import MapEdit from '../app/map/[id]';
import Target from '../app/target/[id]';
import type { ServerMaterial, SharePage, TargetCard, TargetDetail, TargetList, TargetMap } from '../core/store';
import type { Fixture } from '../fixture';
import { LocationCard } from '../location';
import { colors, screenTop, space, type } from '../ui';
import { inTabs } from './home';
import type { Frame } from './index';

// G7 대상·지도(#120). 시안의 문구·데이터를 그대로 넣는다.
const noop = () => {};
const now = new Date().toISOString();
const on = (month: number, date: number) => new Date(2026, month - 1, date, 12).toISOString();

const card = (id: string, name: string, kind: string, materialCount: number, extra: Partial<TargetCard> = {}): TargetCard => ({
  id,
  name,
  kind,
  materialCount,
  nameConflict: false,
  lastLinkedAt: materialCount > 0 ? now : null,
  badge: materialCount > 0 ? null : 'no_materials',
  ...extra,
});

const KINDS = ['신발', '카페', '가방', '서점', '와인'].map((name, i) => ({ id: `k${i}`, name }));

// T2 66:813 · D6 130:1471
const list: TargetList = {
  targets: [
    card('t1', '나이키 에어 조던 1', '신발', 3),
    card('t2', '오름결 카페', '카페', 2, { lastLinkedAt: new Date(Date.now() - 86400000).toISOString() }),
    card('t3', '뉴발란스 530', '신발', 1, { lastLinkedAt: on(10, 30), badge: 'needs_confirmation' }),
    card('t4', '책방 무사', '서점', 1, { lastLinkedAt: on(10, 28) }),
  ],
  empty: [card('e1', '르메르 크루아상 백', '가방', 0, { memo: '엄마 생일 선물 후보' }), card('e2', '샤토 마고 2010', '와인', 0)],
  kinds: KINDS,
};

const field = (key: string, values: { value: string; materials: number; basis: 'original' | 'inferred' }[]) => ({
  key,
  conflict: false,
  values: values.map((v) => ({
    value: v.value,
    sources: Array.from({ length: v.materials }, (_, i) => ({ materialId: `m${i}`, itemId: `i${i}`, basis: v.basis })),
  })),
});
const kinds = (...names: string[]) => field('kind', names.map((value) => ({ value, materials: 1, basis: 'original' as const })));
const material = (id: string, kind: ServerMaterial['kind'], title: string, savedAt: string): ServerMaterial => ({
  id,
  kind,
  title,
  savedAt,
  hasThumbnail: false,
  processing: 'done',
});
const detail = (name: string, extra: Partial<TargetDetail>): TargetDetail => ({
  id: 'd1',
  name,
  targetType: 'place',
  names: field('이름', [{ value: name, materials: 2, basis: 'original' }]),
  kinds: kinds(),
  attributes: [],
  memo: null,
  materials: [],
  ...extra,
});

// 오름결 카페(P1·P3·P5)
const cafe = detail('오름결 카페', {
  kinds: kinds('카페', '제주시', '오션뷰'),
  memo: '일몰 시간 맞춰 가기',
  materials: [material('m1', 'link', '오름결 카페 소개 글', now), material('m2', 'image', '오션뷰 창가 사진', on(10, 20))],
});
const info = (extra: Partial<NonNullable<TargetMap['current']>>): NonNullable<TargetMap['current']> => ({
  id: 'map1',
  kind: 'map_link',
  url: 'https://naver.me/example',
  placeName: '오름결 카페',
  address: '제주 제주시 애월읍 애월해안로 ○○',
  origin: 'auto',
  evidence: 'map_url',
  createdAt: now,
  ...extra,
});
const linkMap: TargetMap = { targetType: 'place', current: info({}), conflicts: [] };

const detailFrame = (fixture: Fixture): Frame => ({ fixture: { share: false, targetMap: null, ...fixture }, render: () => <Target /> });

/** P2 77:950: 위치 카드 세 가지를 설명과 함께 늘어놓은 모음 프레임. 제목·설명만 여기서 그린다. */
function LocationCards() {
  const insets = useSafeAreaInsets();
  const maps: TargetMap[] = [
    linkMap,
    {
      targetType: 'place',
      current: info({ id: 'map2', kind: 'coordinate', url: null, address: null, lat: 33.46, lng: 126.31, evidence: null }),
      conflicts: [],
    },
    {
      targetType: 'place',
      current: info({ id: 'map3', kind: 'search_clue', url: null, address: null, regionText: '제주', evidence: 'name' }),
      conflicts: [],
    },
  ];
  return (
    <ScrollView style={styles.page} contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
      <Text style={[type.heading, { color: colors.textPrimary }]}>위치 카드 세 가지</Text>
      <Text style={[type.caption, { color: colors.textSecondary }]}>확보한 근거에 따라 버튼 문구와 표시가 달라요.</Text>
      {maps.map((m) => (
        <LocationCard key={m.current?.id} targetId="d1" targetName="오름결 카페" map={m} onChange={noop} />
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: colors.bgPage },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s24, gap: space.s12 },
});

const frames: Record<string, Frame> = {
  '66:813': { fixture: { targets: list }, render: () => inTabs('targets', <Targets />) },
  '66:900': {
    fixture: {
      targetQuery: '선물',
      targets: {
        targets: [
          card('s2', '딥디크 오 로즈', '향수', 2, { lastLinkedAt: on(10, 21), match: '대표 정보 일치 · 분류 ‘선물’' }),
        ],
        empty: [
          card('s1', '르메르 크루아상 백', '가방', 0, {
            memo: '엄마 생일 선물 후보',
            match: '남긴 정보 일치 · 메모 ‘엄마 생일 선물 후보’',
          }),
        ],
        kinds: KINDS,
      },
    },
    render: () => inTabs('targets', <Targets />),
  },
  '66:962': { fixture: { targets: { targets: [], empty: [], kinds: [] } }, render: () => inTabs('targets', <Targets />) },
  '130:1405': {
    fixture: {
      emptyOpen: true,
      targets: {
        targets: [
          card('t3', '뉴발란스 530', '신발', 1, { lastLinkedAt: on(10, 24) }),
          card('t4', '책방 무사', '서점', 1, { lastLinkedAt: on(10, 18) }),
        ],
        empty: [card('e1', '오름길 카페', '카페', 0, { memo: '창가 자리' }), card('e2', '샤토 마고 2010', '와인', 0)],
        kinds: [],
      },
    },
    render: () => inTabs('targets', <Targets />),
  },
  '130:1471': { fixture: { targets: list, sortSheet: true }, render: () => inTabs('targets', <Targets />) },
  '34:258': detailFrame({
    target: detail('나이키 에어 조던 1', {
      targetType: 'product',
      kinds: kinds('신발', '운동화'),
      attributes: [field('색상', [{ value: '시카고 (흰·빨강·검정)', materials: 1, basis: 'inferred' }])],
      memo: '다음 달 세일 때 다시 보기',
      materials: [
        material('m1', 'image', '신발 · 나이키 에어 조던 1', now),
        material('m2', 'image', '매장 진열 사진', on(10, 20)),
        material('m3', 'link', '쇼핑몰 상품 링크', on(10, 12)),
      ],
    }),
  }),
  '131:1370': detailFrame({
    target: detail('책방 무사', {
      kinds: kinds('서점'),
      materials: [material('m1', 'link', '책방 무사 소개 글', on(11, 5))],
    }),
    // 공유 줄은 바뀐 내용·공개 보류 수만 읽는다.
    share: { changes: [{ kind: 'added' }, { kind: 'memo' }], held: [{}] } as unknown as SharePage,
    targetMap: { targetType: 'place', current: info({ placeName: '책방 무사', address: '서울 성동구 ○○로 12' }), conflicts: [] },
  }),
  '34:322': detailFrame({
    target: detail('르메르 크루아상 백', {
      targetType: 'product',
      names: field('이름', []),
      kinds: kinds('가방'),
      memo: '엄마 생일 선물 후보',
    }),
  }),
  '77:898': detailFrame({ target: cafe, targetMap: linkMap }),
  '77:950': { fixture: {}, render: () => <LocationCards /> },
  '77:1023': detailFrame({ target: cafe, targetMap: linkMap, mapOpenFailed: true }),
  '77:1099': {
    fixture: {
      target: cafe,
      targetMap: {
        targetType: 'place',
        current: info({ kind: 'search_clue', url: null, origin: 'user', evidence: null }),
        conflicts: [],
      },
    },
    render: () => <MapEdit />,
  },
  '78:911': detailFrame({
    target: cafe,
    targetMap: {
      targetType: 'place',
      current: info({ kind: 'search_clue', url: null, origin: 'user', evidence: null }),
      conflicts: [info({ id: 'map9', kind: 'search_clue', url: null, address: '제주 서귀포시 안덕면 ○○', evidence: 'address' })],
    },
  }),
};

// 프레임을 바꿔 열어도 같은 화면 컴포넌트가 이전 프레임의 상태(열린 시트 등)를 이어 갖지 않게 프레임마다 새로 그린다.
export const targets: Record<string, Frame> = Object.fromEntries(
  Object.entries(frames).map(([id, f]) => [id, { ...f, render: () => <Fragment key={id}>{f.render()}</Fragment> }]),
);
