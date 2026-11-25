import { AgentSay } from '../../agentSay';
import { saveToLibraryAsync, requestPermissionsAsync } from 'expo-media-library';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Image, Linking, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { BundleRef, Detail, Kind, Organization } from '../../core/store';
import { Band, Button, StatusBadge } from '../../design';
import { useFixture } from '../../fixture';
import { features } from '../../features';
import { Icon, type IconName } from '../../icons';
import { useDeleteMaterials } from '../../deletion';
import { EnrichSheet, PhotoLocation, SupplementCards, enrichBand } from '../../enrich';
import { WaitingBudgetBand } from '../../materials';
import { InfoRow, LinkFailedBanner, OrganizationView, reviewSummaries } from '../../organization';
import { colors, offlineOpacity, radius, screenTop, size, space, type } from '../../ui';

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
 * variant: row는 정리된 정보 카드의 메모 줄(33:120), card는 메모 카드(B2 120:1101), bare는 다른 카드 안,
 * clue는 처리 문제의 ‘직접 보완하기’ 카드 안(F 33:222, 추가 단추가 전체 폭 Secondary).
 */
function MemoSection({
  memo,
  onSave,
  variant = 'card',
}: {
  memo?: string;
  onSave?: (memo: string) => Promise<void>;
  variant?: 'row' | 'card' | 'bare' | 'clue';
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
  const start = (value: string) => {
    setInput(value);
    setEditing(true);
  };
  const editLink = onSave && memo && !editing && (
    <Pressable onPress={() => start(memo)} accessibilityRole="button" hitSlop={8}>
      <Text style={[type.label, styles.action]}>수정</Text>
    </Pressable>
  );
  const add =
    onSave &&
    (variant === 'clue' ? (
      <Button kind="secondary" label="+ 메모 단서 추가" accessibilityLabel="+ 메모 추가" onPress={() => start('')} />
    ) : (
      <Pressable onPress={() => start('')} accessibilityRole="button" hitSlop={8}>
        <Text style={[variant === 'row' ? type.body : type.label, styles.action]}>+ 메모 추가</Text>
      </Pressable>
    ));
  const value = memo ? (
    <Text style={[type.body, styles.primary]} selectable>
      {memo}
    </Text>
  ) : (
    add
  );
  const editor = editing && (
    <>
      <TextInput
        style={[type.body, styles.memoInput]}
        value={input}
        onChangeText={setInput}
        multiline
        autoFocus
        placeholder="이 자료에 남길 말"
        placeholderTextColor={colors.textMuted}
        accessibilityLabel="자료 메모"
      />
      <View style={styles.memoActions}>
        <Pressable onPress={() => setEditing(false)} disabled={saving} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, saving ? styles.muted : styles.primary]}>취소</Text>
        </Pressable>
        <Pressable onPress={save} disabled={saving} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.action]}>저장</Text>
        </Pressable>
      </View>
      {failed && <Text style={[type.caption, styles.danger]}>저장하지 못했어요. 입력은 그대로예요. 연결을 확인하고 다시 저장해 주세요.</Text>}
    </>
  );

  if (variant === 'row') {
    return (
      <>
        <InfoRow label="메모">
          <View style={styles.between}>
            <View style={styles.grow}>{editing ? null : value}</View>
            {editLink}
          </View>
        </InfoRow>
        {editor}
      </>
    );
  }
  if (variant === 'clue') return editing ? editor : memo ? <View style={styles.between}><View style={styles.grow}>{value}</View>{editLink}</View> : add;
  return (
    <View style={variant === 'bare' ? styles.memoBare : styles.card}>
      <View style={styles.between}>
        <Text style={[type.label, styles.muted, styles.grow]}>메모</Text>
        {editLink}
      </View>
      {editing ? editor : value}
    </View>
  );
}

const STAGE: Record<string, string> = { A: '자료 판독' };

/** 처리 문제 설명의 ‘저장한 링크와’ */
const WITH: Record<Kind, string> = { image: '사진과', link: '링크와', text: '글과' };

