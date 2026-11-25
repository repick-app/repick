import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { Fragment, useEffect, useState } from 'react';
import { Image, Linking, Pressable, ScrollView, Share, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import { copyText, mapLaunch } from '../../core/naverMap';
import type {
  ShareContent,
  ShareEntry,
  ShareOption,
  ShareOptions,
  SharePage,
  SharePreview,
  ShareSelection,
} from '../../core/store';
import { Band, BottomSheet, Button, StatusBadge, Toggle } from '../../design';
import { useFixture } from '../../fixture';
import { Icon } from '../../icons';
import { colors, heldOpacity, offlineOpacity, radius, screenTop, sheet, size, space, type } from '../../ui';

/** 받는 사람에게 보이는 근거 종류. 공유 웹(ShareWebController.BASIS)과 같은 문구다. */
const BASIS: Record<string, string> = {
  original: '원본에서 읽음',
  inferred: 'AI 추정',
  searched: '검색으로 찾음',
  user: '공유한 사람이 고침',
};

const KIND_LABEL: Record<string, string> = { text: '글', link: '링크', image: '사진' };

type SharedMap = NonNullable<ShareContent['map']>;

/** 지도 정보의 근거 구분과 여는 버튼. 공유 웹(ShareWebController.MAP_BASIS·MAP_ACTION)과 같은 문구다. */
const MAP_BASIS: Record<SharedMap['kind'], string> = {
  map_link: '공유한 사람이 확인한 지도 링크',
  coordinate: '좌표 위치 · 가게 상세 정보가 아니에요',
  search_clue: '정확한 지점 모름 · 검색 결과가 이 장소라는 뜻은 아니에요',
};
const MAP_ACTION: Record<SharedMap['kind'], string> = {
  map_link: '네이버 지도에서 보기',
  coordinate: '지도에 위치 표시',
  search_clue: '지도에서 검색',
};

/** 미리보기 아래 안내: 넣은 것과 넣지 않은 것. 조사는 마지막 말에 맞춘다(받침이 있으면 을·은). */
function includedCaption(ai: boolean, memo: boolean, map: boolean) {
  const all = [
    { name: 'AI 설명', on: ai, batchim: true },
    { name: '내 메모', on: memo, batchim: false },
    { name: '지도 정보', on: map, batchim: false },
  ];
  const list = (on: boolean, withBatchim: string, without: string) => {
    const picked = all.filter((o) => o.on === on);
    if (picked.length === 0) return '';
    return `${picked.map((o) => o.name).join('·')}${picked[picked.length - 1].batchim ? withBatchim : without}`;
  };
  const yes = list(true, '을', '를');
  const no = list(false, '은', '는');
  return [yes && `${yes} 넣었어요.`, no && `${no} 넣지 않았어요.`].filter(Boolean).join(' ');
}

const day = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

/** 링크 줄·갱신 안내에 쓰는 짧은 링크(…/s/7Kq2) */
const shortUrl = (url: string) => `…/s/${url.slice(-4)}`;

const titleOf = (o: ShareOption) =>
  (o.material.title ?? o.material.preview ?? '').split('\n')[0] || KIND_LABEL[o.material.kind];

/** 공유한 항목의 이름(자료 고르기 목록에 없으면 항목 내용으로) */
const entryTitle = (e: ShareEntry, options: ShareOptions | null) => {
  const o = options?.materials.find((m) => m.material.id === e.materialId);
  return o ? titleOf(o) : (e.linkTitle ?? e.text?.split('\n')[0] ?? e.url ?? KIND_LABEL[e.kind]);
};

type Step =
  | { kind: 'loading' }
  | { kind: 'unavailable' }
  | { kind: 'select' }
  | { kind: 'preview'; preview: SharePreview }
  | { kind: 'done'; page: SharePage }
  | { kind: 'manage'; page: SharePage }
  | { kind: 'refresh'; page: SharePage; preview: SharePreview | null };

type Failure = { title: string; body: string; bodyLabel?: string; retry: () => void };

/** 링크 만들기·갱신 실패 문구(Figma 공유 S7 70:1042) */
const FAILURE = {
  create: { title: '링크를 만들지 못했어요', body: '고른 자료와 미리보기는 그대로예요. 아직 아무것도 공개되지 않았어요.' },
  refresh: {
    title: '공유 내용을 갱신하지 못했어요',
    body: '받는 사람에게는 이전 내용이 그대로 보여요. 공개 보류·제외한 자료는 계속 숨겨져 있어요.',
    // 보이는 글은 시안 문구, 읽어 주는 이름은 기존 문구다.
    bodyLabel: '받는 사람에게는 이전 내용이 그대로 보여요. 공개 보류·제외한 자료와 숨긴 지도 정보는 계속 숨겨져 있어요.',
  },
};

/** 공유 페이지: 자료 고르기 → 미리보기 → 링크 만들기, 활성 공유가 있으면 ‘공유 관리’ */
export default function TargetShare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const insets = useSafeAreaInsets();
  const fixture = useFixture();
  const flow = fixture?.shareFlow;
  const [step, setStep] = useState<Step>(() => {
    if (!flow) return { kind: 'loading' };
    const page = fixture?.share || null;
    if (!page) return flow.step === 'preview' && flow.preview ? { kind: 'preview', preview: flow.preview } : { kind: 'select' };
    if (flow.step === 'done') return { kind: 'done', page };
    if (flow.step === 'refresh') return { kind: 'refresh', page, preview: flow.preview ?? null };
    return { kind: 'manage', page };
  });
  const [options, setOptions] = useState<ShareOptions | null>(flow?.options ?? null);
  // 재공유도 선택을 미리 채우지 않는다(화면을 열 때마다 비어 있다).
  const [selected, setSelected] = useState<string[]>(flow?.selected ?? []);
  const [includeAi, setIncludeAi] = useState(flow?.include?.ai ?? false);
  const [includeMemo, setIncludeMemo] = useState(flow?.include?.memo ?? false);
  const [includeMap, setIncludeMap] = useState(flow?.include?.map ?? false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(
    flow?.failure ? { ...FAILURE[flow.failure], retry: () => {} } : null,
  );
  const [notice, setNotice] = useState<string | null>(null);
  const [ending, setEnding] = useState(flow?.ending != null);
  const [endFailed, setEndFailed] = useState(flow?.ending === 'failed');

  useEffect(() => {
    if (fixture) return;
    let current = true;
    void (async () => {
      const [status, loaded] = await Promise.all([store.shareStatus(id), store.shareOptions(id)]);
      if (!current) return;
      if (status === 'unavailable' || loaded === 'unavailable') return setStep({ kind: 'unavailable' });
      setOptions(loaded);
      setStep(status.page ? { kind: 'manage', page: status.page } : { kind: 'select' });
    })();
    return () => {
      current = false;
    };
  }, [id, fixture]);

  const selection = (materialIds = selected): ShareSelection => ({ materialIds, includeAi, includeMemo, includeMap });

  async function preview(materialIds = selected) {
    setBusy(true);
    setFailure(null);
    try {
      setStep({ kind: 'preview', preview: await store.previewShare(id, selection(materialIds)) });
    } catch {
      setFailure({
        title: '미리보기를 만들지 못했어요',
        body: '고른 자료는 그대로예요. 아직 아무것도 공개되지 않았어요.',
        retry: () => void preview(materialIds),
      });
    } finally {
      setBusy(false);
    }
  }

  async function create(current: SharePreview) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      const page = await store.createShare(id, selection(), current.fingerprint);
      if (page === 'stale') {
        // 미리본 뒤 내용이 바뀌었다. 바뀐 내용을 다시 보여 주고 확인을 받는다.
        setStep({ kind: 'preview', preview: await store.previewShare(id, selection()) });
        setNotice('미리보기 뒤에 내용이 바뀌었어요. 바뀐 내용을 확인하고 다시 링크를 만들어 주세요.');
      } else {
        setStep({ kind: 'done', page });
      }
    } catch {
      setFailure({ ...FAILURE.create, retry: () => void create(current) });
    } finally {
      setBusy(false);
    }
  }

  /**
   * 갱신 미리보기: 지금 공개 중인 자료와 같은 선택(AI 설명·메모 포함 여부도 같게)에서 시작한다.
   * 새로 생긴 자료와 확인이 끝난 보류 자료는 직접 골라야 들어간다.
   */
  async function startRefresh(page: SharePage) {
    // 고를 수 있는지(확인 중·제외)는 지금 상태로 다시 읽는다.
    const fresh = await store.shareOptions(id);
    if (fresh !== 'unavailable') setOptions(fresh);
    const selectable = new Set(
      (fresh === 'unavailable' ? options : fresh)?.materials.filter((o) => o.selectable).map((o) => o.material.id),
    );
    const base = page.content.entries.map((e) => e.materialId).filter((m) => selectable.has(m));
    setIncludeAi(page.content.includeAi);
    setIncludeMemo(page.content.includeMemo);
    setIncludeMap(page.content.includeMap);
    setSelected(base);
    setStep({ kind: 'refresh', page, preview: null });
    void previewRefresh(page, base, page.content.includeAi, page.content.includeMemo, page.content.includeMap);
  }

  async function previewRefresh(
    page: SharePage,
    materialIds: string[],
    ai = includeAi,
    memo = includeMemo,
    map = includeMap,
  ) {
    setFailure(null);
    if (materialIds.length === 0) return setStep({ kind: 'refresh', page, preview: null });
    setBusy(true);
    try {
      const next = await store.previewShare(id, { materialIds, includeAi: ai, includeMemo: memo, includeMap: map });
      setStep({ kind: 'refresh', page, preview: next });
    } catch {
      setFailure({
        title: '미리보기를 만들지 못했어요',
        body: '받는 사람에게는 지금 내용이 그대로 보여요.',
        retry: () => void previewRefresh(page, materialIds, ai, memo, map),
      });
    } finally {
      setBusy(false);
    }
  }

  async function refresh(page: SharePage, current: SharePreview) {
    setBusy(true);
    setFailure(null);
    setNotice(null);
    try {
      const done = await store.refreshShare(id, selection(), current.fingerprint);
      if (done === 'stale') {
        setStep({ kind: 'refresh', page, preview: await store.previewShare(id, selection()) });
        setNotice('미리보기 뒤에 내용이 바뀌었어요. 바뀐 내용을 확인하고 다시 갱신해 주세요.');
        return;
      }
      // 갱신한 뒤 남은 바뀐 내용(고르지 않은 새 자료 등)을 다시 읽는다.
      const status = await store.shareStatus(id);
      setStep({ kind: 'manage', page: status !== 'unavailable' && status.page ? status.page : done });
    } catch {
      setFailure({ ...FAILURE.refresh, retry: () => void refresh(page, current) });
    } finally {
      setBusy(false);
    }
  }

  async function end() {
    setBusy(true);
    setEndFailed(false);
    try {
      await store.endShare(id);
    } catch {
      setEndFailed(true);
      return;
    } finally {
      setBusy(false);
    }
    setEnding(false);
    router.back();
  }

  function back() {
    setFailure(null);
    setNotice(null);
    if (step.kind === 'preview') setStep({ kind: 'select' });
    else if (step.kind === 'refresh') setStep({ kind: 'manage', page: step.page });
    else router.back();
  }

  const titles: Partial<Record<Step['kind'], string>> = {
    select: '공유할 자료 고르기',
    preview: '미리보기',
    manage: '공유 관리',
    refresh: '갱신 미리보기',
  };
  const title = titles[step.kind] ?? '공유 페이지';

  /** 미리보기 경고(원본에 다른 대상도 보임). ‘이 자료 빼기’는 고른 자료에서 빼고 다시 미리본다. */
  const warnings = (preview: SharePreview, drop: (rest: string[]) => void) =>
    preview.warnings.map((w) => {
      const name = options?.materials.find((o) => o.material.id === w.materialId);
      const others = w.alsoShows.join('·');
      return (
        <Band
          key={w.materialId}
          tone="warn"
          icon="alert-tri"
          toneBody
          medium
          title={`${name ? titleOf(name) : '고른 자료'}에 ${others}도 함께 보여요`}
          body={`원본 전체가 그대로 공개돼요. ${others} 부분을 가리거나 잘라 주지 않아요.`}
        >
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              const rest = selected.filter((m) => m !== w.materialId);
              setSelected(rest);
              drop(rest);
            }}
          >
            <Text style={[type.label, styles.action]}>이 자료 빼기</Text>
          </Pressable>
        </Band>
      );
    });

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <Pressable onPress={back} accessibilityRole="button" style={styles.header} hitSlop={8}>
          <Icon name="back-bold" size={size.icon} color={colors.textPrimary} />
          <Text style={[type.heading, styles.title]}>{title}</Text>
        </Pressable>
        {failure && <FailureBanner failure={failure} busy={busy} />}
        {notice && <Band tone="warn" title={notice} />}
        {step.kind === 'loading' && <Text style={[type.body, styles.muted]}>불러오는 중…</Text>}
        {step.kind === 'unavailable' && (
          <Text style={[type.body, styles.muted]}>지금은 공유 페이지를 열 수 없어요. 연결을 확인해 주세요.</Text>
        )}
        {step.kind === 'select' && options && (
          <Select
            options={options}
            selected={selected}
            toggle={(m) => setSelected((s) => (s.includes(m) ? s.filter((x) => x !== m) : [...s, m]))}
            includeAi={includeAi}
            setIncludeAi={setIncludeAi}
            includeMemo={includeMemo}
            setIncludeMemo={setIncludeMemo}
            includeMap={includeMap}
            setIncludeMap={setIncludeMap}
          />
        )}
        {step.kind === 'preview' && (
          <>
            <Text style={[type.label, styles.secondary]}>2/2 · 받는 사람에게 이렇게 보여요</Text>
            {warnings(step.preview, (rest) => (rest.length === 0 ? setStep({ kind: 'select' }) : void preview(rest)))}
            <View style={styles.frame}>
              <PageView content={step.preview.content} day={day(new Date().toISOString())} />
            </View>
            <Text style={[type.caption, styles.mutedText]}>{includedCaption(includeAi, includeMemo, includeMap)}</Text>
          </>
        )}
        {step.kind === 'done' && <Done page={step.page} />}
        {step.kind === 'refresh' && (
          <Refresh
            page={step.page}
            preview={step.preview}
            options={options}
            selected={selected}
            busy={busy}
            toggle={(m) => {
              const next = selected.includes(m) ? selected.filter((x) => x !== m) : [...selected, m];
              setSelected(next);
              void previewRefresh(step.page, next);
            }}
            warnings={step.preview ? warnings(step.preview, (rest) => void previewRefresh(step.page, rest)) : null}
          />
        )}
        {step.kind === 'manage' && (
          <Manage page={step.page} options={options} refresh={() => void startRefresh(step.page)} />
        )}
      </ScrollView>
      {step.kind === 'refresh' && (
        <View style={[styles.footer, styles.pair]}>
          <Button kind="secondary" label="취소" style={styles.grow} onPress={back} />
          <Button
            label="공유 내용 갱신"
            style={styles.grow}
            disabled={busy || !step.preview}
            onPress={() => step.preview && void refresh(step.page, step.preview)}
          />
        </View>
      )}
      {step.kind === 'select' && (
        <View style={styles.footer}>
          <Button
            label={`미리보기 · 자료 ${selected.length}개`}
            disabled={selected.length === 0 || busy}
            onPress={() => void preview()}
          />
        </View>
      )}
      {step.kind === 'preview' && (
        <View style={[styles.footer, styles.pair]}>
          <Button kind="secondary" label="선택 고치기" style={styles.grow} onPress={back} />
          <Button label="링크 만들기" style={styles.grow} disabled={busy} onPress={() => void create(step.preview)} />
        </View>
      )}
      {step.kind === 'done' && (
        <View style={styles.footer}>
          <Button kind="text" label="공유 관리로" onPress={() => setStep({ kind: 'manage', page: step.page })} />
        </View>
      )}
      {step.kind === 'manage' && (
        <View style={styles.footer}>
          <Pressable
            style={styles.textAction}
            onPress={() => {
              setEndFailed(false);
              setEnding(true);
            }}
            accessibilityRole="button"
          >
            <Text style={[type.bodyStrong, styles.danger]}>공유 종료</Text>
          </Pressable>
        </View>
      )}
      <BottomSheet
        visible={ending}
        onClose={() => setEnding(false)}
        title="공유를 종료할까요?"
        variant="card"
        scrim={colors.scrimDim}
      >
        {endFailed && (
          <FailureBanner
            failure={{ title: '공유를 종료하지 못했어요', body: '링크가 아직 열려 있어요. 받는 사람이 지금도 볼 수 있어요.', retry: end }}
            busy={busy}
          />
        )}
        <View style={[styles.notes, styles.sheetNotes]}>
          <Text style={[type.caption, styles.secondary]}>· 이 링크에는 ‘공유가 종료되었습니다’만 보여요.</Text>
          <Text style={[type.caption, styles.secondary]}>
            · 종료한 링크는 다시 살릴 수 없어요. 다시 공유하면 자료를 고르고 새 링크를 만들어요.
          </Text>
          <Text style={[type.caption, styles.secondary]}>· 받는 사람이 이미 저장하거나 캡처한 내용은 회수할 수 없어요.</Text>
          <Text style={[type.caption, styles.secondary]}>· 보관함의 자료와 대상은 그대로예요.</Text>
        </View>
        {!endFailed && <Button kind="danger" label="공유 종료" disabled={busy} onPress={end} />}
        <Pressable style={styles.textAction} onPress={() => setEnding(false)} accessibilityRole="button">
          <Text style={[type.bodyStrong, styles.action]}>취소</Text>
        </Pressable>
      </BottomSheet>
    </View>
  );
}

