import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { TargetDetail } from '../../core/store';
import { MaterialCard, serverCard } from '../../materials';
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
  const [target, setTarget] = useState<TargetDetail | 'unavailable' | null>(null);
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
    let current = true;
    void store.target(id).then((t) => current && setTarget(t));
    return () => {
      current = false;
    };
  }, [id]);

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
        <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back} hitSlop={8}>
          <Ionicons name="chevron-back" size={22} color={colors.text} />
          <Text style={styles.backText}>대상</Text>
        </Pressable>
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
            {target.materials.length === 0 ? (
              <Text style={styles.source}>연결된 자료가 없어요. 직접 남긴 정보만 보관해요.</Text>
            ) : (
              target.materials.map((m) => <MaterialCard key={m.id} card={serverCard(m)} />)
            )}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { padding: 16, gap: 12, paddingBottom: 80 },
  back: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  backText: { fontSize: 17, fontWeight: '700', color: colors.text },
  muted: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 40 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  subtitle: { fontSize: 14, color: colors.muted, marginTop: -6 },
  card: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    gap: 12,
  },
  cardLabel: { fontSize: 13, color: colors.muted },
  infoRow: { flexDirection: 'row', gap: 12 },
  infoLabel: { width: 48, fontSize: 13, color: colors.muted, paddingTop: 2 },
  infoValues: { flex: 1, gap: 6 },
  infoValue: { fontSize: 16, color: colors.text },
  source: { fontSize: 12, color: colors.muted },
  conflict: { fontSize: 12, fontWeight: '600', color: colors.text, backgroundColor: colors.notice, alignSelf: 'flex-start', borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2, overflow: 'hidden' },
  add: { fontSize: 15, fontWeight: '600', color: colors.primary },
  input: {
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    color: colors.text,
    minHeight: 60,
    textAlignVertical: 'top',
  },
  actions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 20 },
  cancel: { fontSize: 15, color: colors.text },
  save: { fontSize: 15, fontWeight: '700', color: colors.primary },
  failed: { fontSize: 12, color: colors.danger },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 8 },
  sectionCount: { fontSize: 14, fontWeight: '400', color: colors.muted },
});