const LINK_ERROR: Record<string, string> = {
  timeout: '시간 초과',
  access_denied: '접근할 수 없음',
  too_large: '페이지가 너무 큼',
  unsupported_format: '읽을 수 없는 형식',
};

export default function MaterialDetail() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const fixture = useFixture();
  const insets = useSafeAreaInsets();
  // 사진은 제 비율로 보인다(시안의 미리보기 높이는 사진마다 다르다).
  const [ratio, setRatio] = useState(3 / 4);
  const [fullImage, setFullImage] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(fixture?.detail ?? null);
  const [menuOpen, setMenuOpen] = useState(fixture?.materialMenu?.open ?? false);
  const [photosResult, setPhotosResult] = useState<'saved' | 'failed' | null>(fixture?.materialMenu?.toast ?? null);
  const [reload, setReload] = useState(0);
  const [retryFailed, setRetryFailed] = useState(false);
  // 단서 더하기 시트를 연 항목
  const [enriching, setEnriching] = useState<Organization['items'][number] | null>(() => {
    const d = fixture?.detail;
    return d && d.source !== 'unavailable' ? (d.snapshot.organization?.items.find((i) => i.id === fixture?.enrichItem) ?? null) : null;
  });
  // 항목별 연결 결정의 반영 중·반영 실패. 디자인 확인 화면은 고정 데이터를 쓴다.
  const linkState = (itemId: string) => fixture?.linkWork?.[itemId] ?? store.linkState(itemId);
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
      const notice = fixture?.bundleNotice ? Promise.resolve(fixture.bundleNotice) : store.bundleNotice(id);
      void notice.then((bundles) => current && bundles.length > 0 && setKept({ bundles, busy: false, failed: false }));
      return () => {
        current = false;
      };
    }, [id, fixture]),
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
  const enrich =
    detail?.source === 'server'
      ? enrichBand(detail, { onRetry: () => void retry(), onEnrich: setEnriching, retryFailed })
      : null;
  const band = enrich?.band;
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

  const loaded = detail && detail.source !== 'unavailable' ? detail : null;
  const processing = editable ? loaded?.processing : undefined;
  const problem = !!loaded?.problem && !band;
  // 처리 문제(F)에서는 메모를 ‘직접 보완하기’ 카드에 둔다. 정리 내용이 있으면 정리된 정보 카드의 한 줄이다.
  const memoRow = editable && !problem && !!loaded?.snapshot.organization;
  const addClass = (
    <Pressable onPress={() => router.push({ pathname: '/edit/[id]', params: { id } })} accessibilityRole="button" hitSlop={8}>
      <Text style={[type.label, styles.action]}>+ 분류 추가</Text>
    </Pressable>
  );
  const keptNotice = kept && (
    <View style={styles.kept} accessibilityLiveRegion="polite">
      <Text style={[type.bodyStrong, styles.primary]}>
        이 자료는 ‘{kept.bundles[0].name}’{kept.bundles.length > 1 ? ` 외 ${kept.bundles.length - 1}개` : ''} 묶음에 그대로 있어요
      </Text>
      <Text style={[type.caption, styles.secondary]}>정리 정보를 바꿔도 묶음에서 자동으로 빼지 않아요. 뺄지는 직접 정해요.</Text>
      {kept.failed && <Text style={[type.caption, styles.danger]}>묶음에서 빼지 못했어요. 연결을 확인하고 다시 시도해 주세요.</Text>}
      <View style={styles.keptActions}>
        <Button kind="secondary" label="그대로 두기" style={styles.grow} onPress={() => setKept(null)} disabled={kept.busy} />
        <Button
          kind="text"
          label="묶음에서 빼기"
          style={styles.grow}
          onPress={() => void leaveBundles(kept.bundles)}
          disabled={kept.busy}
          accessibilityState={{ busy: kept.busy }}
        />
      </View>
    </View>
  );

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8} style={styles.back}>
            <Icon name="back" color={colors.textPrimary} />
            <Text style={[type.heading, styles.primary]}>자료</Text>
          </Pressable>
          {detail && detail.source !== 'unavailable' && (
            <Pressable onPress={() => setMenuOpen(true)} accessibilityRole="button" accessibilityLabel="더 보기" hitSlop={8}>
              <Icon name="more-bold" color={colors.textPrimary} />
            </Pressable>
          )}
        </View>
        {!detail ? (
          <Text style={[type.body, styles.empty]}>불러오는 중…</Text>
        ) : detail.source === 'unavailable' ? (
          <Text style={[type.body, styles.empty]}>연결되면 볼 수 있어요.</Text>
        ) : (
          <>
            {detail.source === 'recent' && (
              <Band
                tone="neutral"
                title="오프라인 · 저장해 둔 내용만 보여요"
                body="원본 사진, 수정·공유·다시 분석은 연결되면 할 수 있어요."
              />
            )}
            {review.length > 0 && (
              <Band tone="warn" icon="info" loose title={`확인할 내용 ${review.length}`}>
                {review.map((r) =>
                  r.linkItemId && editable ? (
                    <Pressable
                      key={r.key}
                      onPress={() => openLink(r.linkItemId!)}
                      accessibilityRole="button"
                      accessibilityLabel={`· ${r.text} ›`}
                      style={styles.reviewLine}
                    >
                      <Text style={[type.label, styles.warn, styles.grow]}>· {r.text}</Text>
                      <Icon name="chev" color={colors.statusWarnText} size={size.icon18} />
                    </Pressable>
                  ) : (
                    <Text key={r.key} style={[type.label, styles.warn]}>
                      · {r.text}
                    </Text>
                  ),
                )}
              </Band>
            )}
            {editable &&
              detail.snapshot.organization?.items
                .filter((i) => linkState(i.id)?.state === 'failed')
                .map((i) => (
                  <LinkFailedBanner
                    key={`link-failed:${i.id}`}
                    name={i.name?.value || '이 대상'}
                    // 다시 보냈는데 한 번 더 확인이 필요하면 차이를 보여 주는 연결 비교로 간다.
                    onRetry={() => {
                      const target = linkState(i.id)?.decision.targetId ?? undefined;
                      void store.retryLink(i.id).then((r) => r === 'conflict' && openLink(i.id, target), () => {});
                    }}
                    onCancel={() => store.cancelLink(i.id)}
                  />
                ))}
            {problem && detail.problem && (
              <Band
                tone="danger"
                icon="alert-18"
                loose
                toneBody
                title={`정리하지 못했어요 · ${STAGE[detail.problem.stage] ?? detail.problem.stage} 단계`}
                body={`분석 처리에 실패했어요. 대상을 못 찾은 것과는 달라요. 저장한 ${WITH[detail.snapshot.kind]} 지금까지 정리한 내용은 그대로 남아 있어요.`}
              >
                <View style={styles.retryRow}>
                  <Button label="다시 시도" onPress={retry} />
                  {retryFailed && (
                    <Text style={[type.caption, styles.danger, styles.grow]}>다시 시도하지 못했어요. 연결을 확인해 주세요.</Text>
                  )}
                </View>
              </Band>
            )}
            {detail.processing === 'processing' && !band && <Text style={[type.caption, styles.muted]}>저장됨 · 정리 중</Text>}
            {detail.snapshot.kind === 'image' &&
              (detail.image ? (
                // [로컬 시연 전용 — 커밋 금지] 정리 결과가 있으면 원본은 짧은 미리보기로 접어 결과가 첫 화면에 보이게 한다.
                <Pressable onPress={() => setFullImage(!fullImage)} accessibilityRole="button" accessibilityLabel={fullImage ? '원본 접기' : '원본 전체 보기'}>
                  <Image
                    source={detail.image}
                    style={[styles.preview, detail.snapshot.organization && !fullImage ? { height: 200 } : { aspectRatio: ratio }]}
                    resizeMode="cover"
                    onLoad={(e) => setRatio(e.nativeEvent.source.width / e.nativeEvent.source.height)}
                    accessibilityLabel="저장한 사진"
                  />
                  {detail.snapshot.organization && (
                    <Text style={[type.caption, styles.muted, { marginTop: space.s6 }]}>{fullImage ? '원본 접기' : '원본 전체 보기'}</Text>
                  )}
                </Pressable>
              ) : (
                <View style={[styles.preview, styles.placeholder]} />
              ))}
            {detail.snapshot.kind === 'link' && (
              <Pressable
                style={[styles.preview, styles.placeholder]}
                onPress={() => detail.snapshot.url && Linking.openURL(detail.snapshot.url)}
                accessibilityRole="link"
                accessibilityLabel={detail.snapshot.url}
              >
                <Text style={[type.label, styles.muted]}>원본 링크 · {host(detail.snapshot.url)}</Text>
              </Pressable>
            )}
            {detail.snapshot.link?.status === 'failed' && (
              <Text style={[type.caption, styles.muted]}>
                내용을 읽지 못함 · {LINK_ERROR[detail.snapshot.link.error ?? ''] ?? '알 수 없는 이유'} — 링크 주소만으로 정리했어요
              </Text>
            )}
            {detail.snapshot.link?.status === 'fetched' && detail.snapshot.link.title && (
              <Text style={[type.caption, styles.muted]}>페이지 제목: {detail.snapshot.link.title}</Text>
            )}
            {band}
            {detail.processing === 'waiting_budget' && <WaitingBudgetBand />}
            {/* 에이전트가 일하는 방식(features.agentWay): 한 일을 말하고, 고치면 배운다고 알린다. */}
            {features.agentWay && detail.snapshot.organization && editable && (
              <AgentSay text="이렇게 정리해 두었어요. 틀린 곳은 ‘수정’에서 고쳐 주세요. 고친 분류는 다음 정리부터 따를게요." />
            )}
            {detail.snapshot.organization && (
              <OrganizationView
                organization={detail.snapshot.organization}
                pending={decision}
                problem={problem}
                memo={memoRow ? <MemoSection memo={detail.snapshot.memo} onSave={saveMemo} variant="row" /> : undefined}
                afterItems={keptNotice}
                onEdit={
                  editable
                    ? (itemId) => router.push({ pathname: '/edit/[id]', params: { id, ...(itemId ? { item: itemId } : {}) } })
                    : undefined
                }
                onDecide={editable ? decide : undefined}
                onLink={editable ? openLink : undefined}
                onEnrich={editable ? setEnriching : undefined}
                linkWork={editable ? linkState : undefined}
              />
            )}
            {!detail.snapshot.organization && keptNotice}
            {/* 촬영 위치 카드는 알아낸 내용 다음이다(G 33:251). */}
            {editable && detail.snapshot.kind === 'image' && detail.hasLocation && (
              <PhotoLocation
                id={id}
                enabled={!!detail.locationEnabled}
                organization={detail.snapshot.organization}
                onChanged={() => setReload((n) => n + 1)}
              />
            )}
            {editable && problem ? (
              // 처리 문제(F 33:222): 기억나는 내용을 메모로 남긴다. 정리 내용이 없으면 분류도 직접 더한다.
              <View style={styles.card}>
                <Text style={[type.label, styles.muted]}>직접 보완하기</Text>
                <Text style={[type.caption, styles.muted]}>기억나는 내용을 메모로 남기면 다시 시도할 때 단서로 써요.</Text>
                <MemoSection memo={detail.snapshot.memo} onSave={saveMemo} variant="clue" />
                {!detail.snapshot.organization && addClass}
              </View>
            ) : (
              editable &&
              !detail.snapshot.organization &&
              processing !== 'done' && (
                // 정리 전(정리 중·정리 대기, B7 121:1106)에도 메모(아래)와 분류를 직접 더할 수 있다.
                // 정리를 마쳤는데 정리 내용이 없으면(평가의 원본 목록 조건) 이 자리 없이 메모만 보인다.
                <View style={styles.card}>
                  <View style={styles.pendingHead}>
                    <Text style={[type.label, styles.muted]}>알아낸 내용</Text>
                    <StatusBadge
                      tone="neutral"
                      label={processing === 'waiting_budget' ? '정리 대기' : processing === 'problem' ? '정리 문제' : '정리 중'}
                    />
                  </View>
                  <Text style={[type.caption, styles.secondary]}>아직 정리 전이에요. 직접 메모나 분류를 더할 수는 있어요.</Text>
                  <MemoSection memo={detail.snapshot.memo} onSave={saveMemo} variant="bare" />
                  {addClass}
                </View>
              )
            )}
            {editable && <SupplementCards detail={detail} />}
            {!memoRow &&
              !problem &&
              (detail.snapshot.organization || !editable || detail.processing === 'done') &&
              (editable || detail.snapshot.memo) && (
                <MemoSection memo={detail.snapshot.memo} onSave={editable ? saveMemo : undefined} />
              )}
            {detail.source === 'recent' && detail.snapshot.organization && (
              // 오프라인 사본에서는 정리 정보 수정을 할 수 없다(B2 120:1102).
              <Button kind="secondary" label="정리 정보 수정 · 연결되면 할 수 있어요" disabled style={styles.offline} />
            )}
            {detail.snapshot.kind === 'text' && (
              <>
                {/* 단순한 화면: 정리된 정보 카드에 제목이 있으면 같은 제목을 한 번 더 쓰지 않는다. */}
                {!(features.simpleUi && detail.snapshot.organization) && (
                  <Text style={[type.heading, styles.primary]}>{detail.snapshot.title}</Text>
                )}
                <Text style={[type.label, styles.muted]}>원본 텍스트</Text>
                <Text style={[type.body, styles.primary, styles.card]} selectable>
                  {detail.snapshot.text}
                </Text>
              </>
            )}
          </>
        )}
      </ScrollView>
      {enrich?.action && (
        // 단서 보완 실패·보완 후에도 정하지 못함의 아래 버튼 줄(S5 109:979·S6 109:1019). 왼쪽 절반(나중에)은 기능이 없어 비워 둔다.
        <View style={styles.enrichFooter}>
          <View style={styles.enrichHalf} />
          <Button label={enrich.action.label} onPress={enrich.action.onPress} style={styles.enrichHalf} />
        </View>
      )}
      {deletion.element}
      {menuOpen && <MoreMenu items={menuItems} onClose={() => setMenuOpen(false)} />}
      {photosResult && <PhotosToast result={photosResult} onRetry={() => void savePhotos()} onClose={() => setPhotosResult(null)} />}
      <EnrichSheet materialId={id} item={enriching} onClose={() => setEnriching(null)} onAdded={() => setReload((n) => n + 1)} />
    </View>
  );
}

