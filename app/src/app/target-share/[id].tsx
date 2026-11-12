import Ionicons from '@expo/vector-icons/Ionicons';
import * as Clipboard from 'expo-clipboard';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Image, Linking, Modal, Pressable, ScrollView, Share, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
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
import { colors } from '../../ui';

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

type Failure = { title: string; body: string; retry: () => void };

/** 공유 페이지: 자료 고르기 → 미리보기 → 링크 만들기, 활성 공유가 있으면 ‘공유 관리’ */
export default function TargetShare() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [step, setStep] = useState<Step>({ kind: 'loading' });
  const [options, setOptions] = useState<ShareOptions | null>(null);
  // 재공유도 선택을 미리 채우지 않는다(화면을 열 때마다 비어 있다).
  const [selected, setSelected] = useState<string[]>([]);
  const [includeAi, setIncludeAi] = useState(false);
  const [includeMemo, setIncludeMemo] = useState(false);
  const [includeMap, setIncludeMap] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [ending, setEnding] = useState(false);
  const [endFailed, setEndFailed] = useState(false);

  useEffect(() => {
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
  }, [id]);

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
      setFailure({
        title: '링크를 만들지 못했어요',
        body: '고른 자료와 미리보기는 그대로예요. 아직 아무것도 공개되지 않았어요.',
        retry: () => void create(current),
      });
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
      setFailure({
        title: '공유 내용을 갱신하지 못했어요',
        body: '받는 사람에게는 이전 내용이 그대로 보여요. 공개 보류·제외한 자료와 숨긴 지도 정보는 계속 숨겨져 있어요.',
        retry: () => void refresh(page, current),
      });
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
        <View key={w.materialId} style={styles.warn}>
          <View style={styles.row}>
            <Ionicons name="warning-outline" size={18} color={colors.statusWarnText} />
            <Text style={styles.warnTitle}>
              {name ? titleOf(name) : '고른 자료'}에 {others}도 함께 보여요
            </Text>
          </View>
          <Text style={styles.warnBody}>원본 전체가 그대로 공개돼요. {others} 부분을 가리거나 잘라 주지 않아요.</Text>
          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={() => {
              const rest = selected.filter((m) => m !== w.materialId);
              setSelected(rest);
              drop(rest);
            }}
          >
            <Text style={styles.action}>이 자료 빼기</Text>
          </Pressable>
        </View>
      );
    });

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable onPress={back} accessibilityRole="button" style={styles.header} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={colors.textPrimary} />
          <Text style={styles.heading}>{title}</Text>
        </Pressable>
        {failure && <FailureBanner failure={failure} busy={busy} />}
        {notice && <Text style={styles.notice}>{notice}</Text>}
        {step.kind === 'loading' && <Text style={styles.muted}>불러오는 중…</Text>}
        {step.kind === 'unavailable' && <Text style={styles.muted}>지금은 공유 페이지를 열 수 없어요. 연결을 확인해 주세요.</Text>}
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
            <Text style={styles.step}>2/2 · 받는 사람에게 이렇게 보여요</Text>
            {warnings(step.preview, (rest) => (rest.length === 0 ? setStep({ kind: 'select' }) : void preview(rest)))}
            <View style={styles.frame}>
              <PageView content={step.preview.content} day={day(new Date().toISOString())} />
            </View>
            <Text style={styles.caption}>{includedCaption(includeAi, includeMemo, includeMap)}</Text>
          </>
        )}
        {step.kind === 'done' && <Done page={step.page} manage={() => setStep({ kind: 'manage', page: step.page })} />}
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
          <>
            <Manage page={step.page} options={options} refresh={() => void startRefresh(step.page)} />
            <Pressable
              style={styles.endButton}
              onPress={() => {
                setEndFailed(false);
                setEnding(true);
              }}
              accessibilityRole="button"
            >
              <Text style={styles.danger}>공유 종료</Text>
            </Pressable>
          </>
        )}
      </ScrollView>
      {step.kind === 'refresh' && (
        <View style={[styles.footer, styles.row]}>
          <Pressable style={[styles.secondary, styles.grow]} onPress={back} accessibilityRole="button">
            <Text style={styles.secondaryText}>취소</Text>
          </Pressable>
          <Pressable
            style={[styles.primary, styles.grow, (busy || !step.preview) && styles.disabled]}
            disabled={busy || !step.preview}
            onPress={() => step.preview && void refresh(step.page, step.preview)}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>공유 내용 갱신</Text>
          </Pressable>
        </View>
      )}
      {step.kind === 'select' && (
        <View style={styles.footer}>
          <Pressable
            style={[styles.primary, (selected.length === 0 || busy) && styles.disabled]}
            disabled={selected.length === 0 || busy}
            onPress={() => void preview()}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>미리보기 · 자료 {selected.length}개</Text>
          </Pressable>
        </View>
      )}
      {step.kind === 'preview' && (
        <View style={[styles.footer, styles.row]}>
          <Pressable style={[styles.secondary, styles.grow]} onPress={back} accessibilityRole="button">
            <Text style={styles.secondaryText}>선택 고치기</Text>
          </Pressable>
          <Pressable
            style={[styles.primary, styles.grow, busy && styles.disabled]}
            disabled={busy}
            onPress={() => void create(step.preview)}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>링크 만들기</Text>
          </Pressable>
        </View>
      )}
      <Modal visible={ending} transparent animationType="slide" onRequestClose={() => setEnding(false)}>
        <Pressable style={styles.backdrop} onPress={() => setEnding(false)} accessibilityLabel="닫기" />
        <View style={styles.sheet}>
          <Text style={styles.heading}>공유를 종료할까요?</Text>
          {endFailed && (
            <FailureBanner
              failure={{ title: '공유를 종료하지 못했어요', body: '링크가 아직 열려 있어요. 받는 사람이 지금도 볼 수 있어요.', retry: end }}
              busy={busy}
            />
          )}
          <View style={styles.notes}>
            <Text style={styles.caption}>· 이 링크에는 ‘공유가 종료되었습니다’만 보여요.</Text>
            <Text style={styles.caption}>· 종료한 링크는 다시 살릴 수 없어요. 다시 공유하면 자료를 고르고 새 링크를 만들어요.</Text>
            <Text style={styles.caption}>· 받는 사람이 이미 저장하거나 캡처한 내용은 회수할 수 없어요.</Text>
            <Text style={styles.caption}>· 보관함의 자료와 대상은 그대로예요.</Text>
          </View>
          {!endFailed && (
            <Pressable style={[styles.dangerButton, busy && styles.disabled]} disabled={busy} onPress={end} accessibilityRole="button">
              <Text style={styles.primaryText}>공유 종료</Text>
            </Pressable>
          )}
          <Pressable style={styles.textButton} onPress={() => setEnding(false)} accessibilityRole="button">
            <Text style={styles.action}>취소</Text>
          </Pressable>
        </View>
      </Modal>
    </SafeAreaView>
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
        <Text style={styles.badge}>공유 중</Text>
        <Text style={[styles.caption, styles.grow]}>
          {day(page.updatedAt)} {refreshed ? '갱신' : '만듦'} · 공개 자료 {shown.entries.length}
          {held.length > 0 ? ` · 보류 ${held.length}` : ''}
          {page.mapHidden ? ' · 지도 정보 숨김' : ''}
        </Text>
      </View>
      <LinkRow url={page.url} send />
      {page.mapHidden && (
        <View style={styles.warn}>
          <View style={styles.row}>
            <Ionicons name="eye-off-outline" size={18} color={colors.statusWarnText} />
            <Text style={styles.warnTitle}>잘못된 지도 정보를 숨겼어요</Text>
          </View>
          <Text style={styles.warnBody}>
            잘못된 것으로 확인한 지도 정보를 받는 사람 화면에서 바로 숨겼어요. 사진과 다른 자료는 그대로 보여요.
          </Text>
          {/* 고친 지도 정보는 늘 ‘바뀐 내용’에도 잡혀 갱신 미리보기 버튼은 그 상자에 하나만 둔다. */}
          <Text style={styles.warnBody}>고친 지도 정보는 갱신해야 다시 보여요.</Text>
        </View>
      )}
      {held.length > 0 && (
        <View style={styles.warn}>
          <View style={styles.row}>
            <Ionicons name="eye-off-outline" size={18} color={colors.statusWarnText} />
            <Text style={styles.warnTitle}>자료 {held.length}개를 공개 보류 중이에요</Text>
          </View>
          <Text style={styles.warnBody}>
            {held.length === 1 ? `‘${entryTitle(held[0], options)}’` : '자료들'}이 이 대상이 맞는지 확인이 필요해 받는 사람에게
            숨겼어요. 확인한 뒤 갱신하면 다시 보여요.
          </Text>
          <Pressable
            accessibilityRole="button"
            onPress={() =>
              held.length === 1
                ? router.push({ pathname: '/material/[id]', params: { id: held[0].materialId } })
                : router.push('/review')
            }
          >
            <Text style={styles.labelAction}>연결 확인하기</Text>
          </Pressable>
        </View>
      )}
      {page.changes.length > 0 && (
        <View style={styles.info}>
          <View style={styles.row}>
            <Ionicons name="information-circle-outline" size={18} color={colors.actionPrimary} />
            <Text style={styles.infoTitle}>공유한 뒤 바뀐 내용 {page.changes.length}</Text>
          </View>
          <Text style={styles.infoBody}>{summary.join(' · ')}. 갱신하기 전까지 공유 페이지는 그대로예요.</Text>
          <Pressable style={[styles.secondary, styles.inline]} onPress={refresh} accessibilityRole="button">
            <Text style={styles.secondaryText}>갱신 미리보기</Text>
          </Pressable>
        </View>
      )}
      <Text style={styles.label}>지금 받는 사람에게 보이는 자료</Text>
      {shown.entries.length > 0 ? (
        <View style={styles.frame}>
          <PageView content={shown} day={day(page.updatedAt)} />
        </View>
      ) : (
        <Text style={styles.caption}>모든 자료를 공개 보류 중이라 받는 사람에게는 ‘공유 내용을 확인 중입니다’만 보여요.</Text>
      )}
      {held.map((e) => (
        <View key={e.id} style={[styles.card, styles.dimmed]}>
          <View style={[styles.thumb, styles.thumbEmpty]}>
            <Text style={styles.caption}>{KIND_LABEL[e.kind]}</Text>
          </View>
          <View style={styles.grow}>
            <Text style={styles.strong} numberOfLines={1}>
              {entryTitle(e, options)}
            </Text>
            <Text style={styles.caption}>받는 사람에게 숨김</Text>
            <Text style={styles.warnBadge}>공개 보류</Text>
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
      <Text style={styles.caption}>고른 변경만 지금 링크(…/s/{page.url.slice(-4)})에 반영돼요.</Text>
      {pickable.length > 0 && (
        <View style={styles.box}>
          <Text style={styles.label}>새로 생긴 자료 · 고른 것만 공개</Text>
          {pickable.map((c) => {
            const checked = selected.includes(c.materialId!);
            const o = option(c.materialId)!;
            return (
              <Pressable
                key={c.materialId}
                style={styles.row}
                disabled={props.busy}
                onPress={() => props.toggle(c.materialId!)}
                accessibilityRole="checkbox"
                accessibilityState={{ checked }}
              >
                <Ionicons name={checked ? 'checkbox' : 'square-outline'} size={22} color={checked ? colors.actionPrimary : colors.textMuted} />
                <View style={styles.grow}>
                  <Text style={styles.body}>{titleOf(o)}</Text>
                  <Text style={styles.caption}>
                    {c.kind === 'released' ? '연결을 확인했어요 · 고르면 다시 공개돼요' : `${KIND_LABEL[o.material.kind]} · ${day(o.material.savedAt)}`}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.box}>
        <Text style={styles.label}>바뀌는 내용</Text>
        {lines.length === 0 && <Text style={styles.caption}>고른 변경이 없어요.</Text>}
        {lines.map((l, i) => (
          <View key={i} style={styles.row}>
            <Text style={[styles.badge, l.neutral && styles.neutralBadge]}>{l.tag}</Text>
            <Text style={[styles.body, styles.grow]}>{l.text}</Text>
          </View>
        ))}
      </View>
      {props.warnings}
      {preview ? (
        <>
          <Text style={styles.labelAction}>받는 사람 화면 미리보기 · 자료 {preview.content.entries.length}</Text>
          <View style={styles.frame}>
            <PageView content={preview.content} day={day(new Date().toISOString())} />
          </View>
        </>
      ) : (
        selected.length === 0 && <Text style={styles.caption}>공개할 자료를 하나 이상 골라 주세요.</Text>
      )}
    </>
  );
}

function FailureBanner({ failure, busy }: { failure: Failure; busy: boolean }) {
  return (
    <View style={styles.failure} accessibilityLiveRegion="polite">
      <View style={styles.row}>
        <Ionicons name="warning-outline" size={18} color={colors.statusDangerText} />
        <Text style={styles.failureTitle}>{failure.title}</Text>
      </View>
      <Text style={styles.failureBody}>{failure.body}</Text>
      <Pressable
        style={[styles.primary, styles.retry, busy && styles.disabled]}
        disabled={busy}
        onPress={failure.retry}
        accessibilityRole="button"
      >
        <Text style={styles.primaryText}>다시 시도</Text>
      </Pressable>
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
      <Text style={styles.step}>1/2 · {options.targetName ?? '이름 없는 대상'}</Text>
      {options.materials.length === 0 && <Text style={styles.caption}>연결된 자료가 없어 공유할 수 없어요.</Text>}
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
            <Ionicons
              name={checked ? 'checkbox' : 'square-outline'}
              size={24}
              color={checked ? colors.actionPrimary : colors.textMuted}
            />
            {o.material.thumbnail ? (
              <Image source={o.material.thumbnail} style={styles.thumb} />
            ) : (
              <View style={[styles.thumb, styles.thumbEmpty]}>
                <Text style={styles.caption}>{KIND_LABEL[o.material.kind]}</Text>
              </View>
            )}
            <View style={styles.grow}>
              <Text style={styles.strong} numberOfLines={1}>
                {titleOf(o)}
              </Text>
              <Text style={styles.caption}>
                {o.selectable ? `${KIND_LABEL[o.material.kind]} · ${day(o.material.savedAt)}` : '이 대상인지 확인 중이라 고를 수 없어요'}
              </Text>
              {o.selectable && o.alsoShows.length > 0 && (
                <Text style={styles.warnBadge}>{o.alsoShows.join('·')}도 함께 보여요</Text>
              )}
            </View>
          </Pressable>
        );
      })}
      <View style={styles.box}>
        <Text style={styles.label}>함께 보여줄 정보 · 기본은 꺼져 있어요</Text>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.body}>지도 정보</Text>
            <Text style={styles.caption}>{options.map ? '장소명 · 주소 · 네이버 지도 링크' : '공개할 지도 정보가 없어요'}</Text>
          </View>
          <Switch
            value={props.includeMap}
            onValueChange={props.setIncludeMap}
            disabled={!options.map}
            accessibilityLabel="지도 정보"
          />
        </View>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.body}>AI가 정리한 설명</Text>
            <Text style={styles.caption}>받는 사람에게 ‘AI 설명·추정 포함’으로 표시돼요</Text>
          </View>
          <Switch value={props.includeAi} onValueChange={props.setIncludeAi} accessibilityLabel="AI가 정리한 설명" />
        </View>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={styles.body}>내 메모</Text>
            <Text style={styles.caption} numberOfLines={2}>
              {options.memo ?? '이 대상에 남긴 메모가 없어요'}
            </Text>
          </View>
          <Switch
            value={props.includeMemo}
            onValueChange={props.setIncludeMemo}
            disabled={!options.memo}
            accessibilityLabel="내 메모"
          />
        </View>
      </View>
      {props.includeMap && options.map && (
        <>
          <Text style={styles.label}>미리보기에 보일 지도 정보</Text>
          <View style={styles.box}>
            <MapView map={options.map} />
          </View>
          <Text style={styles.caption}>
            좌표만 있는 장소는 ‘위치 표시’, 정확한 지점을 모르면 ‘지도에서 검색’으로 보여요. 받는 사람에게도 같은 구분이 보여요.
          </Text>
        </>
      )}
      <Text style={styles.caption}>repick 계정 없이 링크로 볼 수 있어요. 링크를 받은 누구나 다시 전달할 수 있어요.</Text>
    </>
  );
}

