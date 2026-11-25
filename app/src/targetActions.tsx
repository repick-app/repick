// [로컬 시연 전용 — 커밋 금지] 대상 바로가기(검색·지도·쇼핑)와 진행 상태(가고 싶어요 → 가 봤어요).
// 진행 상태는 서버 API가 없어 이 기기에만 저장한다(expo-secure-store).
import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import { features } from './features';
import { Chip } from './design';
import { colors, space, type } from './ui';

export type TargetType = 'place' | 'product' | 'content' | 'general' | 'other';
export type Progress = 'want' | 'done' | null;

const PROGRESS_LABEL: Record<TargetType, { want: string; done: string }> = {
  place: { want: '가고 싶어요', done: '가 봤어요' },
  product: { want: '사고 싶어요', done: '샀어요' },
  content: { want: '볼 거예요', done: '봤어요' },
  general: { want: '해 볼 거예요', done: '해 봤어요' },
  other: { want: '해 볼 거예요', done: '해 봤어요' },
};

export const progressLabel = (t: TargetType, p: Progress) => (p ? PROGRESS_LABEL[t][p] : null);

const key = (id: string) => `progress_${id.replace(/[^A-Za-z0-9._-]/g, '')}`;

export async function readProgress(id: string): Promise<Progress> {
  try {
    const v = await SecureStore.getItemAsync(key(id));
    return v === 'want' || v === 'done' ? v : null;
  } catch {
    return null;
  }
}

export async function writeProgress(id: string, p: Progress) {
  try {
    if (p) await SecureStore.setItemAsync(key(id), p);
    else await SecureStore.deleteItemAsync(key(id));
  } catch {
    // 기기 저장에 실패해도 화면 상태는 유지한다.
  }
}

/** 여러 대상의 진행 상태를 한꺼번에 읽는다(대상 탭 카드용). */
export function useProgressMap(ids: string[], reload = 0) {
  const [map, setMap] = useState<Record<string, Progress>>({});
  const joined = ids.join(',');
  useEffect(() => {
    let current = true;
    void Promise.all(ids.map(async (id) => [id, await readProgress(id)] as const)).then(
      (pairs) => current && setMap(Object.fromEntries(pairs)),
    );
    return () => {
      current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [joined, reload]);
  return map;
}

type Action = { label: string; url: string };

/** 종류에 맞는 바로가기. 장소는 주소가 있으면 주소로, 없으면 이름으로 지도에서 찾는다. */
function actionsFor(t: TargetType, name: string, address?: string | null): Action[] {
  const q = encodeURIComponent(name);
  const where = encodeURIComponent(address ? `${name} ${address}` : name);
  switch (t) {
    case 'place':
      return [
        { label: '네이버 지도', url: `https://map.naver.com/p/search/${where}` },
        { label: '카카오맵', url: `https://map.kakao.com/?q=${where}` },
        { label: '구글 지도', url: `https://www.google.com/maps/search/?api=1&query=${where}` },
      ];
    case 'product':
      return [
        { label: '네이버쇼핑', url: `https://search.shopping.naver.com/search/all?query=${q}` },
        { label: '쿠팡', url: `https://www.coupang.com/np/search?q=${q}` },
        { label: '최저가 검색', url: `https://www.google.com/search?tbm=shop&q=${q}` },
      ];
    case 'content':
      return [
        { label: '유튜브', url: `https://www.youtube.com/results?search_query=${q}` },
        { label: '웹 검색', url: `https://www.google.com/search?q=${q}` },
      ];
    default:
      return [{ label: '웹 검색', url: `https://www.google.com/search?q=${q}` }];
  }
}

/**
 * 대상 상세의 ‘바로 하기’ 줄: 진행 상태 두 칩 + 종류별 바로가기.
 * 이름이 확정되지 않았으면(이름 충돌·후보) 바로가기에 ‘이름 확인 전’이라고 알린다.
 */
export function TargetNextSteps({
  id,
  targetType,
  name,
  address,
  unsure,
}: {
  id: string;
  targetType: TargetType;
  name: string | null;
  address?: string | null;
  unsure?: boolean;
}) {
  const [progress, setProgress] = useState<Progress>(null);
  // 단순한 화면(features.simpleUi): 바로가기는 첫 번째만 보이고 나머지는 ‘다른 곳’을 눌러 편다.
  const [more, setMore] = useState(false);
  useEffect(() => {
    let current = true;
    void readProgress(id).then((p) => current && setProgress(p));
    return () => {
      current = false;
    };
  }, [id]);

  function choose(p: Exclude<Progress, null>) {
    const next = progress === p ? null : p;
    setProgress(next);
    void writeProgress(id, next);
  }

  const labels = PROGRESS_LABEL[targetType];
  // 장소는 위치 카드가 지도 바로가기를 이미 보여 주므로 진행 상태만 둔다.
  const actions = name && targetType !== 'place' ? actionsFor(targetType, name, address) : [];
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Chip
          compact
          label={labels.want}
          variant={progress === 'want' ? 'selected' : 'card'}
          onPress={() => choose('want')}
          accessibilityState={{ selected: progress === 'want' }}
        />
        <Chip
          compact
          icon="check-16"
          label={labels.done}
          variant={progress === 'done' ? 'selected' : 'card'}
          onPress={() => choose('done')}
          accessibilityState={{ selected: progress === 'done' }}
        />
      </View>
      {actions.length > 0 && (
        <>
          <Text style={[type.caption, styles.muted]}>
            {unsure ? '바로 찾아보기 · 이름 확인 전이라 결과가 다를 수 있어요' : '바로 찾아보기'}
          </Text>
          <View style={styles.row}>
            {(features.simpleUi && !more ? actions.slice(0, 1) : actions).map((a) => (
              <Chip
                key={a.label}
                compact
                variant="map"
                icon={targetType === 'place' ? 'pin-16' : 'spark-16'}
                label={a.label}
                onPress={() => void Linking.openURL(a.url)}
              />
            ))}
            {features.simpleUi && !more && actions.length > 1 && (
              <Chip compact variant="card" label={`다른 곳 ${actions.length - 1}`} onPress={() => setMore(true)} />
            )}
          </View>
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { gap: space.s8 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6 },
  muted: { color: colors.textMuted },
});
