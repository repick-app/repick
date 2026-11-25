import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { SharePage, TargetDetail, TargetMap } from '../../core/store';
import { LocationCard } from '../../location';
import { MaterialCard, serverCard } from '../../materials';
import { DeleteConfirm } from '../../deletion';
import { BottomSheet, Button, StatusBadge } from '../../design';
import { useFixture } from '../../fixture';
import { features } from '../../features';
import { Icon } from '../../icons';
import { BASIS } from '../../organization';
import { TargetNextSteps } from '../../targetActions';
import { colors, radius, screenTop, size, space, type } from '../../ui';

type Field = TargetDetail['names'];

/** 출처 한 줄: ‘자료 2개 · 원본에서 읽음’ */
function sourceLine(sources: Field['values'][number]['sources']) {
  const materials = new Set(sources.map((s) => s.materialId)).size;
  const bases = [...new Set(sources.map((s) => BASIS[s.basis]))].join('·');
  return `자료 ${materials}개 · ${bases}`;
}

/** 대표 정보 한 칸. 값이 서로 다르면 확정하지 않고 모두 보여 준다. */
function Row({ label, field }: { label: string; field: Field }) {
  if (field.values.length === 0) return null;
  return (
    <View style={styles.infoRow}>
      <Text style={[type.caption, styles.infoLabel]}>{label}</Text>
      <View style={styles.infoValues}>
        {field.values.map((v) => (
          <View key={v.value} style={styles.infoValues}>
            <Text style={[type.body, styles.text]}>{v.value}</Text>
            <Text style={[type.caption, styles.muted]}>{sourceLine(v.sources)}</Text>
          </View>
        ))}
        {field.conflict && <StatusBadge tone="warn" label="값이 서로 달라 확정하지 않았어요" />}
      </View>
    </View>
  );
}

