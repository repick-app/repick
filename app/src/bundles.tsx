import Ionicons from '@expo/vector-icons/Ionicons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Image, Modal, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { store } from './core/expo';
import { relativeDay } from './core/days';
import type { BundleCard, BundleChoices, SuggestionList } from './core/store';
import { type Card, MaterialCard } from './materials';
import { type Fixture, useFixture } from './fixture';
import { colors } from './ui';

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
 * 고르기 줄(묶음 만들기 검토·추가 후보, Figma M8·M9): 체크 표시는 선택을 바꾸고 카드는 자료를 연다.
 * 자료를 열어 보고 돌아와도 화면 상태(선택)는 그대로다.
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
    <View style={styles.checkRow}>
      <Pressable
        style={[styles.check, checked && styles.checked]}
        onPress={onToggle}
        hitSlop={10}
        accessibilityRole="checkbox"
        accessibilityState={{ checked }}
        accessibilityLabel={`${card.preview.split('\n')[0] || '자료'} 고르기`}
      >
        {checked && <Ionicons name="checkmark" size={16} color="#fff" />}
      </Pressable>
      <View style={styles.checkBody}>
        <MaterialCard card={card} evidence={evidence} />
      </View>
    </View>
  );
}

/** 상단 실패 띠(Figma M4·D3). 다시 시도하면 같은 일을 한 번 더 한다. */
export function FailureBand({ title, body, onRetry, busy }: { title: string; body: string; onRetry?: () => void; busy?: boolean }) {
  return (
    <View style={styles.failure} accessibilityLiveRegion="assertive">
      <View style={styles.failureHead}>
        <Text style={styles.failureTitle}>{title}</Text>
        {onRetry && (
          <Pressable onPress={onRetry} disabled={busy} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.retry}>다시 시도</Text>
          </Pressable>
        )}
      </View>
      <Text style={styles.failureBody}>{body}</Text>
    </View>
  );
}

/** 선택 하나를 켜거나 끈 새 집합(보관함·묶음 상세 선택 모드) */
export function toggled(set: Set<string> | null, id: string) {
  const next = new Set(set);
  if (!next.delete(id)) next.add(id);
  return next;
}

/** 묶음 화면의 아래 시트·버튼(묶음에 담기, 묶음 관리 메뉴) */
export const sheetStyles = StyleSheet.create({
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '500' },
  disabled: { opacity: 0.4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(31,31,36,0.32)' },
  sheet: {
    backgroundColor: colors.bgPage,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 12,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle },
});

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
        <Text style={styles.rowName} numberOfLines={1}>
          {bundle.name}
        </Text>
        <Text style={styles.meta}>{meta}</Text>
      </View>
    </Pressable>
  );
}

/**
 * 이름 입력 카드(묶음 만들기·이름 바꾸기, Figma M4). 저장에 실패하면 입력한 이름을 그대로 두고 다시 저장할 수 있다.
 */