/** 링크 주소의 호스트(jeju-bookshop.example.kr). 읽을 수 없으면 주소 그대로 */
function host(url?: string) {
  try {
    return url ? new URL(url).host || url : '';
  } catch {
    return url ?? '';
  }
}

const styles = StyleSheet.create({
  enrichFooter: { flexDirection: 'row', gap: space.s10, paddingHorizontal: space.s16, paddingBottom: space.s24 },
  enrichHalf: { flex: 1 },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s24, gap: space.s14 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  warn: { color: colors.statusWarnText },
  danger: { color: colors.statusDangerText },
  action: { color: colors.actionPrimary },
  grow: { flex: 1 },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: space.s32 },
  /** 흰 카드(테두리 없음, D10·B2·B7) */
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  reviewLine: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  retryRow: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  preview: { width: '100%', borderRadius: radius.panel, backgroundColor: colors.bgWallpaper, overflow: 'hidden' },
  placeholder: { height: size.preview, alignItems: 'center', justifyContent: 'center' },
  pendingHead: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  offline: { opacity: offlineOpacity },
  memoBare: { gap: space.s6, borderTopColor: colors.borderSubtle, borderTopWidth: size.border, paddingTop: space.s8 },
  memoInput: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.input,
    padding: space.s10,
    color: colors.textPrimary,
    minHeight: size.button,
    textAlignVertical: 'top',
  },
  memoActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: space.s20 },
  /** 묶음 안내(N3 58:748) */
  kept: { backgroundColor: colors.statusNeutralBg, borderRadius: radius.card, padding: space.s14, gap: space.s10 },
  keptActions: { flexDirection: 'row', gap: space.s8 },
});
