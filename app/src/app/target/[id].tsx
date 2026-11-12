import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { SharePage, TargetDetail, TargetMap } from '../../core/store';
import { LocationCard } from '../../location';
import { MaterialCard, serverCard } from '../../materials';
import { DeleteConfirm } from '../../deletion';
import { BottomSheet } from '../../design';
import { useFixture } from '../../fixture';
import { BASIS } from '../../organization';
import { colors } from '../../ui';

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
      <Text style={styles.infoLabel}>{label}</Text>
      <View style={styles.infoValues}>
        {field.values.map((v) => (
          <View key={v.value}>
            <Text style={styles.infoValue}>{v.value}</Text>
            <Text style={styles.source}>{sourceLine(v.sources)}</Text>
          </View>
        ))}
        {field.conflict && <Text style={styles.conflict}>값이 서로 달라 확정하지 않았어요</Text>}
      </View>
    </View>
  );
}

/** 대상 상세: 대표 정보와 출처, 연결 자료 목록, 내가 직접 남긴 메모 */
export default function Target() {
  const { id } = useLocalSearchParams<{ id: string }>();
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

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back} hitSlop={8}>
            <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
            <Text style={styles.backText}>대상</Text>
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
              <Text style={styles.more}>•••</Text>
            </Pressable>
          )}
        </View>
        {target === null ? (
          <Text style={styles.muted}>불러오는 중…</Text>
        ) : target === 'unavailable' ? (
          <Text style={styles.muted}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            <Text style={styles.title}>{target.name ?? '이름 없는 대상'}</Text>
            {target.kinds.values.length > 0 && (
              <Text style={styles.subtitle}>{target.kinds.values.map((k) => k.value).join(' · ')}</Text>
            )}
            {share && <ShareRow page={share} open={() => router.push({ pathname: '/target-share/[id]', params: { id } })} />}
            {map && <LocationCard key={map.current?.id ?? 'none'} targetId={id} targetName={target.name ?? null} map={map} onChange={setMap} />}
            {target.materials.length === 0 && (
              <View style={styles.emptyCard}>
                <Text style={styles.emptyTitle}>연결된 자료가 없어요</Text>
                <Text style={styles.source}>
                  연결을 모두 정리했지만 직접 남긴 정보는 보관하고 있어요. 자료에서만 나온 정보는 되살리지 않아요.
                </Text>
              </View>
            )}
            <View style={styles.card}>
              <Text style={styles.cardLabel}>대표 정보</Text>
              <Row label="이름" field={target.names} />
              {target.attributes.map((a) => (
                <Row key={a.key} label={a.key} field={a} />
              ))}
              <View style={styles.infoRow}>
                <Text style={styles.infoLabel}>메모</Text>
                <View style={styles.infoValues}>
                  {editing ? (
                    <>
                      <TextInput
                        style={styles.input}
                        value={memo}
                        onChangeText={setMemo}
                        multiline
                        autoFocus
                        placeholder="이 대상에 대해 남길 말"
                        accessibilityLabel="메모"
                      />
                      <View style={styles.actions}>
                        <Pressable onPress={() => setEditing(false)} accessibilityRole="button" hitSlop={8}>
                          <Text style={styles.cancel}>취소</Text>
                        </Pressable>
                        <Pressable onPress={saveMemo} accessibilityRole="button" hitSlop={8}>
                          <Text style={styles.save}>저장</Text>
                        </Pressable>
                      </View>
                      {saveFailed && <Text style={styles.failed}>저장하지 못했어요. 연결을 확인하고 다시 저장해 주세요.</Text>}
                    </>
                  ) : (
                    <Pressable
                      onPress={() => {
                        setMemo(target.memo ?? '');
                        setEditing(true);
                      }}
                      accessibilityRole="button"
                    >
                      {target.memo ? (
                        <>
                          <Text style={styles.infoValue}>{target.memo}</Text>
                          <Text style={styles.source}>내가 작성</Text>
                        </>
                      ) : (
                        <Text style={styles.add}>+ 메모 추가</Text>
                      )}
                    </Pressable>
                  )}
                </View>
              </View>
            </View>
            <Text style={styles.section}>
              연결된 자료 <Text style={styles.sectionCount}>{target.materials.length}</Text>
            </Text>
            {target.materials.map((m) => (
              <MaterialCard key={m.id} card={serverCard(m)} />
            ))}
          </>
        )}
      </ScrollView>
      {target !== null && target !== 'unavailable' && !share && (
        <View style={styles.footer}>
          <Pressable
            style={styles.shareButton}
            onPress={() => router.push({ pathname: '/target-share/[id]', params: { id } })}
            accessibilityRole="button"
          >
            <Text style={styles.shareText}>공유 페이지 만들기</Text>
          </Pressable>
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
    </SafeAreaView>
  );
}

/** 공유 줄 요약(Figma D7): ‘공유 중’과 바뀐 내용·공개 보류 수 */
function ShareRow({ page, open }: { page: SharePage; open: () => void }) {
  return (
    <Pressable style={[styles.card, styles.shareRow]} onPress={open} accessibilityRole="button">
      <View style={styles.infoValues}>
        <Text style={styles.infoValue}>공유 중</Text>
        {(page.changes.length > 0 || page.held.length > 0) && (
          <View style={styles.badges}>
            {page.changes.length > 0 && <Text style={styles.infoBadge}>바뀐 내용 {page.changes.length}</Text>}
            {page.held.length > 0 && <Text style={styles.warnBadge}>공개 보류 {page.held.length}</Text>}
          </View>
        )}
      </View>
      <Text style={styles.manage}>공유 관리</Text>
      <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

const badge = { fontSize: 13, fontWeight: '500' as const, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' as const };

const styles = StyleSheet.create({
  shareRow: { flexDirection: 'row', alignItems: 'center' },
  badges: { flexDirection: 'row', gap: 6 },
  infoBadge: { ...badge, color: colors.actionPrimary, backgroundColor: colors.statusInfoBg },
  warnBadge: { ...badge, color: colors.statusWarnText, backgroundColor: colors.statusWarnBg },
  manage: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 12, paddingBottom: 80 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  more: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  emptyCard: { backgroundColor: colors.borderSubtle, borderRadius: 12, padding: 14, gap: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  backText: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  muted: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary },
  subtitle: { fontSize: 14, color: colors.textMuted, marginTop: -6 },
  card: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  cardLabel: { fontSize: 13, color: colors.textMuted },
  infoRow: { flexDirection: 'row', gap: 12 },
  infoLabel: { width: 48, fontSize: 13, color: colors.textMuted, paddingTop: 2 },
  infoValues: { flex: 1, gap: 6 },
  infoValue: { fontSize: 16, color: colors.textPrimary },
  source: { fontSize: 12, color: colors.textMuted },
  conflict: { fontSize: 12, fontWeight: '600', color: colors.textPrimary, backgroundColor: colors.statusWarnBg, alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  add: { fontSize: 15, fontWeight: '600', color: colors.actionPrimary },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    color: colors.textPrimary,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  cancel: { fontSize: 15, color: colors.textPrimary },
  save: { fontSize: 15, fontWeight: '700', color: colors.actionPrimary },
  failed: { fontSize: 12, color: colors.statusDangerText },
  section: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginTop: 8 },
  sectionCount: { fontSize: 14, fontWeight: '400', color: colors.textMuted },
  footer: { padding: 16, paddingTop: 8 },
  shareButton: { backgroundColor: colors.actionPrimary, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  shareText: { fontSize: 15, fontWeight: '500', color: colors.bgPage },
});