export function NameForm({
  label,
  initial = '',
  submit,
  failedText,
  onSubmit,
  onCancel,
}: {
  label: string;
  initial?: string;
  submit: string;
  failedText: string;
  onSubmit: (name: string) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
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
      <Text style={styles.formLabel}>{label}</Text>
      <TextInput
        style={styles.input}
        value={name}
        onChangeText={setName}
        autoFocus
        maxLength={100}
        placeholder="묶음 이름"
        accessibilityLabel={label}
        onSubmitEditing={() => !empty && !busy && void save()}
      />
      {failed && (
        <Text style={styles.failedText} accessibilityLiveRegion="polite">
          {failedText}
        </Text>
      )}
      <View style={styles.formActions}>
        <Pressable
          style={[styles.primarySmall, (empty || busy) && sheetStyles.disabled]}
          onPress={() => void save()}
          disabled={empty || busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: empty || busy, busy }}
        >
          <Text style={sheetStyles.primaryText}>{failed ? '다시 저장' : submit}</Text>
        </Pressable>
        <Pressable style={styles.textButton} onPress={onCancel} disabled={busy} accessibilityRole="button">
          <Text style={styles.textButtonText}>취소</Text>
        </Pressable>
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
 * 담으면 onDone(담은 묶음 ID)을 부른다.
 */
export function useAddToBundle(onDone: (bundleId: string) => void) {
  const [ids, setIds] = useState<string[]>([]);
  const [preselect, setPreselect] = useState<string | undefined>();
  const [sheet, setSheet] = useState<Sheet | null>(null);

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
      <View style={sheetStyles.backdrop}>
        <View style={sheetStyles.sheet}>
          <View style={sheetStyles.handle} />
          {sheet?.step === 'loading' && <ActivityIndicator color={colors.textMuted} style={styles.loading} />}
          {sheet?.step === 'unavailable' && (
            <>
              <Text style={[styles.title, styles.failedTitle]}>묶음을 불러오지 못했어요</Text>
              <Text style={styles.note}>인터넷에 연결되어 있어야 묶음에 담을 수 있어요.</Text>
              <Pressable style={sheetStyles.primary} onPress={() => void start(ids, preselect)} accessibilityRole="button">
                <Text style={sheetStyles.primaryText}>다시 시도</Text>
              </Pressable>
              <Pressable style={styles.textButton} onPress={close} accessibilityRole="button">
                <Text style={styles.textButtonText}>닫기</Text>
              </Pressable>
            </>
          )}
          {sheet?.step === 'choose' && <Choose sheet={sheet} onChange={setSheet} onConfirm={confirm} onCancel={close} />}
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
  onCancel,
}: {
  sheet: Extract<Sheet, { step: 'choose' }>;
  onChange: (s: Sheet) => void;
  onConfirm: (s: Extract<Sheet, { step: 'choose' }>) => void;
  onCancel: () => void;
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
      <Text style={styles.title}>묶음에 담기 · 자료 {choices.count + choices.unsent}개</Text>
      {choices.bundles.map((b) => (
        <Pressable
          key={b.id}
          style={styles.choice}
          onPress={() => pick(b.id)}
          disabled={busy}
          accessibilityRole="radio"
          accessibilityState={{ checked: picked === b.id }}
        >
          <View style={[styles.radio, picked === b.id && styles.radioOn]}>
            {picked === b.id && <View style={styles.radioDot} />}
          </View>
          <View style={styles.rowBody}>
            <Text style={styles.rowName} numberOfLines={1}>
              {b.name}
            </Text>
            <Text style={styles.meta}>
              자료 {b.materialCount}
              {b.alreadyIn ? ` · 이 중 ${b.alreadyIn}개는 이미 있음` : ''}
            </Text>
          </View>
        </Pressable>
      ))}
      <Pressable
        style={[styles.newBundle, picked === 'new' && styles.newBundleOn]}
        onPress={() => pick('new')}
        disabled={busy}
        accessibilityRole="radio"
        accessibilityState={{ checked: picked === 'new' }}
      >
        <Text style={styles.newBundleTitle}>＋ 새 묶음 만들기</Text>
        {picked === 'new' ? (
          <TextInput
            style={styles.input}
            value={name}
            onChangeText={(text) => onChange({ ...sheet, name: text, failed: false })}
            autoFocus
            maxLength={100}
            placeholder="묶음 이름"
            accessibilityLabel="새 묶음 이름"
          />
        ) : (
          <Text style={styles.meta}>이름만 정하면 바로 만들어져요. 날짜·설명은 나중에 써도 돼요.</Text>
        )}
      </Pressable>
      {chosen && chosen.alreadyIn > 0 && fresh > 0 && (
        <Text style={styles.note}>
          ‘{chosen.name}’에 이미 있는 {chosen.alreadyIn}개는 다시 넣지 않고 새 자료 {fresh}개만 담아요.
        </Text>
      )}
      {choices.unsent > 0 && (
        <Text style={styles.note}>아직 보내지 못한 자료 {choices.unsent}개는 보낸 뒤에 담을 수 있어요.</Text>
      )}
      {failed && (
        <Text style={styles.failedText} accessibilityLiveRegion="polite">
          담지 못했어요. 묶음은 그대로예요. 연결을 확인하고 다시 시도해 주세요.
        </Text>
      )}
      <Pressable
        style={[sheetStyles.primary, !ready && sheetStyles.disabled]}
        onPress={() => onConfirm(sheet)}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityState={{ disabled: !ready, busy }}
      >
        <Text style={sheetStyles.primaryText}>{failed ? '다시 시도' : label}</Text>
      </Pressable>
      <Pressable style={styles.textButton} onPress={onCancel} disabled={busy} accessibilityRole="button">
        <Text style={styles.textButtonText}>취소</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
  },
  thumbs: { flexDirection: 'row', gap: 4 },
  thumb: { width: 28, height: 36, borderRadius: 6, backgroundColor: colors.statusNeutralBg },
  emptyThumb: {
    width: 92,
    height: 36,
    borderRadius: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgGround,
  },
  rowBody: { flex: 1, gap: 2 },
  rowName: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  meta: { fontSize: 12, color: colors.textMuted },
  form: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 8,
  },
  formLabel: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
  },
  failedText: { fontSize: 12, color: colors.statusDangerText },
  formActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  primarySmall: {
    backgroundColor: colors.actionPrimary,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  textButton: { height: 48, paddingHorizontal: 18, alignItems: 'center', justifyContent: 'center' },
  textButtonText: { color: colors.actionPrimary, fontSize: 15, fontWeight: '500' },
  loading: { marginVertical: 40 },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  failedTitle: { color: colors.statusDangerText },
  choice: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 12 },
  radio: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioOn: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  radioDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.textOnAction },
  newBundle: { borderColor: colors.borderSubtle, borderWidth: 1, borderStyle: 'dashed', borderRadius: 12, padding: 12, gap: 8 },
  newBundleOn: { borderColor: colors.actionPrimary },
  newBundleTitle: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
  note: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  checkRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  checkBody: { flex: 1 },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPage,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checked: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  failure: { backgroundColor: colors.statusDangerBg, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  failureHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  failureTitle: { flex: 1, fontSize: 15, fontWeight: '500', color: colors.statusDangerText },
  failureBody: { fontSize: 12, color: colors.textSecondary },
  retry: { fontSize: 13, fontWeight: '500', color: colors.actionPrimary },
});
