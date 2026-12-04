import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import type { ReactNode } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { store } from './core/expo';
import { relativeDay } from './core/days';
import type { BundleCard, BundleChoices, SuggestionList } from './core/store';
import { type Card, MaterialCard } from './materials';
import { type Fixture, useFixture } from './fixture';
import { Button } from './design';
import { features } from './features';
import { Icon } from './icons';
import { colors, radius, sheet, size, space, type } from './ui';

/** 서버 읽기 하나를 화면에 올 때와 자료·묶음이 바뀔 때마다 다시 읽는다(늦게 온 이전 응답은 버린다). */
function useLive<K extends 'bundles' | 'suggestions'>(key: K, read: () => Promise<NonNullable<Fixture[K]>>) {
  const fixture = useFixture();
  const [value, setValue] = useState<Fixture[K] | null>(null);
  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      let current = true;
      let latest = 0;
      const load = () => {
        const request = ++latest;
        void read().then((v) => current && request === latest && setValue(() => v));
      };
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [read, fixture]),
  );
  return fixture ? (fixture[key] ?? null) : value;
}

const readBundles = () => store.bundles();
const readSuggestions = () => store.suggestions();

/** 묶음 탭·홈이 같은 목록을 쓴다. */
export const useBundles = () => useLive('bundles', readBundles);

/** 제안 모음·묶음 탭·홈 한 줄이 같은 목록을 쓴다. */
export const useSuggestions = () => useLive('suggestions', readSuggestions);

/** 공통 단서 이름: ‘제주시 · 서점’ */
export const clueText = (clues: { name: string }[]) => clues.map((c) => c.name).join(' · ');

/** 새로 볼 제안 수(새 목적 질문 + 추가 후보가 있는 묶음)와 홈 한 줄 문구 */
export function freshSuggestions(list: SuggestionList) {
  const questions = list.questions.filter((q) => q.status === 'shown');
  const count = questions.length + list.additions.length;
  const line = questions.length
    ? `${questions[0].purpose} 자료가 모였어요`
    : list.additions.length
      ? `‘${list.additions[0].bundleName}’에 넣을 자료가 있어요`
      : '';
  return { count, line };
}

/**
 * 묶음 화면 헤더(Figma M2~M9): 글자 ‘←’와 제목(Heading), 오른쪽에 덧붙일 것.
 * 시안은 아이콘이 아니라 글자 ‘←’를 쓴다.
 */
export function BackHeader({ title, right }: { title: string; right?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
        {/* 화면 머리 통일(features.unifiedHeads): 다른 화면과 같은 뒤로 아이콘을 쓴다. */}
        {features.unifiedHeads ? (
          <Icon name="back" color={colors.textPrimary} size={size.icon} />
        ) : (
          <Text style={[type.heading, styles.primaryText]}>←</Text>
        )}
      </Pressable>
      <Text style={[type.heading, styles.headerTitle]} numberOfLines={1}>
        {title}
      </Text>
      {right}
    </View>
  );
}

/** 화면 아래 행동 띠(Figma M5·M7·M8·M9 ‘하단 행동’): 흰 바탕, 위 테두리 */
export function ActionBar({ children }: { children: ReactNode }) {
  return <View style={styles.actionBar}>{children}</View>;
}

/** 체크 상자(Figma M5 53:636·53:658): 고르면 action/primary 바탕에 글자 ‘✓’ */
export function Check({ checked }: { checked: boolean }) {
  return (
    <View style={[styles.check, checked ? styles.checked : styles.unchecked]}>
      {checked && <Text style={[type.caption, styles.checkMark]}>✓</Text>}
    </View>
  );
}

/**
 * 고르기 줄(묶음 만들기 검토·추가 후보, Figma M8·M9): 체크 표시는 선택을 바꾸고 카드는 자료를 연다.
 * 자료를 열어 보고 돌아와도 화면 상태(선택)는 그대로다. 근거는 카드 밖 아래에 적는다(M9).
 */
