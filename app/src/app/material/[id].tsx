import { saveToLibraryAsync, requestPermissionsAsync } from 'expo-media-library';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { BundleRef, Detail, Organization } from '../../core/store';
import { useDeleteMaterials } from '../../deletion';
import { EnrichSheet, PhotoLocation, SupplementCards, enrichBand } from '../../enrich';
import { useFixture } from '../../fixture';
import { Icon, type IconName } from '../../icons';
import { WaitingBudgetBand } from '../../materials';
import { LinkFailedBanner, OrganizationView, reviewSummaries } from '../../organization';
import { colors, radius, screenTop, size, space, type } from '../../ui';

/** 원본을 사진첩에 저장한다. 성공하면 true. */
async function saveToPhotos(id: string) {
  try {
    const { granted } = await requestPermissionsAsync(true);
    if (!granted) throw new Error('permission');
    await saveToLibraryAsync(await store.exportOriginal(id));
    return true;
  } catch {
    return false;
  }
}

/** name: 접근성 이름이 보이는 글과 다를 때(Alert 시절 이름 유지) */
type MenuItem = { label: string; name?: string; icon?: IconName; danger?: boolean; onPress: () => void };

/** ••• 메뉴(I8 89:986): 헤더 아래 오른쪽에 뜨는 220폭 메뉴. 바깥을 누르면 닫힌다. */
function MoreMenu({ items, onClose }: { items: MenuItem[]; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible transparent onRequestClose={onClose}>
      <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityRole="button" accessibilityLabel="닫기" />
      <View style={[menu.box, { top: screenTop(insets.top) + size.icon + space.s12 }]} accessibilityRole="menu">
        {items.map((item) => (
          <Pressable
            key={item.label}
            style={menu.row}
            onPress={() => {
              onClose();
              item.onPress();
            }}
            accessibilityRole="menuitem"
            accessibilityLabel={item.name ?? item.label}
          >
            {item.icon ? <Icon name={item.icon} color={colors.textPrimary} size={size.icon18} /> : <View style={menu.slot} />}
            <Text style={[type.body, { color: item.danger ? colors.statusDangerText : colors.textPrimary }]}>{item.label}</Text>
          </Pressable>
        ))}
      </View>
    </Modal>
  );
}

/**
 * 사진첩 저장 결과 알림(I8 89:1002 성공, 89:1007 실패와 다시 시도).
 * 예전 Alert처럼 저절로 사라지지 않고, 알림(실패는 글 부분)을 누르면 닫힌다.
 */
function PhotosToast({ result, onRetry, onClose }: { result: 'saved' | 'failed'; onRetry: () => void; onClose: () => void }) {
  return (
    <View style={menu.toastWrap} pointerEvents="box-none">
      {result === 'saved' ? (
        <Pressable
          style={menu.toast}
          onPress={onClose}
          accessibilityRole="button"
          accessibilityLabel="사진첩에 저장했어요"
          accessibilityHint="누르면 닫혀요"
          accessibilityLiveRegion="polite"
        >
          <Icon name="check-circle-18" color={colors.textOnAction} size={size.icon18} />
          <Text style={[type.bodyStrong, { color: colors.textOnAction }]}>사진첩에 저장했어요</Text>
        </Pressable>
      ) : (
        <View style={menu.failed} accessibilityLiveRegion="polite">
          {/* 시안 알림은 한 줄이라 예전 설명 ‘권한과 연결을 확인해 주세요.’는 접근성 이름에만 둔다. */}
          <Pressable
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel="사진첩에 저장하지 못했어요. 권한과 연결을 확인해 주세요."
            accessibilityHint="누르면 닫혀요"
          >
            <Text style={[type.label, { color: colors.statusDangerText }]}>사진첩에 저장하지 못했어요</Text>
          </Pressable>
          <Pressable onPress={onRetry} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, { color: colors.actionPrimary }]}>다시 시도</Text>
          </Pressable>
        </View>
      )}
    </View>
  );
}