function LinkRow({ url, send }: { url: string; send?: boolean }) {
  const [copied, setCopied] = useState(false);
  return (
    <View style={styles.linkRow}>
      <Ionicons name="link" size={18} color={colors.textPrimary} />
      <Text style={[styles.body, styles.grow]} numberOfLines={1} ellipsizeMode="middle">
        {url}
      </Text>
      <Pressable
        onPress={async () => {
          await Clipboard.setStringAsync(url);
          setCopied(true);
        }}
        accessibilityRole="button"
        hitSlop={8}
      >
        <Text style={styles.action}>{copied ? '복사했어요' : '복사'}</Text>
      </Pressable>
      {send && (
        <Pressable onPress={() => void Share.share({ message: url })} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.action}>보내기</Text>
        </Pressable>
      )}
    </View>
  );
}

function Done({ page, manage }: { page: SharePage; manage: () => void }) {
  return (
    <>
      <View style={[styles.box, styles.center]}>
        <Ionicons name="checkmark-circle-outline" size={36} color={colors.actionPrimary} />
        <Text style={styles.heading}>공유 페이지를 만들었어요</Text>
        <Text style={styles.body}>미리보기와 같은 자료 {page.content.entries.length}개가 공개돼요.</Text>
      </View>
      <LinkRow url={page.url} />
      <Pressable style={styles.primary} onPress={() => void Share.share({ message: page.url })} accessibilityRole="button">
        <Text style={styles.primaryText}>메시지·다른 앱으로 보내기</Text>
      </Pressable>
      <View style={styles.notes}>
        <Text style={styles.caption}>· 링크를 가진 누구나 열 수 있어요.</Text>
        <Text style={styles.caption}>
          · 보관함에서 고치거나 자료를 더해도 공유 페이지는 자동으로 바뀌지 않아요.
        </Text>
        <Text style={styles.caption}>· 대상 하나에 공유 링크는 하나예요.</Text>
      </View>
      <Pressable style={styles.textButton} onPress={manage} accessibilityRole="button">
        <Text style={styles.action}>공유 관리로</Text>
      </Pressable>
    </>
  );
}

