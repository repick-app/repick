import { router, useLocalSearchParams, useNavigation, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { Organization, OrganizationEdit } from '../../core/store';
import { Band, Button, Chip, StatusBadge } from '../../design';
import { useFixture } from '../../fixture';
import { AXIS, BASIS } from '../../organization';
import { colors, radius, screenTop, size, space, type } from '../../ui';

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

  if (!open) return <Chip variant="add" compact label={`+ ${label}`} onPress={() => setOpen(true)} />;
  const fresh = q.trim() && !existing.some((v) => sameText(v, q)) && !taken.some((t) => sameText(t, q));
  return (
    <View style={styles.adder}>
      {askName && (
        <TextInput
          style={[type.body, styles.input]}
          value={name}
          onChangeText={setName}
          placeholder="속성 이름(예: 분위기)"
          placeholderTextColor={colors.textMuted}
          autoFocus
        />
      )}
      <TextInput
        style={[type.body, styles.input]}
        value={q}
        onChangeText={setQ}
        placeholder={askName ? '값' : '값 입력'}
        placeholderTextColor={colors.textMuted}
        autoFocus={!askName}
        onSubmitEditing={() => add(q)}
        returnKeyType="done"
      />
      {existing.length > 0 && <Text style={[type.caption, styles.muted]}>보관함에 있는 값</Text>}
      <View style={styles.chips}>
        {existing.map((v) => (
          <Chip key={v} compact label={v} onPress={() => add(v)} />
        ))}
        {fresh ? <Chip variant="add" compact label={`‘${q.trim()}’ 새로 추가`} onPress={() => add(q)} /> : null}
      </View>
      <Pressable onPress={() => setOpen(false)} accessibilityRole="button" hitSlop={8}>
        <Text style={[type.caption, styles.muted]}>닫기</Text>
      </Pressable>
    </View>
  );
}

function Chips({ values, onRemove }: { values: string[]; onRemove: (index: number) => void }) {
  return (
    <>
      {values.map((v, i) => (
        // 칩을 눌러 지우지 않게 칩 몸통은 누를 수 없고, 끝의 icon/x 자리만 지우기 단추다.
        <View key={`${v}:${i}`}>
          <Chip variant="neutral" compact removable="icon" label={v} disabled accessibilityRole="text" />
          <Pressable
            style={styles.remove}
            onPress={() => onRemove(i)}
            accessibilityRole="button"
            accessibilityLabel={`${v} 지우기`}
            hitSlop={8}
          />
        </View>
      ))}
    </>
  );
}

type Value = NonNullable<Organization['descriptiveTitle']>;
/** 근거 배지 문구(N2A 57:810·57:829). 원본 글자·위치 단서는 시안 문구, 나머지는 BASIS */
const basisLabel = (v: Value) => (v.locationBased ? 'AI · 위치 단서' : v.basis === 'original' ? 'AI · 원본 글자' : BASIS[v.basis]);

/** 칸 머리: 이름(Label) + 근거 배지. 저장하지 못한 칸은 ‘· 저장 안 됨’을 문제 색으로(N5 58:815) */
function FieldHead({ label, basis, unsaved }: { label: string; basis?: Value; unsaved: boolean }) {
  return (
    <View style={styles.row}>
      <Text style={[type.label, styles.grow, unsaved ? styles.danger : styles.muted]}>{unsaved ? `${label} · 저장 안 됨` : label}</Text>
      {basis && !unsaved && <StatusBadge tone="neutral" label={basisLabel(basis)} />}
    </View>
  );
}

/** 저장하지 못한 칸의 저장된 값(N5 58:823) */
function Saved({ show, saved }: { show: boolean; saved: string }) {
  if (!show) return null;
  return <Text style={[type.caption, styles.muted]}>저장된 값: {saved || '없음'}</Text>;
}

/** 확인 화면(N5)에서 여는 탭·입력·저장 실패 */
export type EditFixture = { tab?: string; drafts?: Record<string, Partial<Draft>>; failed?: boolean };