/** 공유 관리(Figma 공유 S4): 상태·링크, 공개 보류, 공유한 뒤 바뀐 내용, 지금 받는 사람에게 보이는 자료 */
function Manage({ page, options, refresh }: { page: SharePage; options: ShareOptions | null; refresh: () => void }) {
  // content는 받는 사람에게 지금 보이는 내용이다(제외·보류와 그 자료에서만 나온 이름·종류는 서버가 이미 뺐다).
  const shown = page.content;
  const held = page.held;
  const added = page.changes.filter((c) => c.kind === 'added').length;
  const summary = [
    added > 0 && `새 자료 ${added}개`,
    page.changes.some((c) => c.kind === 'released') && '연결을 확인한 자료',
    page.changes.some((c) => c.kind === 'updated') && '자료 내용 수정',
    page.changes.some((c) => c.kind === 'memo') && '대상 메모 수정',
    page.changes.some((c) => c.kind === 'target') && '대상 이름·종류 수정',
    page.changes.some((c) => c.kind === 'map') && '지도 정보 수정',
  ].filter(Boolean);
  const refreshed = page.updatedAt !== page.createdAt;
  return (
    <>
      <View style={styles.row}>
        <StatusBadge tone="info" label="공유 중" />
        <Text style={[type.caption, styles.secondary, styles.grow]}>
          {day(page.updatedAt)} {refreshed ? '갱신' : '만듦'} · 공개 자료 {shown.entries.length}
          {held.length > 0 ? ` · 보류 ${held.length}` : ''}
          {page.mapHidden ? ' · 지도 정보 숨김' : ''}
        </Text>
      </View>
      <LinkRow url={page.url} label={shortUrl(page.url)} send />
      {page.mapHidden && (
        <Band
          tone="warn"
          icon="eyeoff"
          toneBody
          medium
          title="잘못된 지도 정보를 숨겼어요"
          body="잘못된 것으로 확인한 지도 정보를 받는 사람 화면에서 바로 숨겼어요. 사진과 다른 자료는 그대로 보여요."
        >
          {/* 고친 지도 정보는 늘 ‘바뀐 내용’에도 잡혀 갱신 미리보기 버튼은 그 상자에 하나만 둔다. */}
          <Text style={[type.caption, styles.warnText]}>고친 지도 정보는 갱신해야 다시 보여요.</Text>
        </Band>
      )}
      {held.length > 0 && (
        <Band
          tone="warn"
          icon="eyeoff"
          toneBody
          medium
          title={`자료 ${held.length}개를 공개 보류 중이에요`}
          body={`${held.length === 1 ? entryTitle(held[0], options) : '자료들'}이 이 대상이 맞는지 확인이 필요해 받는 사람에게 숨겼어요. 확인한 뒤 갱신하면 다시 보여요.`}
        >
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              held.length === 1
                ? router.push({ pathname: '/material/[id]', params: { id: held[0].materialId } })
                : router.push('/review')
            }
          >
            <Text style={[type.label, styles.action]}>연결 확인하기</Text>
          </Pressable>
        </Band>
      )}
      {page.changes.length > 0 && (
        <Band
          tone="info"
          icon="info-bold"
          toneBody
          medium
          title={`공유한 뒤 바뀐 내용 ${page.changes.length}`}
          body={`${summary.join(' · ')}. 갱신하기 전까지 공유 페이지는 그대로예요.`}
        >
          <Button kind="secondary" label="갱신 미리보기" style={styles.inline} onPress={refresh} />
        </Band>
      )}
      <Text style={[type.label, styles.mutedText]}>지금 받는 사람에게 보이는 자료</Text>
      {shown.entries.length > 0 ? (
        <View style={styles.frame}>
          <PageView content={shown} day={day(page.updatedAt)} />
        </View>
      ) : (
        <Text style={[type.caption, styles.secondary]}>
          모든 자료를 공개 보류 중이라 받는 사람에게는 ‘공유 내용을 확인 중입니다’만 보여요.
        </Text>
      )}
      {held.map((e) => (
        <View key={e.id} style={[styles.card, styles.held]}>
          <Thumb label={KIND_LABEL[e.kind]} />
          <View style={styles.cardBody}>
            <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
              {entryTitle(e, options)}
            </Text>
            <Text style={[type.caption, styles.secondary]}>받는 사람에게 숨김</Text>
            <StatusBadge tone="warn" label="공개 보류" />
          </View>
        </View>
      ))}
    </>
  );
}