/** 대상 상세: 대표 정보와 출처, 연결 자료 목록, 내가 직접 남긴 메모 */
export default function Target() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  // 디자인 확인 화면은 고정 데이터로 그리고 저장소를 읽지 않는다.
  const fixture = useFixture();
  const [target, setTarget] = useState<TargetDetail | 'unavailable' | null>(fixture?.target ?? null);
  const [editing, setEditing] = useState(false);
  const [memo, setMemo] = useState('');
  const [saveFailed, setSaveFailed] = useState(false);
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );

  useEffect(() => {
    if (fixture) return;
    let current = true;
    void store.target(id).then((t) => current && setTarget(t));
    return () => {
      current = false;
    };
  }, [id, fixture]);

  // 공유 진입: 활성 공유가 있으면 ‘공유 관리’, 없으면 ‘공유 페이지 만들기’. 공유 화면에서 돌아올 때 다시 읽는다.
  const [share, setShare] = useState<SharePage | false | null>(fixture?.share ?? null);
  const sharing = share === null ? null : share !== false;
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let current = true;
      void store.shareStatus(id).then((s) => current && setShare(s === 'unavailable' ? null : (s.page ?? false)));
      return () => {
        current = false;
      };
    }, [id, fixture]),
  );

  // 위치 카드(장소 대상만). 지도 정보 직접 추가·수정에서 돌아올 때 다시 읽는다. 못 읽으면 카드를 숨긴다.
  const [map, setMap] = useState<TargetMap | null>(fixture?.targetMap ?? null);
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let current = true;
      void store.targetMap(id).then((m) => current && setMap(m === 'unavailable' ? null : m));
      return () => {
        current = false;
      };
    }, [id, fixture]),
  );

  // 대상 삭제 확인 시트(C4 124:1246)
  const [deleting, setDeleting] = useState(fixture?.targetDelete ?? false);
  const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true);
    try {
      await store.deleteTarget(id);
    } catch {
      setBusy(false);
      setDeleting(false);
      Alert.alert('대상을 삭제하지 못했어요', '대상과 연결은 그대로예요. 연결을 확인하고 다시 시도해 주세요.');
      return;
    }
    setDeleting(false);
    router.back();
  }

  async function saveMemo() {
    setSaveFailed(false);
    try {
      await store.saveTargetMemo(id, memo);
    } catch {
      // 입력은 그대로 두고 다시 저장할 수 있게 한다.
      setSaveFailed(true);
      return;
    }
    setEditing(false);
    // 저장은 끝났다. 다시 읽기에 실패해도 화면을 ‘볼 수 없음’으로 바꾸지 않고 저장한 메모를 보인다.
    setTarget((t) => (t && t !== 'unavailable' ? { ...t, memo: memo.trim() || null } : t));
    const fresh = await store.target(id);
    if (mounted.current && fresh !== 'unavailable') setTarget(fresh);
  }

  const loaded = target !== null && target !== 'unavailable';
  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back} hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
            <Text style={[type.heading, styles.text]}>대상</Text>
          </Pressable>
          {target && target !== 'unavailable' && (
            <Pressable
              onPress={() =>
                Alert.alert('', undefined, [
                  { text: '대상 삭제', style: 'destructive', onPress: () => setDeleting(true) },
                  { text: '취소', style: 'cancel' },
                ])
              }
              accessibilityRole="button"
              accessibilityLabel="더 보기"
              hitSlop={8}
            >
              <Icon name="more" color={colors.textPrimary} size={size.icon} />
            </Pressable>
          )}
        </View>
        {target === null ? (
          <Text style={[type.body, styles.loading]}>불러오는 중…</Text>
        ) : target === 'unavailable' ? (
          <Text style={[type.body, styles.loading]}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            <View style={styles.titles}>
              <Text style={[type.title, styles.text]}>{target.name ?? '이름 없는 대상'}</Text>
              {target.kinds.values.length > 0 && (
                <Text style={[type.body, styles.muted]}>{target.kinds.values.map((k) => k.value).join(' · ')}</Text>
              )}
            </View>
            {/* [로컬 시연 전용] 진행 상태 + 종류별 바로가기 */}
            {features.nextSteps && (
              <TargetNextSteps
                id={id}
                targetType={target.targetType}
                name={target.name ?? null}
                address={target.attributes.find((a) => a.key === '주소')?.values[0]?.value ?? null}
                unsure={target.names.conflict}
              />
            )}
            {share && <ShareRow page={share} open={() => router.push({ pathname: '/target-share/[id]', params: { id } })} />}
            {map && <LocationCard key={map.current?.id ?? 'none'} targetId={id} targetName={target.name ?? null} map={map} onChange={setMap} />}
            {target.materials.length === 0 && (
              // L 34:335
              <View style={styles.emptyCard}>
                <Text style={[type.bodyStrong, styles.neutral]}>연결된 자료가 없어요</Text>
                <Text
                  style={[type.caption, styles.neutral]}
                  accessibilityLabel="연결을 모두 정리했지만 직접 남긴 정보는 보관하고 있어요. 자료에서만 나온 정보는 되살리지 않아요."
                >
                  연결을 모두 정리했지만 직접 남긴 정보는 보관하고 있어요. 자료에서만 나온 정보와 끝난 공유 링크는 되살리지 않아요.
                </Text>
              </View>
            )}
            <View style={[styles.card, features.sheetSurface && !fixture && styles.sheet]}>
              {/* 연결 자료가 없으면 남은 것은 직접 남긴 정보뿐이다(L 34:339). */}
              <Text style={[type.label, styles.muted]} accessibilityLabel="대표 정보">
                {target.materials.length === 0 ? '직접 남긴 정보' : '대표 정보'}
              </Text>
              <Row label="이름" field={target.names} />
              {target.attributes.map((a) => (
                <Row key={a.key} label={a.key} field={a} />
              ))}
              <View style={styles.infoRow}>
                <Text style={[type.caption, styles.infoLabel]}>메모</Text>
                <View style={styles.infoValues}>
                  {editing ? (
                    <View style={styles.editing}>
                      <TextInput
                        style={[type.body, styles.input]}
                        value={memo}
                        onChangeText={setMemo}
                        multiline
                        autoFocus
                        placeholder="이 대상에 대해 남길 말"
                        placeholderTextColor={colors.textMuted}
                        accessibilityLabel="메모"
                      />
                      <View style={styles.actions}>
                        <Pressable onPress={() => setEditing(false)} accessibilityRole="button" hitSlop={8}>
                          <Text style={[type.body, styles.text]}>취소</Text>
                        </Pressable>
                        <Pressable onPress={saveMemo} accessibilityRole="button" hitSlop={8}>
                          <Text style={[type.bodyStrong, styles.action]}>저장</Text>
                        </Pressable>
                      </View>
                      {saveFailed && (
                        <Text style={[type.caption, { color: colors.statusDangerText }]}>
                          저장하지 못했어요. 연결을 확인하고 다시 저장해 주세요.
                        </Text>
                      )}
                    </View>
                  ) : (
                    <Pressable
                      style={styles.infoValues}
                      onPress={() => {
                        setMemo(target.memo ?? '');
                        setEditing(true);
                      }}
                      accessibilityRole="button"
                    >
                      {target.memo ? (
                        <>
                          <Text style={[type.body, styles.text]}>{target.memo}</Text>
                          <Text style={[type.caption, styles.muted]}>내가 작성</Text>
                        </>
                      ) : (
                        <Text style={[type.bodyStrong, styles.action]}>+ 메모 추가</Text>
                      )}
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
            <View style={styles.section}>
              {/* 기존처럼 ‘연결된 자료 N’ 한 제목으로 읽는다. */}
              <Text style={[type.heading, styles.text]} accessibilityRole="header" accessibilityLabel={`연결된 자료 ${target.materials.length}`}>
                연결된 자료
              </Text>
              <Text style={[type.label, styles.muted]} accessible={false}>
                {target.materials.length}
              </Text>
            </View>
            <View style={styles.materials}>
              {target.materials.map((m) => (
                <MaterialCard key={m.id} card={serverCard(m)} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
      {loaded && !share && (
        // K 34:317: [연결 정리 | 공유 페이지 만들기]. ‘연결 정리’는 기능이 없어 그 자리를 비워 둔다.
        <View style={styles.footer}>
          <View style={styles.half} />
          {/* 버튼 안쪽 여백이 flex 기준 크기에 더해지지 않게 칸으로 감싼다. */}
          <View style={styles.half}>
            <Button label="공유 페이지 만들기" onPress={() => router.push({ pathname: '/target-share/[id]', params: { id } })} />
          </View>
        </View>
      )}
      {target !== null && target !== 'unavailable' && (
        <BottomSheet visible={deleting} onClose={() => !busy && setDeleting(false)}>
          <DeleteConfirm
            title={`대상 ${target.name ? `‘${target.name}’` : '이 대상'}를 삭제할까요?`}
            body="되돌릴 수 없어요."
            impact={[
              {
                title: `연결된 자료 ${target.materials.length}개는 보관함에 그대로 남아요`,
                body: '이 대상과의 연결만 풀리고, 같은 근거로 다시 자동 연결하지 않아요.',
              },
              // 지도 정보는 대상과 함께 지워진다(map_infos on delete cascade).
              { title: '직접 적은 메모·지도 정보가 지워져요', body: '자료 속 원본과 정리 내용은 지우지 않아요.' },
              // 대상의 활성 공유는 하나다. 공유 상태를 못 읽었으면(null) 있을 수도 있다고 알린다. 서버는 어느 경우든 활성 공유를 끝낸다.
              ...(sharing === false
                ? []
                : [
                    {
                      title: sharing ? '공유 중인 링크 1개가 종료돼요' : '공유 중인 링크가 있으면 함께 종료돼요',
                      body: '받는 사람에게 공유가 끝났다고 보여요.',
                    },
                  ]),
            ]}
            label="대상 삭제"
            busy={busy}
            onConfirm={() => void remove()}
            onCancel={() => setDeleting(false)}
          />
        </BottomSheet>
      )}
    </View>
  );
}

/** 공유 줄 요약(D7 131:1384): ‘공유 중’과 바뀐 내용·공개 보류 수 */
function ShareRow({ page, open }: { page: SharePage; open: () => void }) {
  return (
    <Pressable style={styles.shareRow} onPress={open} accessibilityRole="button">
      <View style={styles.shareBody}>
        <Text style={[type.bodyStrong, styles.text]}>공유 중</Text>
        {(page.changes.length > 0 || page.held.length > 0) && (
          <View style={styles.badges}>
            {page.changes.length > 0 && <StatusBadge tone="info" label={`바뀐 내용 ${page.changes.length}`} />}
            {page.held.length > 0 && <StatusBadge tone="warn" label={`공개 보류 ${page.held.length}`} />}
          </View>
        )}
      </View>
      <Text style={[type.label, styles.action]}>공유 관리</Text>
      <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s14, gap: space.s14 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  neutral: { color: colors.statusNeutralText },
  loading: { color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  titles: { gap: space.s4 },
  shareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
  },
  shareBody: { flex: 1, gap: space.s6 },
  badges: { flexDirection: 'row', gap: space.s6 },
  emptyCard: { backgroundColor: colors.statusNeutralBg, borderRadius: radius.control, padding: space.s14, gap: space.s6 },
  card: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    padding: space.s14,
    gap: space.s8,
  },
  // 종이 표면 통일(features.sheetSurface): 테두리 없는 흰 종이, 모서리 16. 디자인 확인 화면은 원래 모양이다.
  sheet: { borderWidth: 0, borderRadius: radius.targetCard },
  infoRow: { flexDirection: 'row', gap: space.s12 },
  infoLabel: { width: size.labelColumn, color: colors.textMuted },
  infoValues: { flex: 1, gap: space.s2 },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    padding: space.s12,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
    textAlignVertical: 'top',
  },
  editing: { gap: space.s8 },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s16 },
  section: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  materials: { gap: space.s8 },
  footer: { flexDirection: 'row', gap: space.s10, paddingHorizontal: space.s16, paddingBottom: space.s24 },
  half: { flex: 1 },
});