/** 근거 링크(출처·AI 설명 줄 뒤) */
function Evidence({ links }: { links: NonNullable<ShareEntry['source']>['evidence'] }) {
  return links.map((ev, i) => (
    <Text key={`${i}-${ev.url}`} style={styles.link} onPress={() => void Linking.openURL(ev.url)}>
      {' '}근거: {ev.title ?? ev.url}
    </Text>
  ));
}

/** 받는 사람 페이지와 같은 내용·문구(server templates/share/page.html) */
function PageView({ content, day: when }: { content: ShareContent; day: string }) {
  const kinds = content.kinds.length > 0 ? `${content.kinds.join(' · ')} · ` : '';
  return (
    <View style={styles.page}>
      <Text style={styles.caption}>repick으로 공유된 페이지 · 계정 없이 볼 수 있어요</Text>
      <Text style={styles.heading}>{content.targetName ?? '이름 없는 대상'}</Text>
      <Text style={styles.caption}>
        {kinds}공유한 자료 {content.entries.length} · {when} 기준
      </Text>
      {content.map != null && (
        <View style={styles.framed}>
          <MapView map={content.map} />
        </View>
      )}
      {content.memo != null && (
        <View style={styles.neutral}>
          <Text style={styles.label}>공유한 사람의 메모</Text>
          <Text style={styles.body}>{content.memo}</Text>
        </View>
      )}
      {content.entries.map((e) => (
        <EntryView key={e.id} entry={e} />
      ))}
    </View>
  );
}