/** 갱신 미리보기(Figma 공유 S5): 새로 생긴 자료는 고른 것만 넣고, 바뀌는 내용과 받는 사람 화면을 보여 준다. */
function Refresh(props: {
  page: SharePage;
  preview: SharePreview | null;
  options: ShareOptions | null;
  selected: string[];
  busy: boolean;
  toggle: (id: string) => void;
  warnings: React.ReactNode;
}) {
  const { page, preview, options, selected } = props;
  const option = (m: string | null | undefined) => options?.materials.find((o) => o.material.id === m);
  const name = (m: string | null | undefined) => {
    const o = option(m);
    return o ? titleOf(o) : '자료';
  };
  // 넣을 수 있는 새 자료: 연결됐지만 공유에 없는 자료, 확인이 끝난 보류 자료
  const pickable = page.changes.filter((c) => (c.kind === 'added' || c.kind === 'released') && option(c.materialId)?.selectable);
  // 보류 자료 중 이번에 넣지 않는 것(아직 확인 중이라 고를 수 없거나 고르지 않음)은 새 버전에서 빠진다.
  // 확인이 끝나면 다음 갱신에서 새 자료로 다시 넣을 수 있다.
  const dropped = page.held.filter((e) => !selected.includes(e.materialId));
  type Line = { tag: string; text: string; neutral?: boolean };
  const lines: Line[] = [
    ...pickable
      .filter((c) => selected.includes(c.materialId!))
      .map((c) =>
        c.kind === 'released'
          ? { tag: '다시 공개', text: `${name(c.materialId)} · 연결을 확인했어요` }
          : { tag: '추가', text: name(c.materialId) },
      ),
    ...page.changes
      .filter((c) => c.kind === 'updated')
      .map((c) => ({ tag: '바뀜', text: `${name(c.materialId)} · 저장한 내용이 바뀌었어요` })),
    ...(page.changes.some((c) => c.kind === 'memo') ? [{ tag: '바뀜', text: '대상 메모 수정' }] : []),
    ...(page.changes.some((c) => c.kind === 'target') ? [{ tag: '바뀜', text: '대상 이름·종류 수정' }] : []),
    ...(page.changes.some((c) => c.kind === 'map') ? [{ tag: '바뀜', text: '지도 정보 수정' }] : []),
    ...dropped.map((e) => ({
      tag: '넣지 않음',
      text: `${entryTitle(e, options)} · ${pickable.some((c) => c.materialId === e.materialId) ? '고르지 않아' : '연결 확인 중이라'} 이번 갱신에서 빠져요`,
      neutral: true,
    })),
  ];
  return (
    <>
      <Text style={[type.caption, styles.secondary]}>고른 변경만 지금 링크({shortUrl(page.url)})에 반영돼요.</Text>
      {pickable.length > 0 && (
        <View style={[styles.box, styles.boxDense]}>
          <Text style={[type.label, styles.mutedText]}>새로 생긴 자료 · 고른 것만 공개</Text>
          {pickable.map((c) => {
            const checked = selected.includes(c.materialId!);
            const o = option(c.materialId)!;
            return (
              <Pressable
                key={c.materialId}
                style={styles.pickRow}
                disabled={props.busy}
                onPress={() => props.toggle(c.materialId!)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
              >
                <Icon
                  name={checked ? 'chk-22' : 'box-22'}
                  size={size.check}
                  color={checked ? colors.actionPrimary : colors.textMuted}
                />
                <View style={styles.textCol}>
                  <Text style={[type.body, styles.primary]}>{titleOf(o)}</Text>
                  <Text style={[type.caption, styles.secondary]}>
                    {c.kind === 'released' ? '연결을 확인했어요 · 고르면 다시 공개돼요' : `${KIND_LABEL[o.material.kind]} · ${day(o.material.savedAt)}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={[styles.box, styles.boxDense]}>
        <Text style={[type.label, styles.mutedText]}>바뀌는 내용</Text>
        {lines.length === 0 && <Text style={[type.caption, styles.secondary]}>고른 변경이 없어요.</Text>}
        {lines.map((l, i) => (
          <View key={i} style={styles.row}>
            <StatusBadge tone={l.neutral ? 'neutral' : 'info'} label={l.tag} />
            <Text style={[type.body, styles.primary, styles.grow]}>{l.text}</Text>
          </View>
        ))}
      </View>
      {props.warnings}
      {preview ? (
        <>
          <Text style={[type.label, styles.action]}>받는 사람 화면 미리보기 · 자료 {preview.content.entries.length}</Text>
          <View style={styles.frame}>
            <PageView content={preview.content} day={day(new Date().toISOString())} />
          </View>
        </>
      ) : (
        selected.length === 0 && <Text style={[type.caption, styles.secondary]}>공개할 자료를 하나 이상 골라 주세요.</Text>
      )}
    </>
  );
}

/** 실패 띠(Figma 공유 S7 70:1042): 문제 띠 + ‘다시 시도’ */
function FailureBanner({ failure, busy }: { failure: Failure; busy: boolean }) {
  return (
    <Band tone="danger" icon="alert-tri" toneBody medium title={failure.title} body={failure.body} bodyLabel={failure.bodyLabel}>
      <Button label="다시 시도" style={styles.inline} disabled={busy} onPress={failure.retry} />
    </Band>
  );
}

/** 썸네일이 없을 때 종류 이름을 쓰는 48 썸네일 */
function Thumb({ label }: { label: string }) {
  return (
    <View style={styles.thumb}>
      <Text style={[type.caption, styles.mutedText]}>{label}</Text>
    </View>
  );
}

function Select(props: {
  options: ShareOptions;
  selected: string[];
  toggle: (id: string) => void;
  includeAi: boolean;
  setIncludeAi: (v: boolean) => void;
  includeMemo: boolean;
  setIncludeMemo: (v: boolean) => void;
  includeMap: boolean;
  setIncludeMap: (v: boolean) => void;
}) {
  const { options, selected, toggle } = props;
  return (
    <>
      <Text style={[type.label, styles.secondary]}>1/2 · {options.targetName ?? '이름 없는 대상'}</Text>
      {options.materials.length > 0 ? (
        <View style={styles.list}>
          {options.materials.map((o) => {
            const checked = selected.includes(o.material.id);
            return (
              <Pressable
                key={o.material.id}
                style={[styles.card, !o.selectable && styles.dimmed]}
                disabled={!o.selectable}
                onPress={() => toggle(o.material.id)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked, disabled: !o.selectable }}
              >
                <Icon name={checked ? 'chk' : 'box'} size={size.icon} color={checked ? colors.actionPrimary : colors.textMuted} />
                {o.material.thumbnail ? (
                  <Image source={o.material.thumbnail} style={styles.thumb} />
                ) : (
                  <Thumb label={KIND_LABEL[o.material.kind]} />
                )}
                <View style={styles.cardBody}>
                  <Text style={[type.bodyStrong, styles.primary]} numberOfLines={1}>
                    {titleOf(o)}
                  </Text>
                  <Text style={[type.caption, styles.secondary]}>
                    {o.selectable ? `${KIND_LABEL[o.material.kind]} · ${day(o.material.savedAt)}` : '이 대상인지 확인 중이라 고를 수 없어요'}
                  </Text>
                  {o.selectable && o.alsoShows.length > 0 && <StatusBadge tone="warn" label={`${o.alsoShows.join('·')}도 함께 보여요`} />}
                </View>
              </Pressable>
            );
          })}
        </View>
      ) : (
        <Text style={[type.caption, styles.secondary]}>연결된 자료가 없어 공유할 수 없어요.</Text>
      )}
      <View style={styles.box}>
        <Text style={[type.label, styles.mutedText]}>함께 보여줄 정보 · 기본은 꺼져 있어요</Text>
        {/* 지도 정보가 없는 대상은 켤 수 없어 줄을 두지 않는다(S1 69:922). */}
        {options.map && (
          <View style={styles.toggleRow}>
            <View style={styles.textCol}>
              <Text style={[type.body, styles.primary]}>지도 정보</Text>
              <Text style={[type.caption, styles.secondary]}>장소명 · 주소 · 네이버 지도 링크</Text>
            </View>
            <Toggle compact value={props.includeMap} onValueChange={props.setIncludeMap} label="지도 정보" />
          </View>
        )}
        <View style={styles.toggleRow}>
          <View style={styles.textCol}>
            <Text style={[type.body, styles.primary]}>AI가 정리한 설명</Text>
            <Text style={[type.caption, styles.secondary]}>받는 사람에게 ‘AI 설명·추정 포함’으로 표시돼요</Text>
          </View>
          <Toggle compact value={props.includeAi} onValueChange={props.setIncludeAi} label="AI가 정리한 설명" />
        </View>
        <View style={styles.toggleRow}>
          <View style={styles.textCol}>
            <Text style={[type.body, styles.primary]}>내 메모</Text>
            <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
              {options.memo ?? '이 대상에 남긴 메모가 없어요'}
            </Text>
          </View>
          <Toggle
            compact
            value={props.includeMemo}
            onValueChange={props.setIncludeMemo}
            disabled={!options.memo}
            label="내 메모"
          />
        </View>
      </View>
      {props.includeMap && options.map && (
        <>
          <Text style={[type.label, styles.mutedText]}>미리보기에 보일 지도 정보</Text>
          <View style={[styles.frame, styles.boxDense]}>
            <MapView map={options.map} />
          </View>
          <Text style={[type.caption, styles.mutedText]}>
            좌표만 있는 장소는 ‘위치 표시’, 정확한 지점을 모르면 ‘지도에서 검색’으로 보여요. 받는 사람에게도 같은 구분이 보여요.
          </Text>
        </>
      )}
      <Text style={[type.caption, styles.mutedText]}>repick 계정 없이 링크로 볼 수 있어요. 링크를 받은 누구나 다시 전달할 수 있어요.</Text>
    </>
  );
}

function LinkRow({ url, label, send }: { url: string; label: string; send?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.linkRow}>
      <Icon name="link-18" size={size.icon18} color={colors.textPrimary} />
      {/* 보이는 글은 시안의 짧은 링크, 읽어 주는 이름은 기존처럼 전체 주소다. */}
      <Text style={[type.body, styles.primary, styles.grow]} numberOfLines={1} accessibilityLabel={url}>
        {label}
      </Text>
      <Pressable
        onPress={async () => {
          await Clipboard.setStringAsync(url);
          setCopied(true);
        }}
        accessibilityRole="button"
        hitSlop={8}
      >
        <Text style={[type.bodyStrong, styles.action]}>{copied ? '복사했어요' : '복사'}</Text>
      </Pressable>
      {send && (
        <Pressable onPress={() => void Share.share({ message: url })} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.bodyStrong, styles.action]}>보내기</Text>
        </Pressable>
      )}
    </View>
  );
}

/** 링크 만들기 완료(Figma 공유 S3). ‘공유 관리로’는 화면 바닥에 둔다. */
function Done({ page }: { page: SharePage }) {
  return (
    <>
      <View style={styles.doneBox}>
        <Icon name="okc" size={size.icon36} color={colors.actionPrimary} />
        <Text style={[type.heading, styles.primary, styles.center]}>공유 페이지를 만들었어요</Text>
        <Text style={[type.body, styles.secondary, styles.center]}>
          미리보기와 같은 자료 {page.content.entries.length}개가 공개돼요.
        </Text>
      </View>
      <LinkRow url={page.url} label={`repick 공유 링크 · ${shortUrl(page.url)}`} />
      <Button label="메시지·다른 앱으로 보내기" onPress={() => void Share.share({ message: page.url })} />
      <View style={styles.notes}>
        <Text style={[type.caption, styles.secondary]}>· 링크를 가진 누구나 열 수 있어요.</Text>
        <Text
          style={[type.caption, styles.secondary]}
          accessibilityLabel="· 보관함에서 고치거나 자료를 더해도 공유 페이지는 자동으로 바뀌지 않아요."
        >
          · 보관함에서 고치거나 자료를 더해도 공유 페이지는 자동으로 바뀌지 않아요. 바꾸려면 공유 관리에서 갱신해요.
        </Text>
        <Text style={[type.caption, styles.secondary]}>· 대상 하나에 공유 링크는 하나예요.</Text>
      </View>
    </>
  );
}

/** 근거 링크(출처·AI 설명 줄 뒤) */
function Evidence({ links }: { links: NonNullable<ShareEntry['source']>['evidence'] }) {
  return links.map((ev, i) => (
    <Text key={`${i}-${ev.url}`} style={styles.action} onPress={() => void Linking.openURL(ev.url)}>
      {' '}근거: {ev.title ?? ev.url}
    </Text>
  ));
}

/** 받는 사람 페이지와 같은 내용·문구(server templates/share/page.html). 모양은 Figma 공유 S2 69:954 */
function PageView({ content, day: when }: { content: ShareContent; day: string }) {
  const kinds = content.kinds.length > 0 ? `${content.kinds.join(' · ')} · ` : '';
  return (
    <>
      <Text style={[type.caption, styles.mutedText]}>repick으로 공유된 페이지 · 계정 없이 볼 수 있어요</Text>
      <Text style={[type.heading, styles.primary]}>{content.targetName ?? '이름 없는 대상'}</Text>
      <Text style={[type.caption, styles.secondary]}>
        {kinds}공유한 자료 {content.entries.length} · {when} 기준
      </Text>
      {content.map != null && (
        <View style={[styles.framed, styles.mapFramed]}>
          <MapView map={content.map} />
        </View>
      )}
      {content.memo != null && (
        <View style={styles.neutral}>
          <Text style={[type.label, styles.secondary]}>공유한 사람의 메모</Text>
          <Text style={[type.body, styles.primary]}>{content.memo}</Text>
        </View>
      )}
      {content.entries.map((e) => (
        <EntryView key={e.id} entry={e} />
      ))}
    </>
  );
}

/**
 * 지도 블록(받는 사람 페이지 page.html의 mapblock과 같은 문구, 모양은 Figma 공유 P6 78:966): 근거 구분, 한 줄(이름 · 주소 > 좌표 > 지역),
 * 여는 버튼, 웹 지도, 이름·주소 복사. 앱을 열지 못하면 웹 지도로 연다.
 */
function MapView({ map }: { map: SharedMap }) {
  const [copied, setCopied] = useState(false);
  const launch = mapLaunch(map);
  const line = copyText(map);
  return (
    <>
      <View style={styles.mapHead}>
        <Icon name="pin-16" color={colors.textSecondary} />
        <Text style={[type.label, styles.mutedText, styles.grow]}>위치 · {MAP_BASIS[map.kind]}</Text>
      </View>
      {line !== '' && <Text style={[type.body, styles.primary]}>{line}</Text>}
      <Button
        kind="secondary"
        label={MAP_ACTION[map.kind]}
        onPress={() => void Linking.openURL(launch.app).catch(() => Linking.openURL(launch.web).catch(() => {}))}
      />
      <View style={styles.mapLinks}>
        <Pressable onPress={() => void Linking.openURL(launch.web).catch(() => {})} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.action]}>웹 지도</Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            if (await Clipboard.setStringAsync(line).catch(() => false)) setCopied(true);
          }}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={[type.label, styles.action]}>{copied ? '복사했어요' : '이름·주소 복사'}</Text>
        </Pressable>
      </View>
    </>
  );
}

/** 공유한 항목. 사진 항목은 페이지 안에 평평하게 놓고(S2 69:958~69:963), 글·링크 항목은 테두리 상자에 담는다(공유 웹 S8 72:925). */
function EntryView({ entry: e }: { entry: ShareEntry }) {
  const Wrap = e.kind === 'image' ? Fragment : FramedEntry;
  return (
    <Wrap>
      {e.image && <Image source={e.image} style={styles.image} resizeMode="contain" accessibilityLabel="공유한 사진" />}
      {e.linkTitle != null && <Text style={[type.bodyStrong, styles.primary]}>{e.linkTitle}</Text>}
      {e.text != null && <Text style={[type.body, styles.primary]}>{e.text}</Text>}
      {e.url != null && (
        <Pressable onPress={() => void Linking.openURL(e.url!)} accessibilityRole="link">
          <Text style={[type.label, styles.action]}>{e.kind === 'link' ? e.url : '원본 링크 열기'}</Text>
        </Pressable>
      )}
      {e.linkFailed && (
        <View style={styles.notice}>
          <Text style={[type.caption, styles.warnText]}>원문 사이트가 지금 열리지 않아요. 저장된 내용만 보여드려요.</Text>
        </View>
      )}
      {e.source != null && (
        <Text style={[type.caption, styles.secondary]}>
          출처 · {e.source.value} · {BASIS[e.source.basis]}
          <Evidence links={e.source.evidence} />
        </Text>
      )}
      {e.source == null && e.url == null && (
        <Text style={[type.caption, styles.secondary]}>
          {e.camera ? '출처 정보 없음 · 공유한 사람이 직접 촬영' : '출처 정보 없음'}
        </Text>
      )}
      {e.ai != null && e.ai.length > 0 && (
        <View style={styles.neutral}>
          <Text style={[type.label, styles.secondary]}>AI가 정리한 설명 · 추정 포함</Text>
          {e.ai.map((l, i) => (
            <Text key={i} style={[type.body, styles.primary]}>
              <Text style={styles.mutedText}>{l.label} </Text>
              {l.value} <Text style={styles.mutedText}>{BASIS[l.basis]}</Text>
              <Evidence links={l.evidence} />
            </Text>
          ))}
        </View>
      )}
    </Wrap>
  );
}

function FramedEntry({ children }: { children: React.ReactNode }) {
  return <View style={styles.framed}>{children}</View>;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgPage },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s12, gap: space.s12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  mutedText: { color: colors.textMuted },
  muted: { color: colors.textMuted, textAlign: 'center', marginTop: space.s32 },
  action: { color: colors.actionPrimary },
  danger: { color: colors.statusDangerText },
  warnText: { color: colors.statusWarnText },
  center: { textAlign: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  grow: { flex: 1 },
  textCol: { flex: 1, gap: space.s2 },
  list: { gap: space.s8 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s12,
    paddingVertical: space.s10,
    ...sheet,
  },
  cardBody: { flex: 1, gap: space.s3 },
  /** 고를 수 없는 자료(S1 69:914 opacity-50) */
  dimmed: { opacity: offlineOpacity },
  held: { opacity: heldOpacity },
  thumb: {
    width: 48,
    height: 48,
    borderRadius: radius.thumb,
    backgroundColor: colors.bgWallpaper,
    alignItems: 'center',
    justifyContent: 'center',
  },
  box: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.panel,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s10,
  },
  boxDense: { gap: space.s8 },
  toggleRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  pickRow: { flexDirection: 'row', alignItems: 'center', gap: space.s10 },
  doneBox: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.panel,
    paddingHorizontal: space.s16,
    paddingVertical: space.s24,
    gap: space.s8,
    alignItems: 'center',
  },
  inline: { alignSelf: 'flex-start' },
  notes: { backgroundColor: colors.statusNeutralBg, borderRadius: radius.card, padding: space.s14, gap: space.s6 },
  sheetNotes: { borderRadius: radius.control },
  frame: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.panel,
    padding: space.s14,
    gap: space.s10,
  },
  neutral: { backgroundColor: colors.statusNeutralBg, borderRadius: radius.control, padding: space.s12, gap: space.s6 },
  framed: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    padding: space.s12,
    gap: space.s6,
  },
  mapFramed: { borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  mapHead: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  mapLinks: { flexDirection: 'row', alignItems: 'center', gap: space.s14 },
  notice: { backgroundColor: colors.statusWarnBg, borderRadius: 8, paddingHorizontal: space.s10, paddingVertical: space.s8 },
  image: { width: '100%', height: size.sharePreviewImage, borderRadius: radius.thumb, backgroundColor: colors.bgWallpaper },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    ...sheet,
  },
  footer: { paddingHorizontal: space.s16, paddingTop: space.s12, paddingBottom: space.s24 },
  pair: { flexDirection: 'row', gap: space.s8 },
  textAction: { alignItems: 'center' },
});
