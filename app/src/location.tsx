import { setStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import { copyText, mapLaunch, type MapInfo } from './core/naverMap';
import type { MapEvent, TargetMap } from './core/store';
import { BottomSheet, Button, StatusBadge, type Tone } from './design';
import { features } from './features';
import { useFixture } from './fixture';
import { Icon } from './icons';
import { colors, radius, size, space, type } from './ui';

type Info = NonNullable<TargetMap['current']>;

const BADGE: Record<Info['kind'], { label: string; tone: Tone }> = {
  map_link: { label: '지도 링크 확인됨', tone: 'info' },
  coordinate: { label: '좌표 위치', tone: 'neutral' },
  search_clue: { label: '정확한 지점 모름', tone: 'warn' },
};

const ACTION: Record<Info['kind'], string> = {
  map_link: '네이버 지도에서 보기',
  coordinate: '지도에 위치 표시',
  search_clue: '지도에서 검색',
};

/** 카드 본문 한 줄: 주소 > 좌표(이름과 함께) > 이름·지역 > 링크 */
function placeLine(info: MapInfo) {
  if (info.address) return info.address;
  if (info.lat != null) return [info.placeName, `${info.lat}, ${info.lng}`].filter(Boolean).join(' · ');
  const named = [info.placeName, info.regionText].filter(Boolean).join(' · ');
  return named || (info.url ?? '');
}

/** 근거 설명: 어디서 왔고 무엇을 뜻하지 않는지 */
function describe(info: Info) {
  const mine = info.origin === 'user';
  switch (info.kind) {
    case 'map_link':
      return mine ? '내가 넣은 네이버 지도 링크예요.' : '원본 자료에 있던 네이버 지도 링크예요.';
    case 'coordinate':
      return `${mine ? '내가 넣은' : '자료에서 확인한'} 좌표예요. 지도에는 위치 표시만 나와요. 가게 상세 정보가 아니에요.`;
    default:
      if (info.address) {
        return `${mine ? '내가 넣은' : '원본에서 읽은'} 주소로 검색해요. 검색 결과가 이 장소라는 뜻은 아니에요.`;
      }
      return '이름과 지역만 알아요. 검색 결과가 이 장소라는 뜻은 아니에요.';
  }
}

/** 충돌한 새 근거 설명 */
function conflictLine(c: Info) {
  if (c.kind === 'map_link') return '새로 저장한 자료의 네이버 지도 링크예요. 이름이 같은 다른 지점일 수 있어요.';
  if (c.address) return '새로 저장한 자료의 주소예요. 이름이 같은 다른 지점일 수 있어요.';
  return '새로 찾은 위치 근거예요. 이름이 같은 다른 지점일 수 있어요.';
}

/**
 * 대상 상세의 위치 카드(장소 대상만): 근거 수준별로 지도 링크 열기·좌표 표시·지도 검색을 하고,
 * 웹 지도와 이름·주소 복사를 늘 대체 수단으로 둔다. 앱 열기에 실패하면 대체 시트를 띄운다.
 * 열기·검색·복사는 앱 이벤트로만 남긴다(위치 확인 완료가 아니다).
 */
export function LocationCard({
  targetId,
  targetName,
  map,
  onChange,
}: {
  targetId: string;
  targetName: string | null;
  map: TargetMap;
  onChange: (map: TargetMap) => void;
}) {
  const fixture = useFixture();
  const sheet = features.sheetSurface && !fixture;
  const [failed, setFailed] = useState(fixture?.mapOpenFailed ?? false);
  const [copied, setCopied] = useState(false);
  const [deciding, setDeciding] = useState<string | null>(null);
  const [decideFailed, setDecideFailed] = useState(false);
  if (map.targetType !== 'place') return null;
  const current = map.current;
  // 지도 정보가 아직 없어도 대상 이름으로 검색·웹 지도·복사는 늘 할 수 있다.
  const usable: MapInfo | null =
    current ??
    (targetName
      ? { kind: 'search_clue', placeName: targetName, url: null, lat: null, lng: null, address: null, regionText: null }
      : null);
  const edit = () => router.push({ pathname: '/map/[id]', params: { id: targetId } });
  const record = (action: MapEvent['action']) => void store.mapEvent({ targetId, action, kind: current?.kind ?? null });

  async function open() {
    if (!usable) return;
    setFailed(false);
    record(usable.kind === 'search_clue' ? 'search' : 'open_app');
    try {
      await Linking.openURL(mapLaunch(usable).app);
    } catch {
      // 앱이 없거나 열기가 막혔다. 저장한 위치 정보는 그대로다.
      record('open_failed');
      setFailed(true);
    }
  }

  function openWeb() {
    if (!usable) return;
    record('open_web');
    void Linking.openURL(mapLaunch(usable).web).catch(() => {});
  }

  async function copy() {
    if (!usable) return;
    record('copy');
    // 복사하지 못하면 ‘복사했어요’를 보이지 않는다(다시 누를 수 있다).
    if (await setStringAsync(copyText(usable)).catch(() => false)) setCopied(true);
  }

  const fallbacks = (
    <View style={styles.fallbacks}>
      <Pressable style={styles.fallback} onPress={openWeb} accessibilityRole="button">
        <Icon name="globe" color={colors.actionPrimary} size={size.icon14} />
        <Text style={[type.label, styles.action]}>웹 지도</Text>
      </Pressable>
      <Pressable style={styles.fallback} onPress={copy} accessibilityRole="button">
        <Icon name="copy" color={colors.actionPrimary} size={size.icon14} />
        <Text style={[type.label, styles.action]}>{copied ? '복사했어요' : '이름·주소 복사'}</Text>
      </Pressable>
      {current && current.kind !== 'search_clue' && (
        <Pressable style={styles.fallback} onPress={edit} accessibilityRole="button">
          <Text style={[type.label, styles.action]}>지도 정보 수정</Text>
        </Pressable>
      )}
    </View>
  );

  async function decide(mapId: string, decision: 'keep' | 'apply') {
    setDeciding(mapId);
    setDecideFailed(false);
    try {
      onChange(await store.decideMapConflict(targetId, mapId, decision));
    } catch {
      setDecideFailed(true);
    } finally {
      setDeciding(null);
    }
  }

  const conflicted = map.conflicts.length > 0;
  const badge =
    current && current.origin === 'user' && conflicted ? (
      <StatusBadge tone="info" label="내가 넣음" />
    ) : (
      current && <StatusBadge {...BADGE[current.kind]} />
    );

  return (
    <>
      {conflicted && (
        // P5 78:917
        <View style={styles.notice}>
          <View style={styles.header}>
            <Icon name="info" color={colors.statusWarnText} size={size.icon18} />
            <Text style={[type.bodyStrong, styles.warn, styles.flex]}>위치 정보가 서로 달라요</Text>
          </View>
          <Text style={[type.caption, styles.warn]}>확인하기 전까지 지금 위치를 그대로 써요.</Text>
        </View>
      )}
      <View style={[styles.card, sheet && styles.sheet, conflicted && styles.cardConflict]}>
        {conflicted ? (
          // P5 78:924: ‘지금 위치’ 아래 주소와 배지를 한 줄에 둔다.
          <Text style={[type.label, styles.muted]}>지금 위치</Text>
        ) : (
          <View style={styles.header}>
            <Icon name="pin" color={colors.textSecondary} size={size.icon18} />
            <Text style={[type.label, styles.muted, styles.flex]}>위치</Text>
            {badge}
          </View>
        )}
        {current ? (
          <>
            {conflicted ? (
              <View style={styles.placeRow}>
                <Text style={[type.body, styles.text, styles.flex]}>{placeLine(current)}</Text>
                {badge}
              </View>
            ) : (
              <Text style={[type.body, styles.text]}>{placeLine(current)}</Text>
            )}
            <Text style={[type.caption, styles.secondary]}>{describe(current)}</Text>
            {map.conflicts.map((c) => (
              <View key={c.id} style={styles.conflict}>
                <Text style={[type.bodyStrong, styles.text]}>새로 찾은 근거 · {placeLine(c)}</Text>
                <Text style={[type.caption, styles.secondary]}>{conflictLine(c)}</Text>
                <View style={styles.buttons}>
                  <Button
                    kind="secondary"
                    label="지금 위치 유지"
                    style={styles.half}
                    onPress={() => decide(c.id, 'keep')}
                    disabled={deciding !== null}
                  />
                  <Button
                    label="새 위치로 바꾸기"
                    style={styles.half}
                    onPress={() => decide(c.id, 'apply')}
                    disabled={deciding !== null}
                  />
                </View>
              </View>
            ))}
            {decideFailed && (
              <Text style={[type.caption, styles.danger]}>반영하지 못했어요. 지금 위치는 그대로예요. 다시 시도해 주세요.</Text>
            )}
            <Button kind={current.kind === 'map_link' ? 'primary' : 'secondary'} label={ACTION[current.kind]} onPress={open} />
            {current.kind === 'search_clue' && (
              <Pressable onPress={edit} accessibilityRole="button">
                <Text style={[type.label, styles.action]}>정확한 장소를 알면 지도 정보 직접 추가</Text>
              </Pressable>
            )}
            {fallbacks}
          </>
        ) : (
          <>
            <Text style={[type.caption, styles.secondary]}>
              아직 위치 정보가 없어요.{usable ? ' 이름으로 검색할 수 있지만 검색 결과가 이 장소라는 뜻은 아니에요.' : ''}
            </Text>
            {usable && <Button kind="secondary" label="지도에서 검색" onPress={open} />}
            <Pressable onPress={edit} accessibilityRole="button">
              <Text style={[type.label, styles.action]}>지도 정보 직접 추가</Text>
            </Pressable>
            {usable && fallbacks}
          </>
        )}
      </View>
      {current && conflicted && (
        <Text style={[type.caption, styles.muted]}>
          ‘지금 위치 유지’를 고르면 같은 근거로 다시 묻지 않아요. 지도 정보만 바뀌고 자료 연결은 그대로예요.
        </Text>
      )}
      {/* P3 77:1073 */}
      <BottomSheet
        visible={failed && usable !== null}
        onClose={() => setFailed(false)}
        title="네이버 지도를 열지 못했어요"
        variant="card"
        scrim={colors.scrimDim}
      >
        <Text style={[type.caption, styles.secondary]}>
          앱이 없거나 열기가 취소됐을 수 있어요. 다른 방법으로 이어갈 수 있어요.
        </Text>
        {usable && (
          <>
            <SheetRow icon="globe" title="웹 지도에서 열기" body="브라우저에서 네이버 지도를 열어요" onPress={() => (setFailed(false), openWeb())} />
            <SheetRow icon="copy" title="장소명·주소 복사" body={copyText(usable)} onPress={() => (setFailed(false), void copy())} />
            <SheetRow icon="retry" title="다시 시도" body="네이버 지도 앱으로 다시 열어요" onPress={open} />
          </>
        )}
        <Text style={[type.caption, styles.muted]}>열지 못해도 저장한 자료와 위치 정보는 그대로예요.</Text>
      </BottomSheet>
    </>
  );
}

function SheetRow({
  icon,
  title,
  body,
  onPress,
}: {
  icon: 'globe' | 'copy' | 'retry';
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.sheetRow} onPress={onPress} accessibilityRole="button">
      <Icon name={icon} color={colors.actionPrimary} size={size.icon22} />
      <View style={styles.sheetText}>
        <Text style={[type.body, styles.text]}>{title}</Text>
        <Text style={[type.caption, styles.secondary]}>{body}</Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  text: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  warn: { color: colors.statusWarnText },
  danger: { color: colors.statusDangerText },
  flex: { flex: 1 },
  // 종이 표면 통일(features.sheetSurface): 테두리 없는 흰 종이, 모서리 16. 디자인 확인 화면은 원래 모양이다.
  sheet: { backgroundColor: colors.bgPage, borderWidth: 0 },
  // P1 77:909
  card: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.targetCard,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s8,
  },
  cardConflict: { gap: space.s10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  placeRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  half: { flex: 1 },
  buttons: { flexDirection: 'row', gap: space.s8 },
  fallbacks: { flexDirection: 'row', gap: space.s14, flexWrap: 'wrap' },
  fallback: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  notice: { backgroundColor: colors.statusWarnBg, borderRadius: radius.card, padding: space.s14, gap: space.s6 },
  conflict: { backgroundColor: colors.bgPage, borderRadius: radius.control, padding: space.s14, gap: space.s6 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  sheetText: { flex: 1, gap: space.s2 },
});
