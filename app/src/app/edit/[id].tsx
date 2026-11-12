import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { Organization, OrganizationEdit } from '../../core/store';
import { AXIS, BASIS } from '../../organization';
import { colors } from '../../ui';

type Axis = 'kind' | 'topic' | 'region';
type Pair = { key: string; value: string };
/** 한 범위(자료 전체 / 항목 하나)의 고칠 값 */
type Draft = { text: string; keywords: string[]; classes: Pair[]; attributes: Pair[] };

const AXES: Axis[] = ['kind', 'topic', 'region'];
const MATERIAL = 'material';

const scopeKey = (itemId: string | null) => itemId ?? MATERIAL;

function draftsOf(org: Organization | undefined) {
  const drafts: Record<string, Draft> = {
    [MATERIAL]: {
      text: org?.descriptiveTitle?.value ?? '',
      keywords: org?.keywords.map((k) => k.value) ?? [],
      classes: org?.classifications.map((c) => ({ key: c.key, value: c.value })) ?? [],
      attributes: [],
    },
  };
  for (const item of org?.items ?? []) {
    drafts[item.id] = {
      text: item.name?.value ?? '',
      keywords: [],
      classes: item.classifications.map((c) => ({ key: c.key, value: c.value })),
      attributes: item.attributes.map((a) => ({ key: a.key, value: a.value })),
    };
  }
  return drafts;
}

const same = (a: Draft | undefined, b: Draft | undefined) => JSON.stringify(a) === JSON.stringify(b);
/** 서버 value_norm과 같은 비교(앞뒤 공백·대소문자 무시) */
const sameText = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

function body(itemId: string | null, d: Draft): OrganizationEdit {
  const classifications = d.classes.map((c) => ({ axis: c.key as Axis, value: c.value }));
  return itemId
    ? { itemId, name: d.text, classifications, attributes: d.attributes.map((a) => ({ name: a.key, value: a.value })) }
    : { itemId: null, descriptiveTitle: d.text, keywords: d.keywords, classifications };
}