const menu = StyleSheet.create({
  box: {
    position: 'absolute',
    right: space.s16,
    width: size.menuWidth,
    paddingVertical: space.s6,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    shadowColor: colors.menuShadow,
    shadowOpacity: 1,
    shadowRadius: size.menuShadowBlur / 2,
    shadowOffset: { width: 0, height: size.menuShadowOffset },
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingHorizontal: space.s14, paddingVertical: space.s11 },
  slot: { width: size.icon18, height: size.icon18 },
  // 시안의 성공 알림은 화면 아래에서 52 위에 있다(89:1002 top 744, 높이 48).
  toastWrap: { position: 'absolute', left: 0, right: 0, bottom: space.s28 + space.s24, alignItems: 'center' },
  toast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    paddingHorizontal: space.s18,
    paddingVertical: space.s12,
    borderRadius: radius.pill,
    backgroundColor: colors.textPrimary,
  },
  failed: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    paddingHorizontal: space.s16,
    paddingVertical: space.s10,
    borderRadius: radius.pill,
    backgroundColor: colors.statusDangerBg,
  },
});

/**
 * 자료 메모(자료 자체에 붙인다). onSave가 없으면(최근 본 사본) 읽기만 한다.
 * 저장에 실패하면 입력을 그대로 두고 다시 저장할 수 있다.
 */
function MemoSection({
  memo,
  onSave,
  bare,
}: {
  memo?: string;
  onSave?: (memo: string) => Promise<void>;
  /** 다른 카드 안에 넣을 때(정리 전 ‘알아낸 내용’ 카드) */
  bare?: boolean;
}) {
  const [editing, setEditing] = useState(false);
  const [input, setInput] = useState('');
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);

  async function save() {
    if (!onSave) return;
    setSaving(true);
    setFailed(false);
    try {
      await onSave(input);
      setEditing(false);
    } catch {
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View style={bare ? styles.memoBare : styles.memo}>
      <View style={styles.cardHead}>
        <Text style={styles.cardLabel}>메모</Text>
        {onSave && memo && !editing && (
          <Pressable
            onPress={() => {
              setInput(memo);
              setEditing(true);
            }}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.addLink}>수정</Text>
          </Pressable>
        )}
      </View>
      {editing ? (
        <>
          <TextInput
            style={styles.memoInput}
            value={input}
            onChangeText={setInput}
            multiline
            autoFocus
            placeholder="이 자료에 남길 말"
            accessibilityLabel="자료 메모"
          />
          <View style={styles.memoActions}>
            <Pressable onPress={() => setEditing(false)} disabled={saving} accessibilityRole="button" hitSlop={8}>
              <Text style={[styles.memoCancel, saving && styles.memoDisabled]}>취소</Text>
            </Pressable>
            <Pressable onPress={save} disabled={saving} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.addLink}>저장</Text>
            </Pressable>
          </View>
          {failed && <Text style={styles.memoFailed}>저장하지 못했어요. 입력은 그대로예요. 연결을 확인하고 다시 저장해 주세요.</Text>}
        </>
      ) : memo ? (
        <Text style={styles.memoText} selectable>
          {memo}
        </Text>
      ) : (
        onSave && (
          <Pressable
            onPress={() => {
              setInput('');
              setEditing(true);
            }}
            accessibilityRole="button"
            hitSlop={8}
          >
            <Text style={styles.addLink}>+ 메모 추가</Text>
          </Pressable>
        )
      )}
    </View>
  );
}

const STAGE: Record<string, string> = { A: '자료 판독' };

const LINK_ERROR: Record<string, string> = {
  timeout: '시간 초과',
  access_denied: '접근할 수 없음',
  too_large: '페이지가 너무 큼',
  unsupported_format: '읽을 수 없는 형식',
};