export function CheckRow({
  card,
  checked,
  evidence,
  onToggle,
}: {
  card: Card;
  checked: boolean;
  evidence?: string;
  onToggle: () => void;
}) {
  return (
    <View style={styles.checkItem}>
      <View style={styles.checkRow}>
        <Pressable
          onPress={onToggle}
          hitSlop={10}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
          accessibilityLabel={`${card.preview.split('\n')[0] || '자료'} 고르기`}
        >
          <Check checked={checked} />
        </Pressable>
        <View style={styles.flex}>
          <MaterialCard card={card} />
        </View>
      </View>
      {evidence ? <Text style={[type.caption, styles.evidence]}>{evidence}</Text> : null}
    </View>
  );
}

/** 상단 실패 띠(Figma M4 52:688). 다시 시도하면 같은 일을 한 번 더 한다. */
export function FailureBand({ title, body, onRetry, busy }: { title: string; body: string; onRetry?: () => void; busy?: boolean }) {
  return (
    <View style={styles.failure} accessibilityLiveRegion="assertive">
      <View style={styles.row8}>
        <Text style={[type.label, styles.failureTitle]}>{title}</Text>
        {onRetry && (
          <Pressable onPress={onRetry} disabled={busy} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.link]}>다시 시도</Text>
          </Pressable>
        )}
      </View>
      <Text style={[type.caption, styles.secondary]}>{body}</Text>
    </View>
  );
}

/** 고르기 범위 줄(Figma M5·M8·M9): ‘n개 중 m개’ + 전체 선택·전체 해제 */
export function RangeRow({ text, onAll, onNone }: { text: string; onAll: () => void; onNone: () => void }) {
  return (
    <View style={styles.row8}>
      <Text style={[type.label, styles.rangeText]}>{text}</Text>
      <Pressable onPress={onAll} accessibilityRole="button" hitSlop={6}>
        <Text style={[type.label, styles.link]}>전체 선택</Text>
      </Pressable>
      <Pressable onPress={onNone} accessibilityRole="button" hitSlop={6}>
        <Text style={[type.label, styles.link]}>전체 해제</Text>
      </Pressable>
    </View>
  );
}