/** ‘+ 추가’: 보관함에 이미 있는 값을 먼저 보여 주고, 없으면 입력한 값을 새로 추가한다. */
function Adder({
  field,
  valueKey,
  label,
  onAdd,
  askName,
  taken = [],
}: {
  field: 'keyword' | 'classification' | 'attribute';
  valueKey: string;
  label: string;
  onAdd: (key: string, value: string) => void;
  /** 속성: 이름을 먼저 받는다 */
  askName?: boolean;
  /** 이미 넣은 값(후보에서 뺀다) */
  taken?: string[];
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [q, setQ] = useState('');
  const [existing, setExisting] = useState<string[]>([]);
  const key = askName ? name.trim() : valueKey;

  useEffect(() => {
    if (!open || (askName && !key)) return;
    let current = true;
    void store
      .existingValues(field, key, q.trim())
      .then((values) => current && setExisting(values.filter((v) => !taken.some((t) => sameText(t, v)))));
    return () => {
      current = false;
    };
    // taken은 매번 새 배열이라 의존성에서 뺀다(열 때와 입력할 때 다시 거른다).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, field, key, q, askName]);

  const add = (value: string) => {
    if (!value.trim() || (askName && !key)) return;
    onAdd(key, value.trim());
    setQ('');
    setName('');
    setOpen(false);
  };

  if (!open) {
    return (
      <Pressable style={styles.add} onPress={() => setOpen(true)} accessibilityRole="button">
        <Text style={styles.addText}>+ {label}</Text>
      </Pressable>
    );
  }
  const fresh = q.trim() && !existing.some((v) => sameText(v, q)) && !taken.some((t) => sameText(t, q));
  return (
    <View style={styles.adder}>
      {askName && (
        <TextInput style={styles.input} value={name} onChangeText={setName} placeholder="속성 이름(예: 분위기)" autoFocus />
      )}
      <TextInput
        style={styles.input}
        value={q}
        onChangeText={setQ}
        placeholder={askName ? '값' : '값 입력'}
        autoFocus={!askName}
        onSubmitEditing={() => add(q)}
        returnKeyType="done"
      />
      {existing.length > 0 && <Text style={styles.hint}>보관함에 있는 값</Text>}
      <View style={styles.chips}>
        {existing.map((v) => (
          <Pressable key={v} style={styles.suggestion} onPress={() => add(v)} accessibilityRole="button">
            <Text style={styles.chipText}>{v}</Text>
          </Pressable>
        ))}
        {fresh ? (
          <Pressable style={styles.add} onPress={() => add(q)} accessibilityRole="button">
            <Text style={styles.addText}>‘{q.trim()}’ 새로 추가</Text>
          </Pressable>
        ) : null}
      </View>
      <Pressable onPress={() => setOpen(false)} accessibilityRole="button" hitSlop={8}>
        <Text style={styles.hint}>닫기</Text>
      </Pressable>
    </View>
  );
}

function Chips({ values, onRemove }: { values: string[]; onRemove: (index: number) => void }) {
  return (
    <>
      {values.map((v, i) => (
        <View key={`${v}:${i}`} style={styles.chip}>
          <Text style={styles.chipText}>{v}</Text>
          <Pressable onPress={() => onRemove(i)} accessibilityRole="button" accessibilityLabel={`${v} 지우기`} hitSlop={8}>
            <Text style={styles.remove}>✕</Text>
          </Pressable>
        </View>
      ))}
    </>
  );
}

/** 저장하지 못한 칸 표시: ‘저장 안 됨’과 저장된 값 */
function Unsaved({ show, saved }: { show: boolean; saved: string }) {
  if (!show) return null;
  return <Text style={styles.unsaved}>저장 안 됨 · 저장된 값: {saved || '없음'}</Text>;
}

/** 정리 정보 수정. 탭(자료 전체 / 항목)마다 그 범위에만 저장한다. */
export default function EditOrganization() {
  const { id, item } = useLocalSearchParams<{ id: string; item?: string }>();
  const navigation = useNavigation();
  const [org, setOrg] = useState<Organization | null | 'unavailable'>(null);
  const [saved, setSaved] = useState<Record<string, Draft>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [tab, setTab] = useState<string>(item ?? MATERIAL);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const leaving = useRef(false);

  useEffect(() => {
    let current = true;
    store.detail(id).then(
      (d) => {
        if (!current) return;
        if (d.source !== 'server') return setOrg('unavailable');
        const initial = draftsOf(d.snapshot.organization);
        setSaved(initial);
        setDrafts(initial);
        // 연 사이 재분석으로 그 항목이 없어졌으면 자료 전체 탭으로 연다.
        setTab((t) => (initial[t] ? t : MATERIAL));
        setOrg(d.snapshot.organization ?? { keywords: [], classifications: [], items: [], proposals: [] });
      },
      () => current && setOrg('unavailable'),
    );
    return () => {
      current = false;
    };
  }, [id]);

  const dirty = Object.keys(drafts).some((k) => !same(drafts[k], saved[k]));
  usePreventRemove(dirty && !leaving.current, ({ data }) => {
    Alert.alert('저장하지 않고 나갈까요?', '입력한 값은 버려져요. 자료의 정리 정보는 그대로예요.', [
      { text: '계속 고치기', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  if (org === null) return <SafeAreaView style={styles.screen} />;
  if (org === 'unavailable') {
    return (
      <SafeAreaView style={styles.screen}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.header}>
          <Text style={styles.cancel}>닫기</Text>
        </Pressable>
        <Text style={styles.empty}>연결되면 고칠 수 있어요.</Text>
      </SafeAreaView>
    );
  }

  const items = org.items;
  const itemId = tab === MATERIAL ? null : tab;
  const current = items.find((i) => i.id === itemId);
  const scopeName = current ? current.name?.value || '이름 없는 대상' : '자료 전체';
  const draft = drafts[tab];
  const base = saved[tab];
  const update = (change: Partial<Draft>) => setDrafts((all) => ({ ...all, [tab]: { ...all[tab], ...change } }));
  const changed = (pick: (d: Draft) => unknown) => failed && JSON.stringify(pick(draft)) !== JSON.stringify(pick(base));

  async function save() {
    setSaving(true);
    setFailed(false);
    try {
      await store.editOrganization(id, body(itemId, draft));
      setSaved((all) => ({ ...all, [tab]: draft }));
      leaving.current = true;
      Alert.alert('저장했어요', `${current ? `${scopeName} 항목` : '자료 전체'}에 반영했어요.`, [
        { text: '확인', onPress: () => router.back() },
      ]);
    } catch {
      // 입력한 값과 이전 값이 그대로 남는다.
      setFailed(true);
    } finally {
      setSaving(false);
    }
  }

  function switchTab(next: string) {
    if (next === tab) return;
    const go = () => {
      setDrafts((all) => ({ ...all, [tab]: saved[tab] }));
      setFailed(false);
      setTab(next);
    };
    if (same(draft, base)) return go();
    Alert.alert('저장하지 않은 변경이 있어요', '다른 탭으로 가면 이 탭에 입력한 값은 버려져요.', [
      { text: '계속 고치기', style: 'cancel' },
      { text: '버리고 이동', style: 'destructive', onPress: go },
    ]);
  }

  const others = items.filter((i) => i.id !== itemId).map((i) => i.name?.value || '이름 없는 대상');
  const axisSection = (axis: Axis) => {
    const values = draft.classes.filter((c) => c.key === axis);
    const basis = (current?.classifications ?? org.classifications).find((c) => c.key === axis)?.basis;
    return (
      <View key={axis} style={styles.section}>
        <View style={styles.row}>
          <Text style={styles.label}>{AXIS[axis]}</Text>
          {basis && <Text style={styles.basis}>{BASIS[basis]}</Text>}
        </View>
        <View style={styles.chips}>
          <Chips
            values={values.map((v) => v.value)}
            onRemove={(i) => update({ classes: draft.classes.filter((c) => c !== values[i]) })}
          />
          <Adder
            field="classification"
            valueKey={axis}
            label="추가"
            onAdd={(_, value) => update({ classes: [...draft.classes, { key: axis, value }] })}
            taken={values.map((v) => v.value)}
          />
        </View>
        {axis === 'region' && current && <Text style={styles.hint}>근거로 확인한 수준까지만 넣었어요. 비워 둬도 돼요.</Text>}
        <Unsaved
          show={changed((d) => d.classes.filter((c) => c.key === axis))}
          saved={base.classes.filter((c) => c.key === axis).map((c) => c.value).join(', ')}
        />
      </View>
    );
  };

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.cancel}>취소</Text>
        </Pressable>
        <Text style={styles.heading}>정리 정보 수정</Text>
        <Pressable onPress={save} disabled={saving || same(draft, base)} accessibilityRole="button" hitSlop={8}>
          <Text style={[styles.save, (saving || same(draft, base)) && styles.disabled]}>저장</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {failed ? (
          <View style={styles.failed} accessibilityLiveRegion="assertive">
            <Text style={styles.failedTitle}>⚠ 저장하지 못했어요</Text>
            <Text style={styles.failedText}>입력한 내용은 그대로 남아 있어요. 자료의 정리 정보도 이전 그대로예요.</Text>
            <Pressable style={styles.retry} onPress={save} disabled={saving} accessibilityRole="button">
              <Text style={styles.retryText}>다시 시도</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.band}>
            <Text style={styles.bandTitle}>ⓘ {current ? `${scopeName} 항목에만 반영돼요` : '자료 전체에 반영돼요'}</Text>
            <Text style={styles.bandText}>
              {current
                ? `이 자료의 다른 항목${others.length ? `(${others.join(', ')})` : ''}, 다른 자료, 같은 대상의 다른 자료, 묶음 구성은 바뀌지 않아요.`
                : '각 항목의 이름·분류·속성과 다른 자료는 바뀌지 않아요. 자료 전체 분류는 이 자료의 모든 항목에 적용돼요.'}
            </Text>
          </View>
        )}
        {items.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {[{ key: MATERIAL, label: '자료 전체' }, ...items.map((i) => ({ key: i.id, label: i.name?.value || '이름 없는 대상' }))].map(
              (t) => (
                <Pressable
                  key={t.key}
                  style={[styles.tab, t.key === tab && styles.tabOn]}
                  onPress={() => switchTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: t.key === tab }}
                >
                  <Text style={[styles.tabText, t.key === tab && styles.tabTextOn]}>{t.label}</Text>
                </Pressable>
              ),
            )}
          </ScrollView>
        )}
        <View style={styles.card}>
          <View style={styles.section}>
            <View style={styles.row}>
              <Text style={styles.label}>{current ? '이름' : '제목'}</Text>
              {(current ? current.name : org.descriptiveTitle) && (
                <Text style={styles.basis}>{BASIS[(current ? current.name : org.descriptiveTitle)!.basis]}</Text>
              )}
            </View>
            <TextInput
              style={styles.input}
              value={draft.text}
              onChangeText={(text) => update({ text })}
              placeholder={current ? '대상 이름' : '자료를 설명하는 제목'}
              accessibilityLabel={current ? '이름' : '제목'}
            />
            <Unsaved show={changed((d) => d.text)} saved={base.text} />
          </View>
          {AXES.map(axisSection)}
          {current ? (
            <View style={styles.section}>
              <Text style={styles.label}>속성</Text>
              <View style={styles.chips}>
                <Chips
                  values={draft.attributes.map((a) => `${a.key} · ${a.value}`)}
                  onRemove={(i) => update({ attributes: draft.attributes.filter((_, j) => j !== i) })}
                />
                <Adder
                  field="attribute"
                  valueKey=""
                  askName
                  label="속성 추가"
                  onAdd={(key, value) => update({ attributes: [...draft.attributes, { key, value }] })}
                />
              </View>
              <Unsaved
                show={changed((d) => d.attributes)}
                saved={base.attributes.map((a) => `${a.key} · ${a.value}`).join(', ')}
              />
            </View>
          ) : (
            <View style={styles.section}>
              <Text style={styles.label}>키워드</Text>
              <View style={styles.chips}>
                <Chips
                  values={draft.keywords}
                  onRemove={(i) => update({ keywords: draft.keywords.filter((_, j) => j !== i) })}
                />
                <Adder
                  field="keyword"
                  valueKey=""
                  label="추가"
                  onAdd={(_, value) => update({ keywords: [...draft.keywords, value] })}
                  taken={draft.keywords}
                />
              </View>
              <Unsaved show={changed((d) => d.keywords)} saved={base.keywords.join(', ')} />
            </View>
          )}
        </View>
        {failed && <Text style={styles.hint}>다시 시도하지 않고 나가면 입력한 값은 버려져요. 나가기 전에 한 번 더 물어봐요.</Text>}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  heading: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  cancel: { fontSize: 16, color: colors.textPrimary },
  save: { fontSize: 16, fontWeight: '700', color: colors.actionPrimary },
  disabled: { color: colors.textMuted },
  content: { padding: 16, gap: 12, paddingBottom: 80 },
  empty: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  band: { backgroundColor: colors.statusInfoBg, borderRadius: 12, padding: 14, gap: 4 },
  bandTitle: { fontSize: 15, fontWeight: '700', color: colors.actionPrimary },
  bandText: { fontSize: 13, color: colors.actionPrimary, lineHeight: 19 },
  failed: { backgroundColor: colors.statusDangerBg, borderRadius: 12, padding: 14, gap: 8 },
  failedTitle: { fontSize: 15, fontWeight: '700', color: colors.statusDangerText },
  failedText: { fontSize: 13, color: colors.statusDangerText, lineHeight: 19 },
  retry: { alignSelf: 'flex-start', backgroundColor: colors.actionPrimary, borderRadius: 10, paddingHorizontal: 16, paddingVertical: 10 },
  retryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '600' },
  tabs: { gap: 8 },
  tab: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    backgroundColor: colors.bgPage,
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  tabOn: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  tabText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  tabTextOn: { color: colors.textOnAction },
  card: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 14,
  },
  section: { gap: 8, borderTopColor: colors.borderSubtle },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  label: { fontSize: 14, color: colors.textMuted },
  basis: {
    fontSize: 12,
    color: colors.textPrimary,
    backgroundColor: colors.bgGround,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 16,
    color: colors.textPrimary,
    backgroundColor: colors.bgPage,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.bgGround,
    borderRadius: 16,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: { fontSize: 14, color: colors.textPrimary },
  remove: { fontSize: 13, color: colors.textPrimary, fontWeight: '700' },
  suggestion: { borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6 },
  add: { borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 6 },
  addText: { fontSize: 14, fontWeight: '600', color: colors.actionPrimary },
  adder: { width: '100%', gap: 6 },
  hint: { fontSize: 12, color: colors.textMuted },
  unsaved: { fontSize: 12, color: colors.statusDangerText },
});