/** 정리 정보 수정. 탭(자료 전체 / 항목)마다 그 범위에만 저장한다. */
export default function EditOrganization() {
  const { id, item } = useLocalSearchParams<{ id: string; item?: string }>();
  const navigation = useNavigation();
  const fixture = useFixture();
  const insets = useSafeAreaInsets();
  const top = { paddingTop: screenTop(insets.top) };
  const [org, setOrg] = useState<Organization | null | 'unavailable'>(null);
  const [saved, setSaved] = useState<Record<string, Draft>>({});
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [tab, setTab] = useState<string>(item ?? MATERIAL);
  const [saving, setSaving] = useState(false);
  const [failed, setFailed] = useState(false);
  const leaving = useRef(false);

  useEffect(() => {
    let current = true;
    (fixture?.detail ? Promise.resolve(fixture.detail) : store.detail(id)).then(
      (d) => {
        if (!current) return;
        if (d.source !== 'server') return setOrg('unavailable');
        const initial = draftsOf(d.snapshot.organization);
        setSaved(initial);
        setDrafts(initial);
        // 연 사이 재분석으로 그 항목이 없어졌으면 자료 전체 탭으로 연다.
        setTab((t) => (initial[t] ? t : MATERIAL));
        const edit = fixture?.edit;
        if (edit) {
          const tabKey = edit.tab ?? MATERIAL;
          setTab(tabKey);
          setDrafts(Object.fromEntries(Object.entries(initial).map(([k, d0]) => [k, { ...d0, ...edit.drafts?.[k] }])));
          setFailed(!!edit.failed);
        }
        setOrg(d.snapshot.organization ?? { keywords: [], classifications: [], items: [], proposals: [] });
      },
      () => current && setOrg('unavailable'),
    );
    return () => {
      current = false;
    };
  }, [id, fixture]);

  const dirty = Object.keys(drafts).some((k) => !same(drafts[k], saved[k]));
  usePreventRemove(dirty && !leaving.current && !fixture, ({ data }) => {
    Alert.alert('저장하지 않고 나갈까요?', '입력한 값은 버려져요. 자료의 정리 정보는 그대로예요.', [
      { text: '계속 고치기', style: 'cancel' },
      { text: '나가기', style: 'destructive', onPress: () => navigation.dispatch(data.action) },
    ]);
  });

  if (org === null) return <View style={styles.screen} />;
  if (org === 'unavailable') {
    return (
      <View style={[styles.screen, top]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.header}>
          <Text style={[type.body, styles.secondary]}>닫기</Text>
        </Pressable>
        <Text style={[type.body, styles.empty]}>연결되면 고칠 수 있어요.</Text>
      </View>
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
    const basis = (current?.classifications ?? org.classifications).find((c) => c.key === axis);
    const unsaved = changed((d) => d.classes.filter((c) => c.key === axis));
    return (
      <View key={axis} style={styles.section}>
        <FieldHead label={AXIS[axis]} basis={basis} unsaved={unsaved} />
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
        {axis === 'region' && current && !unsaved && (
          <Text style={[type.caption, styles.muted]}>근거로 확인한 수준까지만 넣었어요. 비워 둬도 돼요.</Text>
        )}
        <Saved show={unsaved} saved={base.classes.filter((c) => c.key === axis).map((c) => c.value).join(', ')} />
      </View>
    );
  };

  const nameValue = current ? current.name : org.descriptiveTitle;
  const sections = [
    <View key="name" style={styles.section}>
      <FieldHead label={current ? '이름' : '제목'} basis={nameValue} unsaved={changed((d) => d.text)} />
      <TextInput
        style={[type.body, styles.input]}
        value={draft.text}
        onChangeText={(text) => update({ text })}
        placeholder={current ? '대상 이름' : '자료를 설명하는 제목'}
        placeholderTextColor={colors.textMuted}
        accessibilityLabel={current ? '이름' : '제목'}
      />
      <Saved show={changed((d) => d.text)} saved={base.text} />
    </View>,
    ...AXES.map(axisSection),
    current ? (
      <View key="attributes" style={styles.section}>
        <FieldHead label="속성" unsaved={changed((d) => d.attributes)} />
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
        <Saved show={changed((d) => d.attributes)} saved={base.attributes.map((a) => `${a.key} · ${a.value}`).join(', ')} />
      </View>
    ) : (
      <View key="keywords" style={styles.section}>
        <FieldHead label="키워드" unsaved={changed((d) => d.keywords)} />
        <View style={styles.chips}>
          <Chips values={draft.keywords} onRemove={(i) => update({ keywords: draft.keywords.filter((_, j) => j !== i) })} />
          <Adder
            field="keyword"
            valueKey=""
            label="추가"
            onAdd={(_, value) => update({ keywords: [...draft.keywords, value] })}
            taken={draft.keywords}
          />
        </View>
        <Saved show={changed((d) => d.keywords)} saved={base.keywords.join(', ')} />
      </View>
    ),
  ];
  const off = saving || same(draft, base);

  return (
    <View style={[styles.screen, top]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.body, styles.secondary]}>취소</Text>
        </Pressable>
        <Text style={[type.heading, styles.heading]}>정리 정보 수정</Text>
        <Pressable onPress={save} disabled={off} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.bodyStrong, off ? styles.muted : styles.action]}>저장</Text>
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {failed ? (
          <Band
            tone="danger"
            icon="alert-tri"
            loose
            toneBody
            title="저장하지 못했어요"
            body="입력한 내용은 그대로 남아 있어요. 자료의 정리 정보도 이전 그대로예요."
          >
            <Button label="다시 시도" onPress={save} disabled={saving} style={styles.self} />
          </Band>
        ) : (
          <Band
            tone="info"
            icon="info"
            toneBody
            title={current ? `${scopeName} 항목에만 반영돼요` : '자료 전체에 반영돼요'}
            body={
              current
                ? `이 자료의 다른 항목${others.length ? `(${others.join(', ')})` : ''}, 다른 자료, 같은 대상의 다른 자료, 묶음 구성은 바뀌지 않아요.`
                : '각 항목의 이름·분류·속성과 다른 자료는 바뀌지 않아요. 자료 전체 분류는 이 자료의 모든 항목에 적용돼요.'
            }
          />
        )}
        {items.length > 0 && (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>
            {[{ key: MATERIAL, label: '자료 전체' }, ...items.map((i) => ({ key: i.id, label: i.name?.value || '이름 없는 대상' }))].map(
              (t) => (
                <Chip
                  key={t.key}
                  compact
                  variant={t.key === tab ? 'selected' : 'card'}
                  label={t.label}
                  onPress={() => switchTab(t.key)}
                  accessibilityRole="tab"
                  accessibilityState={{ selected: t.key === tab }}
                />
              ),
            )}
          </ScrollView>
        )}
        <View style={styles.card}>
          {sections.map((section, i) => (
            <View key={section.key} style={styles.sectionWrap}>
              {i > 0 && <View style={styles.divider} />}
              {section}
            </View>
          ))}
        </View>
        {failed ? (
          <Text style={[type.caption, styles.muted]}>다시 시도하지 않고 나가면 입력한 값은 버려져요. 나가기 전에 한 번 더 물어봐요.</Text>
        ) : (
          current && (
            <Text style={[type.caption, styles.muted]}>대상 연결은 여기서 바꾸지 않아요. 자료 상세의 ‘다른 대상에 연결’을 써요.</Text>
          )
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgPage },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8, paddingHorizontal: space.s16 },
  heading: { flex: 1, textAlign: 'center', color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  danger: { color: colors.statusDangerText },
  action: { color: colors.actionPrimary },
  grow: { flex: 1 },
  self: { alignSelf: 'flex-start' },
  content: { paddingHorizontal: space.s16, paddingTop: space.s12, paddingBottom: space.s24, gap: space.s12 },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: space.s32 },
  tabs: { gap: space.s6 },
  /** 항목 정보 패널(N2A 57:806) */
  card: {
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.panel,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s10,
  },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  sectionWrap: { gap: space.s10 },
  section: { gap: space.s6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  input: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    padding: space.s12,
    color: colors.textPrimary,
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6, alignItems: 'center' },
  adder: { width: '100%', gap: space.s6 },
  /** 값 칩 끝의 icon/x 자리(오른쪽 여백 10 + 간격 4 + 아이콘 14) */
  remove: { position: 'absolute', top: 0, bottom: 0, right: 0, width: space.s10 + space.s4 + size.icon14 },
});
