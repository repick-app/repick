import Ionicons from '@expo/vector-icons/Ionicons';
import { setStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { Linking, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import { copyText, mapLaunch, type MapInfo } from './core/naverMap';
import type { MapEvent, TargetMap } from './core/store';
import { colors } from './ui';

type Info = NonNullable<TargetMap['current']>;

const BADGE: Record<Info['kind'], { label: string; tone: 'info' | 'neutral' | 'warn' }> = {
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

function Badge({ kind }: { kind: Info['kind'] }) {
  const { label, tone } = BADGE[kind];
  return <Text style={[styles.badge, styles[tone]]}>{label}</Text>;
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
  const [failed, setFailed] = useState(false);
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
        <Ionicons name="globe-outline" size={14} color={colors.actionPrimary} />
        <Text style={styles.action}>웹 지도</Text>
      </Pressable>
      <Pressable style={styles.fallback} onPress={copy} accessibilityRole="button">
        <Ionicons name="copy-outline" size={14} color={colors.actionPrimary} />
        <Text style={styles.action}>{copied ? '복사했어요' : '이름·주소 복사'}</Text>
      </Pressable>
      {current && current.kind !== 'search_clue' && (
        <Pressable style={styles.fallback} onPress={edit} accessibilityRole="button">
          <Text style={styles.action}>지도 정보 수정</Text>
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

  return (
    <>
      {map.conflicts.length > 0 && (
        <View style={styles.notice}>
          <View style={styles.header}>
            <Ionicons name="alert-circle-outline" size={18} color={WARN_TEXT} />
            <Text style={styles.noticeTitle}>위치 정보가 서로 달라요</Text>
          </View>
          <Text style={styles.noticeBody}>확인하기 전까지 지금 위치를 그대로 써요.</Text>
        </View>
      )}
      <View style={styles.card}>
        <View style={styles.header}>
          <Ionicons name="location-outline" size={18} color={colors.textPrimary} />
          <Text style={styles.label}>{map.conflicts.length > 0 ? '지금 위치' : '위치'}</Text>
          {current && current.origin === 'user' && map.conflicts.length > 0 ? (
            <Text style={[styles.badge, styles.info]}>내가 넣음</Text>
          ) : (
            current && <Badge kind={current.kind} />
          )}
        </View>
        {current ? (
          <>
            <Text style={styles.place}>{placeLine(current)}</Text>
            <Text style={styles.caption}>{describe(current)}</Text>
            {map.conflicts.map((c) => (
              <View key={c.id} style={styles.conflict}>
                <Text style={styles.conflictTitle}>새로 찾은 근거 · {placeLine(c)}</Text>
                <Text style={styles.caption}>{conflictLine(c)}</Text>
                <View style={styles.buttons}>
                  <Pressable
                    style={[styles.button, styles.secondary, styles.half]}
                    onPress={() => decide(c.id, 'keep')}
                    disabled={deciding !== null}
                    accessibilityRole="button"
                  >
                    <Text style={styles.secondaryText}>지금 위치 유지</Text>
                  </Pressable>
                  <Pressable
                    style={[styles.button, styles.primary, styles.half]}
                    onPress={() => decide(c.id, 'apply')}
                    disabled={deciding !== null}
                    accessibilityRole="button"
                  >
                    <Text style={styles.primaryText}>새 위치로 바꾸기</Text>
                  </Pressable>
                </View>
              </View>
            ))}
            {decideFailed && <Text style={styles.failed}>반영하지 못했어요. 지금 위치는 그대로예요. 다시 시도해 주세요.</Text>}
            {map.conflicts.length > 0 && (
              <Text style={styles.caption}>
                ‘지금 위치 유지’를 고르면 같은 근거로 다시 묻지 않아요. 지도 정보만 바뀌고 자료 연결은 그대로예요.
              </Text>
            )}
            <Pressable
              style={[styles.button, current.kind === 'map_link' ? styles.primary : styles.secondary]}
              onPress={open}
              accessibilityRole="button"
            >
              <Text style={current.kind === 'map_link' ? styles.primaryText : styles.secondaryText}>
                {ACTION[current.kind]}
              </Text>
            </Pressable>
            {current.kind === 'search_clue' && (
              <Pressable onPress={edit} accessibilityRole="button">
                <Text style={styles.action}>정확한 장소를 알면 지도 정보 직접 추가</Text>
              </Pressable>
            )}
            {fallbacks}
          </>
        ) : (
          <>
            <Text style={styles.caption}>
              아직 위치 정보가 없어요.{usable ? ' 이름으로 검색할 수 있지만 검색 결과가 이 장소라는 뜻은 아니에요.' : ''}
            </Text>
            {usable && (
              <Pressable style={[styles.button, styles.secondary]} onPress={open} accessibilityRole="button">
                <Text style={styles.secondaryText}>지도에서 검색</Text>
              </Pressable>
            )}
            <Pressable onPress={edit} accessibilityRole="button">
              <Text style={styles.action}>지도 정보 직접 추가</Text>
            </Pressable>
            {usable && fallbacks}
          </>
        )}
      </View>
      <Modal visible={failed} transparent animationType="slide" onRequestClose={() => setFailed(false)}>
        <Pressable style={styles.scrim} onPress={() => setFailed(false)} accessibilityLabel="닫기" />
        {usable && (
          <View style={styles.sheet}>
            <Text style={styles.sheetTitle}>네이버 지도를 열지 못했어요</Text>
            <Text style={styles.caption}>앱이 없거나 열기가 취소됐을 수 있어요. 다른 방법으로 이어갈 수 있어요.</Text>
            <SheetRow icon="globe-outline" title="웹 지도에서 열기" body="브라우저에서 네이버 지도를 열어요" onPress={() => (setFailed(false), openWeb())} />
            <SheetRow icon="copy-outline" title="장소명·주소 복사" body={copyText(usable)} onPress={() => (setFailed(false), void copy())} />
            <SheetRow icon="refresh-outline" title="다시 시도" body="네이버 지도 앱으로 다시 열어요" onPress={open} />
            <Text style={styles.caption}>열지 못해도 저장한 자료와 위치 정보는 그대로예요.</Text>
          </View>
        )}
      </Modal>
    </>
  );
}

function SheetRow({
  icon,
  title,
  body,
  onPress,
}: {
  icon: 'globe-outline' | 'copy-outline' | 'refresh-outline';
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.sheetRow} onPress={onPress} accessibilityRole="button">
      <Ionicons name={icon} size={20} color={colors.actionPrimary} />
      <View style={styles.sheetText}>
        <Text style={styles.sheetRowTitle}>{title}</Text>
        <Text style={styles.caption}>{body}</Text>
      </View>
    </Pressable>
  );
}

const WARN_TEXT = colors.statusWarnText;

const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgPage, borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 14, gap: 8 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  label: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.textMuted },
  badge: { fontSize: 13, fontWeight: '500', borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  info: { color: colors.actionPrimary, backgroundColor: colors.statusInfoBg },
  neutral: { color: colors.statusNeutralText, backgroundColor: colors.statusNeutralBg },
  warn: { color: WARN_TEXT, backgroundColor: colors.statusWarnBg },
  place: { fontSize: 15, color: colors.textPrimary },
  caption: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  button: { height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primary: { backgroundColor: colors.actionPrimary },
  secondary: { backgroundColor: colors.bgPage, borderColor: colors.borderSubtle, borderWidth: 1 },
  primaryText: { fontSize: 15, fontWeight: '500', color: colors.textOnAction },
  secondaryText: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  half: { flex: 1, paddingHorizontal: 8 },
  buttons: { flexDirection: 'row', gap: 8 },
  action: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  fallbacks: { flexDirection: 'row', gap: 14, flexWrap: 'wrap' },
  fallback: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  failed: { fontSize: 12, color: colors.statusDangerText },
  notice: { backgroundColor: colors.statusWarnBg, borderRadius: 16, paddingHorizontal: 16, paddingVertical: 12, gap: 4 },
  noticeTitle: { fontSize: 15, fontWeight: '700', color: WARN_TEXT },
  noticeBody: { fontSize: 12, color: WARN_TEXT },
  conflict: { backgroundColor: colors.bgGround, borderRadius: 12, padding: 14, gap: 8 },
  conflictTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: colors.bgPage, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, gap: 12 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingVertical: 10 },
  sheetText: { flex: 1, gap: 2 },
  sheetRowTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
});