/**
 * 지도 블록(받는 사람 페이지 page.html의 mapblock과 같은 값·문구): 근거 구분, 한 줄(이름 · 주소 > 좌표 > 지역),
 * 여는 버튼, 웹 지도, 이름·주소 복사. 앱을 열지 못하면 웹 지도로 연다.
 */
function MapView({ map }: { map: SharedMap }) {
  const [copied, setCopied] = useState(false);
  const launch = mapLaunch(map);
  const line = copyText(map);
  return (
    <View style={styles.entry}>
      <View style={styles.row}>
        <Ionicons name="location-outline" size={16} color={colors.textMuted} />
        <Text style={[styles.label, styles.grow]}>위치 · {MAP_BASIS[map.kind]}</Text>
      </View>
      {line !== '' && <Text style={styles.body}>{line}</Text>}
      <Pressable
        style={styles.primary}
        onPress={() => void Linking.openURL(launch.app).catch(() => Linking.openURL(launch.web).catch(() => {}))}
        accessibilityRole="button"
      >
        <Text style={styles.primaryText}>{MAP_ACTION[map.kind]}</Text>
      </Pressable>
      <View style={styles.row}>
        <Pressable onPress={() => void Linking.openURL(launch.web).catch(() => {})} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.labelAction}>웹 지도</Text>
        </Pressable>
        <Pressable
          onPress={async () => {
            if (await Clipboard.setStringAsync(line).catch(() => false)) setCopied(true);
          }}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={styles.labelAction}>{copied ? '복사했어요' : '이름·주소 복사'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function EntryView({ entry: e }: { entry: ShareEntry }) {
  return (
    <View style={[styles.entry, e.kind !== 'image' && styles.framed]}>
      {e.image && <Image source={e.image} style={styles.image} resizeMode="contain" accessibilityLabel="공유한 사진" />}
      {e.linkTitle != null && <Text style={styles.strong}>{e.linkTitle}</Text>}
      {e.text != null && <Text style={styles.body}>{e.text}</Text>}
      {e.url != null && (
        <Pressable onPress={() => void Linking.openURL(e.url!)} accessibilityRole="link">
          <Text style={styles.action}>{e.kind === 'link' ? e.url : '원본 링크 열기'}</Text>
        </Pressable>
      )}
      {e.linkFailed && <Text style={styles.warnBadge}>원문 사이트가 지금 열리지 않아요. 저장된 내용만 보여드려요.</Text>}
      {e.source != null && (
        <Text style={styles.caption}>
          출처 · {e.source.value} · {BASIS[e.source.basis]}
          <Evidence links={e.source.evidence} />
        </Text>
      )}
      {e.source == null && e.url == null && (
        <Text style={styles.caption}>{e.camera ? '출처 정보 없음 · 공유한 사람이 직접 촬영' : '출처 정보 없음'}</Text>
      )}
      {e.ai != null && e.ai.length > 0 && (
        <View style={styles.neutral}>
          <Text style={styles.label}>AI가 정리한 설명 · 추정 포함</Text>
          {e.ai.map((l, i) => (
            <Text key={i} style={styles.body}>
              <Text style={styles.mutedInline}>{l.label} </Text>
              {l.value} <Text style={styles.mutedInline}>{BASIS[l.basis]}</Text>
              <Evidence links={l.evidence} />
            </Text>
          ))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgPage },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  step: { fontSize: 13, fontWeight: '500', color: colors.textSecondary },
  muted: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  mutedInline: { color: colors.textMuted, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  grow: { flex: 1, gap: 3 },
  center: { alignItems: 'center' },
  body: { fontSize: 15, lineHeight: 22, color: colors.textPrimary },
  strong: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  label: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  caption: { fontSize: 12, lineHeight: 17, color: colors.textSecondary },
  action: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
  link: { color: colors.actionPrimary },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  dimmed: { opacity: 0.5 },
  thumb: { width: 48, height: 48, borderRadius: 10 },
  thumbEmpty: { backgroundColor: colors.bgWallpaper, alignItems: 'center', justifyContent: 'center' },
  warnBadge: {
    alignSelf: 'flex-start',
    backgroundColor: colors.statusWarnBg,
    color: colors.statusWarnText,
    fontSize: 13,
    fontWeight: '500',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  box: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    paddingHorizontal: 16,
    paddingVertical: 14,
    gap: 10,
  },
  neutralBadge: { backgroundColor: colors.statusNeutralBg, color: colors.textSecondary },
  info: { backgroundColor: colors.statusInfoBg, borderRadius: 14, padding: 14, gap: 6 },
  infoTitle: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
  infoBody: { fontSize: 12, color: colors.actionPrimary },
  inline: { alignSelf: 'flex-start', backgroundColor: colors.bgPage, paddingHorizontal: 18 },
  labelAction: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  notes: { backgroundColor: colors.statusNeutralBg, borderRadius: 14, padding: 14, gap: 6 },
  notice: { backgroundColor: colors.statusWarnBg, color: colors.statusWarnText, fontSize: 13, borderRadius: 12, padding: 12 },
  warn: { backgroundColor: colors.statusWarnBg, borderRadius: 14, padding: 14, gap: 6 },
  warnTitle: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.statusWarnText },
  warnBody: { fontSize: 12, color: colors.statusWarnText },
  failure: { backgroundColor: colors.statusDangerBg, borderRadius: 14, padding: 14, gap: 6 },
  failureTitle: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.statusDangerText },
  failureBody: { fontSize: 12, color: colors.statusDangerText },
  retry: { alignSelf: 'flex-start' },
  frame: { backgroundColor: colors.bgCard, borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 16, padding: 14 },
  page: { gap: 10 },
  neutral: { backgroundColor: colors.statusNeutralBg, borderRadius: 12, padding: 12, gap: 6 },
  entry: { gap: 6 },
  framed: { borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 12, padding: 12 },
  image: { width: '100%', height: 200, borderRadius: 10, backgroundColor: colors.bgWallpaper },
  linkRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  badge: {
    backgroundColor: colors.statusInfoBg,
    color: colors.actionPrimary,
    fontSize: 13,
    fontWeight: '500',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  footer: { padding: 16, paddingTop: 8 },
  primary: { backgroundColor: colors.actionPrimary, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 18 },
  primaryText: { fontSize: 15, fontWeight: '500', color: colors.bgPage },
  secondary: {
    height: 48,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  disabled: { opacity: 0.5 },
  textButton: { height: 48, alignItems: 'center', justifyContent: 'center' },
  endButton: { alignItems: 'center', paddingVertical: 16, marginTop: 12 },
  danger: { fontSize: 15, fontWeight: '500', color: colors.statusDangerText },
  dangerButton: { backgroundColor: colors.statusDangerText, height: 48, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  backdrop: { flex: 1, backgroundColor: 'rgba(26,26,26,0.4)' },
  sheet: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 32,
    gap: 12,
  },
});