/** 선택 하나를 켜거나 끈 새 집합(보관함·묶음 상세 선택 모드) */
export function toggled(set: Set<string> | null, id: string) {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** 묶음 목록 한 줄(Figma M1): 최근 담은 자료 썸네일 셋, 이름, 자료 수 · 최근 추가 */
export function BundleRow({ bundle, onPress }: { bundle: BundleCard; onPress: () => void }) {
  const meta = bundle.materialCount
    ? `자료 ${bundle.materialCount}${bundle.lastAddedAt ? ` · 최근 추가 · ${relativeDay(bundle.lastAddedAt)}` : ''}`
    : '자료 0 · 이름만 만든 묶음';
  return (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button" accessibilityLabel={`${bundle.name}, ${meta}`}>
      {bundle.materialCount ? (
        <View style={styles.thumbs}>
          {[0, 1, 2].map((i) =>
            bundle.images[i] ? (
              <Image key={i} source={bundle.images[i]} style={styles.thumb} accessibilityIgnoresInvertColors />
            ) : (
              <View key={i} style={styles.thumb} />
            ),
          )}
        </View>
      ) : (
        <View style={styles.emptyThumb} />
      )}
      <View style={styles.rowBody}>
        <Text style={[type.bodyStrong, styles.primaryText]} numberOfLines={1}>
          {bundle.name}
        </Text>
        <Text style={[type.caption, styles.muted]}>{meta}</Text>
      </View>
    </Pressable>
  );
}

/**
 * 이름 입력 카드(묶음 만들기·이름 바꾸기, Figma M4). 저장에 실패하면 입력한 이름을 그대로 두고 다시 저장할 수 있다.
 * initialFailed는 확인 화면이 실패 상태로 열 때만 쓴다.
 */
export function NameForm({
  label,
  initial = '',
  initialFailed = false,
  submit,
  failedText,
  onSubmit,
  onCancel,
  placeholder = '묶음 이름',
}: {
  label: string;
  initial?: string;
  initialFailed?: boolean;
  submit: string;
  failedText: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
  /** 이름 칸의 안내 글(내 카테고리가 같은 칸을 쓴다) */
  placeholder?: string;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(initialFailed);
  const empty = !name.trim();

  async function save() {
    setBusy(true);
    setFailed(false);
    try {
      await onSubmit(name.trim());
    } catch {
      setFailed(true);
      setBusy(false);
    }
  }

  return (
    <View style={styles.form}>
      <Text style={[type.label, styles.muted]}>{label}</Text>
      <TextInput
        style={[type.body, styles.input]}
        value={name}
        onChangeText={setName}
        autoFocus={!initialFailed}
        maxLength={100}
        placeholder={placeholder}
        accessibilityLabel={label}
        onSubmitEditing={() => !empty && !busy && void save()}
      />
      {failed && (
        <Text style={[type.caption, styles.danger]} accessibilityLiveRegion="polite">
          {failedText}
        </Text>
      )}
      <View style={styles.row8}>
        <Button
          label={failed ? '다시 저장' : submit}
          onPress={() => void save()}
          disabled={empty || busy}
          accessibilityState={{ disabled: empty || busy, busy }}
        />
        <Button kind="text" label="취소" onPress={onCancel} disabled={busy} />
      </View>
    </View>
  );
}

type Sheet =
  | { step: 'loading' }
  | { step: 'unavailable' }
  | { step: 'choose'; choices: BundleChoices; picked: string | 'new' | null; name: string; busy: boolean; failed: boolean };

/**
 * ‘묶음에 담기’(Figma M6): 기존 묶음 하나를 고르거나 이름만 정해 새 묶음을 만들어 담는다.
 * 이미 있는 자료는 다시 넣지 않는다. 기기에만 있는 자료는 보낸 뒤에 담을 수 있다.
 * 담으면 onDone(담은 묶음 ID)을 부른다. 시안대로 손잡이·취소 버튼은 없고 배경 흐림(‘닫기’)이나 뒤로로 닫는다.
 */
export function useAddToBundle(onDone: (bundleId: string) => void) {
  const fixture = useFixture()?.bundleChoices;
  const [ids, setIds] = useState<string[]>([]);
  const [preselect, setPreselect] = useState<string | undefined>();
  const [sheet, setSheet] = useState<Sheet | null>(
    fixture ? { step: 'choose', ...fixture, name: '', busy: false, failed: false } : null,
  );

  async function start(next: string[], pick?: string) {
    setIds(next);
    setPreselect(pick);
    setSheet({ step: 'loading' });
    const choices = await store.bundleChoices(next);
    if (choices === 'unavailable') return setSheet({ step: 'unavailable' });
    const picked = choices.bundles.some((b) => b.id === pick) ? pick! : choices.bundles.length ? null : 'new';
    setSheet({ step: 'choose', choices, picked, name: '', busy: false, failed: false });
  }

  async function confirm(s: Extract<Sheet, { step: 'choose' }>) {
    setSheet({ ...s, busy: true, failed: false });
    try {
      let id: string;
      let added: number;
      let name: string;
      if (s.picked === 'new') {
        name = s.name.trim();
        id = await store.createBundle(name, ids);
        added = s.choices.count;
      } else {
        id = s.picked!;
        name = s.choices.bundles.find((b) => b.id === id)!.name;
        added = await store.addToBundle(id, ids);
      }
      setSheet(null);
      Alert.alert(added ? `‘${name}’에 ${added}개 담았어요` : `‘${name}’에 이미 모두 있어요`);
      onDone(id);
    } catch {
      // 아무것도 담지 않았다. 고른 묶음과 입력한 이름은 그대로 둔다.
      setSheet({ ...s, busy: false, failed: true });
    }
  }

  const close = () => setSheet(null);
  const element = (
    <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.sheetRoot}>
        <Pressable style={styles.scrim} onPress={close} accessibilityRole="button" accessibilityLabel="닫기" />
        <View style={[styles.sheet, styles.addSheet]}>
          {sheet?.step === 'loading' && <ActivityIndicator color={colors.textMuted} style={styles.loading} />}
          {sheet?.step === 'unavailable' && (
            <>
              <Text style={[type.heading, styles.danger]}>묶음을 불러오지 못했어요</Text>
              <Text style={[type.caption, styles.secondary]}>인터넷에 연결되어 있어야 묶음에 담을 수 있어요.</Text>
              <Button label="다시 시도" onPress={() => void start(ids, preselect)} />
              <Button kind="text" label="닫기" onPress={close} />
            </>
          )}
          {sheet?.step === 'choose' && <Choose sheet={sheet} onChange={setSheet} onConfirm={confirm} />}
        </View>
      </View>
    </Modal>
  );
  return { start, element };
}

function Choose({
  sheet,
  onChange,
  onConfirm,
}: {
  sheet: Extract<Sheet, { step: 'choose' }>;
  onChange: (s: Sheet) => void;
  onConfirm: (s: Extract<Sheet, { step: 'choose' }>) => void;
}) {
  const { choices, picked, name, busy, failed } = sheet;
  const chosen = choices.bundles.find((b) => b.id === picked);
  const fresh = chosen ? choices.count - chosen.alreadyIn : choices.count;
  const label = !picked
    ? '담을 묶음을 골라 주세요'
    : !choices.count
      ? '담을 수 있는 자료가 없어요'
      : chosen
        ? fresh
          ? `${chosen.name}에 ${fresh}개 담기`
          : '이미 모두 들어 있어요'
        : `새 묶음에 ${choices.count}개 담기`;
  const ready = !busy && !!choices.count && (chosen ? fresh > 0 : picked === 'new' && !!name.trim());
  const pick = (id: string | 'new') => onChange({ ...sheet, picked: id, failed: false });
  return (
    <>
      <Text style={[type.heading, styles.primaryText]}>묶음에 담기 · 자료 {choices.count + choices.unsent}개</Text>
      <View>
        {choices.bundles.map((b) => (
          <Pressable
            key={b.id}
            style={styles.choice}
            onPress={() => pick(b.id)}
            disabled={busy}
            accessibilityRole="radio"
            accessibilityState={{ checked: picked === b.id }}
          >
            <View style={[styles.radio, picked === b.id ? styles.checked : styles.unchecked]}>
              {picked === b.id && <Text style={[type.caption, styles.radioDot]}>•</Text>}
            </View>
            <View style={styles.rowBody}>
              <Text style={[type.bodyStrong, styles.primaryText]} numberOfLines={1}>
                {b.name}
              </Text>
              <Text style={[type.caption, styles.muted]}>
                자료 {b.materialCount}
                {b.alreadyIn ? ` · 이 중 ${b.alreadyIn}개는 이미 있음` : ''}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      <Pressable
        style={[styles.newBundle, picked === 'new' && styles.newBundleOn]}
        onPress={() => pick('new')}
        disabled={busy}
        accessibilityRole="radio"
        accessibilityState={{ checked: picked === 'new' }}
      >
        <Text style={[type.label, styles.link]}>＋ 새 묶음 만들기</Text>
        {picked === 'new' ? (
          <TextInput
            style={[type.body, styles.input]}
            value={name}
            onChangeText={(text) => onChange({ ...sheet, name: text, failed: false })}
            autoFocus
            maxLength={100}
            placeholder="묶음 이름"
            accessibilityLabel="새 묶음 이름"
          />
        ) : (
          <Text style={[type.caption, styles.muted]}>이름만 정하면 바로 만들어져요. 날짜·설명은 나중에 써도 돼요.</Text>
        )}
      </Pressable>
      {chosen && chosen.alreadyIn > 0 && fresh > 0 && (
        <Text style={[type.caption, styles.secondary]}>
          ‘{chosen.name}’에 이미 있는 {chosen.alreadyIn}개는 다시 넣지 않고 새 자료 {fresh}개만 담아요.
        </Text>
      )}
      {choices.unsent > 0 && (
        <Text style={[type.caption, styles.secondary]}>아직 보내지 못한 자료 {choices.unsent}개는 보낸 뒤에 담을 수 있어요.</Text>
      )}
      {failed && (
        <Text style={[type.caption, styles.danger]} accessibilityLiveRegion="polite">
          담지 못했어요. 묶음은 그대로예요. 연결을 확인하고 다시 시도해 주세요.
        </Text>
      )}
      <Button
        label={failed ? '다시 시도' : label}
        onPress={() => onConfirm(sheet)}
        disabled={!ready}
        accessibilityState={{ disabled: !ready, busy }}
      />
    </>
  );
}

/** 묶음 관리 시트(M3)와 묶음에 담기 시트(M6)가 같이 쓰는 모양 */
export const sheetStyles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill, backgroundColor: colors.scrimSheet },
  sheet: {
    backgroundColor: colors.bgPage,
    paddingHorizontal: space.s16,
    paddingTop: space.s10,
    paddingBottom: space.s32,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
  },
  handle: {
    alignSelf: 'center',
    width: size.handleWidth,
    height: size.handleHeight,
    borderRadius: radius.handle,
    backgroundColor: colors.borderSubtle,
  },
});

// 이 화면들의 테두리 있는 상자는 시안에서 테두리 1 안쪽에 패딩을 둔다(get_metadata: 52:537 내용 x 13 = 테두리 1 + 패딩 12).
const styles = StyleSheet.create({
  flex: { flex: 1 },
  primaryText: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  danger: { color: colors.statusDangerText },
  link: { color: colors.actionPrimary },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  headerTitle: { flex: 1, color: colors.textPrimary },
  actionBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: colors.bgPage,
    borderTopColor: colors.borderSubtle,
    borderTopWidth: size.border,
    paddingHorizontal: space.s16,
    paddingTop: space.s12,
    paddingBottom: space.s28,
    gap: space.s6,
  },
  row8: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  rangeText: { flex: 1, color: colors.textSecondary },
  check: { width: size.check, height: size.check, borderRadius: radius.badge, overflow: 'hidden' },
  checked: { backgroundColor: colors.actionPrimary },
  unchecked: { backgroundColor: colors.bgPage, borderWidth: size.checkBorder, borderColor: colors.borderSubtle },
  // 시안의 글자 위치(left 6, top 2)
  checkMark: { position: 'absolute', left: space.s6, top: space.s2, color: colors.textOnAction },
  checkItem: { gap: space.s4 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: space.s10 },
  // 체크 상자 22 + 간격 10
  evidence: { paddingLeft: size.check + space.s10, color: colors.textMuted },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    padding: space.s12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    ...sheet,
  },
  thumbs: { flexDirection: 'row', gap: space.s4 },
  // 시안 썸네일 28×36, 빈 묶음 92×36(52:539, 52:571)
  thumb: { width: 28, height: 36, borderRadius: radius.badge, backgroundColor: colors.statusNeutralBg },
  emptyThumb: {
    width: 92,
    height: 36,
    borderRadius: radius.badge,
    borderWidth: size.border,
    borderStyle: 'dashed',
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgGround,
  },
  rowBody: { flex: 1, gap: space.s2 },
  form: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    gap: space.s8,
    ...sheet,
  },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.input,
    padding: space.s12,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
  },
  loading: { marginVertical: 40 },
  sheetRoot: sheetStyles.root,
  scrim: sheetStyles.scrim,
  sheet: sheetStyles.sheet,
  addSheet: { gap: space.s12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s12 },
  radio: { width: size.check, height: size.check, borderRadius: radius.radio, overflow: 'hidden' },
  // 시안의 글자 위치(left 8, top 1)
  radioDot: { position: 'absolute', left: space.s8, top: 1, color: colors.textOnAction },
  newBundle: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderStyle: 'dashed',
    borderRadius: radius.control,
    padding: space.s12,
    gap: space.s8,
  },
  newBundleOn: { borderColor: colors.actionPrimary },
  failure: {
    backgroundColor: colors.statusDangerBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    gap: space.s6,
  },
  failureTitle: { flex: 1, color: colors.statusDangerText },
});