export default function MaterialDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fixture = useFixture();
  const [detail, setDetail] = useState<Detail | null>(fixture?.detail ?? null);
  const [menuOpen, setMenuOpen] = useState(fixture?.materialMenu?.open ?? false);
  const [photosResult, setPhotosResult] = useState<'saved' | 'failed' | null>(fixture?.materialMenu?.toast ?? null);
  const [reload, setReload] = useState(0);
  const [retryFailed, setRetryFailed] = useState(false);
  // 단서 더하기 시트를 연 항목
  const [enriching, setEnriching] = useState<Organization['items'][number] | null>(null);
  // 처리 중인 제안 응답의 범위와 실패 여부
  const [decision, setDecision] = useState<{ itemId: string | null; failed: boolean } | null>(null);

  // 정리 정보를 고친 뒤 이 자료가 든 묶음(Figma N3). 묶음에서 자동으로 빼지 않고 한 번 묻는다.
  const [kept, setKept] = useState<{ bundles: BundleRef[]; busy: boolean; failed: boolean } | null>(null);

  // 정리 정보 수정에서 돌아오면 새 값을 다시 읽는다(처음 열 때는 위 effect가 읽는다).
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) setReload((n) => n + 1);
      focused.current = true;
      let current = true;
      void store.bundleNotice(id).then((bundles) => current && bundles.length > 0 && setKept({ bundles, busy: false, failed: false }));
      return () => {
        current = false;
      };
    }, [id]),
  );

  async function leaveBundles(bundles: BundleRef[]) {
    setKept({ bundles, busy: true, failed: false });
    const left = [...bundles];
    try {
      while (left.length) {
        await store.removeFromBundle(left[0].id, [id]);
        left.shift();
      }
      setKept(null);
    } catch {
      // 이미 뺀 묶음은 안내에서 지우고, 남은 묶음만 다시 시도한다.
      setKept({ bundles: left, busy: false, failed: true });
    }
  }

  // 이 자료 항목의 연결 결정이 반영 중·반영 실패로 바뀌거나 끝나면(새 연결) 다시 읽는다. 다른 변경(전송 진행 등)은 건너뛴다.
  useEffect(() => {
    const items = detail && detail.source !== 'unavailable' ? (detail.snapshot.organization?.items ?? []) : [];
    const keyOf = () => items.map((i) => store.linkState(i.id)?.state ?? '').join();
    let last = keyOf();
    // 보내는 중인 보완 사진이 있으면 보내기가 끝났을 때(store 변경) 다시 읽어 ‘알아보는 중’으로 바꾼다.
    const sendingSupplement = detail?.source === 'server' && (detail.pendingSupplements?.length ?? 0) > 0;
    return store.subscribe(() => {
      const key = keyOf();
      if (key === last && !sendingSupplement) return;
      last = key;
      setReload((n) => n + 1);
    });
  }, [detail]);

  useEffect(() => {
    if (fixture?.detail) return;
    let current = true;
    store.detail(id).then(
      (value) => current && setDetail(value),
      () => current && setDetail({ source: 'unavailable' }),
    );
    return () => {
      current = false;
    };
  }, [id, reload, fixture]);

  async function retry() {
    setRetryFailed(false);
    try {
      await store.reorganize(id);
      setReload((n) => n + 1);
    } catch {
      setRetryFailed(true);
    }
  }

  async function decide(itemId: string | null, value: 'keep' | 'apply') {
    setDecision({ itemId, failed: false });
    try {
      await store.decideProposals(id, itemId, value);
      setDecision(null);
      setReload((n) => n + 1);
    } catch {
      // 실패하면 아무것도 바뀌지 않았다. 지금 값을 그대로 보여 준다.
      setDecision({ itemId, failed: true });
    }
  }

  async function reanalyze() {
    try {
      await store.reanalyze(id);
      setReload((n) => n + 1);
    } catch {
      Alert.alert('재분석을 시작하지 못했어요', '정리 중이면 끝난 뒤에 다시 시도해 주세요. 연결도 확인해 주세요.');
    }
  }

  const deletion = useDeleteMaterials(() => router.back());

  async function savePhotos() {
    setPhotosResult(null);
    setPhotosResult((await saveToPhotos(id)) ? 'saved' : 'failed');
  }



  const editable = detail?.source === 'server';
  const openLink = (item: string, target?: string) =>
    router.push({ pathname: '/link/[item]', params: { item, ...(target ? { target } : {}) } });
  const saveMemo = (memo: string) => store.saveMaterialMemo(id, memo).then(() => setReload((n) => n + 1));
  const band =
    detail?.source === 'server'
      ? enrichBand(detail, { onRetry: () => void retry(), onEnrich: setEnriching, retryFailed })
      : null;
  const review = detail && detail.source !== 'unavailable' && detail.snapshot.organization
    ? reviewSummaries(detail.snapshot.organization)
    : [];

  // 최근 본 사본은 썸네일뿐이라 원본을 사진첩에 저장할 수 없다.
  const canSaveToPhotos = detail?.source === 'device' || (detail?.source === 'server' && detail.snapshot.kind === 'image');

  const menuItems: MenuItem[] = [
    ...(canSaveToPhotos && detail?.snapshot.kind === 'image'
      ? [{ label: '사진첩에 저장', icon: 'download' as const, onPress: () => void savePhotos() }]
      : []),
    ...(detail?.source === 'server' ? [{ label: '재분석', onPress: () => void reanalyze() }] : []),
    { label: '자료 삭제', name: '삭제', danger: true, onPress: () => void deletion.start([id]) },
  ];

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>뒤로</Text>
          </Pressable>
          {detail && detail.source !== 'unavailable' && (
            <Pressable
              onPress={() => setMenuOpen(true)}
              accessibilityRole="button"
              accessibilityLabel="더 보기"
              hitSlop={8}
            >
              <Icon name="more-bold" color={colors.textPrimary} />
            </Pressable>
          )}
        </View>
        {!detail ? (
          <Text style={styles.muted}>불러오는 중…</Text>
        ) : detail.source === 'unavailable' ? (
          <Text style={styles.muted}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            {detail.source === 'recent' && <Text style={styles.notice}>최근 본 사본이에요 · 읽기 전용</Text>}
            {kept && (
              <View style={styles.kept} accessibilityLiveRegion="polite">
                <Text style={styles.keptTitle}>
                  이 자료는 ‘{kept.bundles[0].name}’{kept.bundles.length > 1 ? ` 외 ${kept.bundles.length - 1}개` : ''} 묶음에
                  그대로 있어요
                </Text>
                <Text style={styles.keptBody}>정리 정보를 바꿔도 묶음에서 자동으로 빼지 않아요. 뺄지는 직접 정해요.</Text>
                {kept.failed && <Text style={styles.keptFailed}>묶음에서 빼지 못했어요. 연결을 확인하고 다시 시도해 주세요.</Text>}
                <View style={styles.keptActions}>
                  <Pressable
                    style={styles.keptKeep}
                    onPress={() => setKept(null)}
                    disabled={kept.busy}
                    accessibilityRole="button"
                  >
                    <Text style={styles.keptKeepText}>그대로 두기</Text>
                  </Pressable>
                  <Pressable
                    style={styles.keptLeave}
                    onPress={() => void leaveBundles(kept.bundles)}
                    disabled={kept.busy}
                    accessibilityRole="button"
                    accessibilityState={{ busy: kept.busy }}
                  >
                    <Text style={styles.keptLeaveText}>묶음에서 빼기</Text>
                  </Pressable>
                </View>
              </View>
            )}
            {review.length > 0 && (
              <View style={styles.review} accessibilityLiveRegion="polite">
                <Text style={styles.reviewTitle}>ⓘ 확인할 내용 {review.length}</Text>
                {review.map((r) =>
                  r.linkItemId && editable ? (
                    <Pressable key={r.key} onPress={() => openLink(r.linkItemId!)} accessibilityRole="button">
                      <Text style={styles.reviewLine}>· {r.text} ›</Text>
                    </Pressable>
                  ) : (
                    <Text key={r.key} style={styles.reviewLine}>
                      · {r.text}
                    </Text>
                  ),
                )}
              </View>
            )}
            {editable &&
              detail.snapshot.organization?.items
                .filter((i) => store.linkState(i.id)?.state === 'failed')
                .map((i) => (
                  <LinkFailedBanner
                    key={`link-failed:${i.id}`}
                    name={i.name?.value || '이 대상'}
                    // 다시 보냈는데 한 번 더 확인이 필요하면 차이를 보여 주는 연결 비교로 간다.
                    onRetry={() => {
                      const target = store.linkState(i.id)?.decision.targetId ?? undefined;
                      void store.retryLink(i.id).then((r) => r === 'conflict' && openLink(i.id, target), () => {});
                    }}
                    onCancel={() => store.cancelLink(i.id)}
                  />
                ))}
            {band}
            {detail.problem && !band && (
              <View style={styles.problem} accessibilityLiveRegion="polite">
                <Text style={styles.problemText}>
                  정리하지 못했어요 · {STAGE[detail.problem.stage] ?? detail.problem.stage} 단계
                </Text>
                <Text style={styles.problemHint}>원본과 이전 정리 내용은 그대로예요.</Text>
                <Pressable style={styles.retry} onPress={retry} accessibilityRole="button">
                  <Text style={styles.retryText}>다시 시도</Text>
                </Pressable>
                {retryFailed && <Text style={styles.problemHint}>다시 시도하지 못했어요. 연결을 확인해 주세요.</Text>}
              </View>
            )}
            {detail.processing === 'processing' && !band && <Text style={styles.notice}>저장됨 · 정리 중</Text>}
            {detail.image && (
              <Image source={detail.image} style={styles.image} resizeMode="contain" accessibilityLabel="저장한 사진" />
            )}
            {detail.processing === 'waiting_budget' && <WaitingBudgetBand />}
            {editable && detail.snapshot.kind === 'image' && detail.hasLocation && (
              <PhotoLocation id={id} enabled={!!detail.locationEnabled} onChanged={() => setReload((n) => n + 1)} />
            )}
            {detail.snapshot.organization && (
              <OrganizationView
                organization={detail.snapshot.organization}
                pending={decision}
                onEdit={
                  editable
                    ? (itemId) => router.push({ pathname: '/edit/[id]', params: { id, ...(itemId ? { item: itemId } : {}) } })
                    : undefined
                }
                onDecide={editable ? decide : undefined}
                onLink={editable ? openLink : undefined}
                onEnrich={editable ? setEnriching : undefined}
                linkWork={editable ? store.linkState : undefined}
              />
            )}
            {editable && !detail.snapshot.organization && detail.processing !== 'done' && (
              // 정리 전(정리 중·정리 대기)에도 메모(아래)와 분류를 직접 더할 수 있다.
              // 정리를 마쳤는데 정리 내용이 없으면(평가의 원본 목록 조건) 이 자리 없이 메모만 보인다.
              <View style={styles.pending}>
                <View style={styles.cardHead}>
                  <Text style={styles.cardLabel}>알아낸 내용</Text>
                  <Text style={styles.pendingBadge}>
                    {detail.processing === 'waiting_budget' ? '정리 대기' : detail.processing === 'problem' ? '정리 문제' : '정리 중'}
                  </Text>
                </View>
                <Text style={styles.pendingBody}>아직 정리 전이에요. 직접 메모나 분류를 더할 수 있어요.</Text>
                <MemoSection memo={detail.snapshot.memo} onSave={saveMemo} bare />
                <Pressable
                  onPress={() => router.push({ pathname: '/edit/[id]', params: { id } })}
                  accessibilityRole="button"
                  hitSlop={8}
                >
                  <Text style={styles.addLink}>+ 분류 추가</Text>
                </Pressable>
              </View>
            )}
            {editable && <SupplementCards detail={detail} />}
            {(detail.snapshot.organization || !editable || detail.processing === 'done') && (editable || detail.snapshot.memo) && (
              <MemoSection memo={detail.snapshot.memo} onSave={editable ? saveMemo : undefined} />
            )}
            {detail.snapshot.kind !== 'image' && <Text style={styles.title}>{detail.snapshot.title}</Text>}
            {detail.snapshot.kind === 'text' && (
              <>
                <Text style={styles.section}>원본 텍스트</Text>
                <Text style={styles.body} selectable>
                  {detail.snapshot.text}
                </Text>
              </>
            )}
            {detail.snapshot.kind === 'link' && (
              <>
                <Pressable onPress={() => detail.snapshot.url && Linking.openURL(detail.snapshot.url)} accessibilityRole="link">
                  <Text style={styles.url}>{detail.snapshot.url}</Text>
                </Pressable>
                {detail.snapshot.link?.status === 'failed' && (
                  <Text style={styles.notice}>
                    내용을 읽지 못함 · {LINK_ERROR[detail.snapshot.link.error ?? ''] ?? '알 수 없는 이유'} — 링크 주소만으로 정리했어요
                  </Text>
                )}
                {detail.snapshot.link?.status === 'fetched' && detail.snapshot.link.title && (
                  <Text style={styles.notice}>페이지 제목: {detail.snapshot.link.title}</Text>
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
      {deletion.element}
      {menuOpen && <MoreMenu items={menuItems} onClose={() => setMenuOpen(false)} />}
      {photosResult && <PhotosToast result={photosResult} onRetry={() => void savePhotos()} onClose={() => setPhotosResult(null)} />}
      <EnrichSheet materialId={id} item={enriching} onClose={() => setEnriching(null)} onAdded={() => setReload((n) => n + 1)} />
    </SafeAreaView>
  );
}

const card = { backgroundColor: colors.bgPage, borderRadius: 12, padding: 14, gap: 6 };

const styles = StyleSheet.create({
  kept: { backgroundColor: colors.statusNeutralBg, borderRadius: 14, padding: 14, gap: 10 },
  keptTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  keptBody: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  keptFailed: { fontSize: 12, color: colors.statusDangerText },
  keptActions: { flexDirection: 'row', gap: 8 },
  keptKeep: {
    flex: 1,
    height: 48,
    borderRadius: 12,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  keptKeepText: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  keptLeave: { flex: 1, height: 48, alignItems: 'center', justifyContent: 'center' },
  keptLeaveText: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
  pending: card,
  cardHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  cardLabel: { fontSize: 13, color: colors.textMuted },
  pendingBadge: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    backgroundColor: colors.borderSubtle,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
    marginRight: 'auto',
  },
  pendingBody: { fontSize: 13, color: colors.textPrimary },
  addLink: { fontSize: 14, fontWeight: '600', color: colors.actionPrimary },
  memo: card,
  memoBare: { gap: 6, borderTopColor: colors.borderSubtle, borderTopWidth: 1, paddingTop: 8 },
  memoDisabled: { color: colors.textMuted },
  memoText: { fontSize: 15, color: colors.textPrimary, lineHeight: 22 },
  memoInput: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    color: colors.textPrimary,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  memoActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  memoCancel: { fontSize: 14, color: colors.textPrimary },
  memoFailed: { fontSize: 12, color: colors.statusDangerText },
  review: { backgroundColor: colors.statusWarnBg, borderRadius: 12, padding: 14, gap: 6 },
  reviewTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  reviewLine: { fontSize: 14, color: colors.textPrimary },
  problem: { backgroundColor: colors.statusWarnBg, borderRadius: 12, padding: 14, gap: 6 },
  problemText: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  problemHint: { fontSize: 13, color: colors.textMuted },
  retry: { alignSelf: 'flex-start', backgroundColor: colors.actionPrimary, borderRadius: 10, paddingHorizontal: 14, paddingVertical: 8 },
  retryText: { color: colors.textOnAction, fontSize: 14, fontWeight: '600' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  link: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary },
  muted: { fontSize: 15, color: colors.textMuted, marginTop: 40, textAlign: 'center' },
  notice: { fontSize: 13, color: colors.textMuted },
  image: { width: '100%', aspectRatio: 3 / 4, borderRadius: 12, backgroundColor: colors.borderSubtle },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary },
  url: { fontSize: 15, color: colors.actionPrimary, textDecorationLine: 'underline' },
  section: { fontSize: 15, fontWeight: '700', color: colors.textMuted, marginTop: 8 },
  body: {
    fontSize: 16,
    lineHeight: 26,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
});
