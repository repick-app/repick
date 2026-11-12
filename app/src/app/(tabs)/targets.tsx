import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { TargetCard, TargetList } from '../../core/store';
import { colors } from '../../ui';

type Sort = 'recent' | 'name' | 'count';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'recent', label: '최근 연결순' },
  { key: 'name', label: '이름순' },
  { key: 'count', label: '자료 많은순' },
];

const BADGE: Record<NonNullable<TargetCard['badge']>, string> = {
  needs_confirmation: '연결 확인 필요',
  no_materials: '연결 자료 없음',
};

const day = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return '오늘';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

function Card({ card }: { card: TargetCard }) {
  const linked = day(card.lastLinkedAt);
  const meta =
    card.materialCount > 0
      ? [card.kind, `자료 ${card.materialCount}`, linked && `${linked} 연결`].filter(Boolean).join(' · ')
      : [card.kind, '연결된 자료 없음', card.memo && '직접 남긴 정보 있음'].filter(Boolean).join(' · ');
  return (
    <View>
      <Pressable
        style={styles.card}
        onPress={() => router.push({ pathname: '/target/[id]', params: { id: card.id } })}
        accessibilityRole="button"
      >
        {card.image ? (
          <Image source={card.image} style={styles.thumb} accessibilityIgnoresInvertColors />
        ) : (
          <View style={[styles.thumb, card.materialCount === 0 && styles.thumbEmpty]}>
            <Text style={styles.thumbText}>{card.materialCount === 0 ? '자료 없음' : '대표'}</Text>
          </View>
        )}
        <View style={styles.cardBody}>
          <Text style={styles.name} numberOfLines={1}>
            {card.name ?? '이름 없는 대상'}
            {card.nameConflict ? ' · 이름 확인 필요' : ''}
          </Text>
          <Text style={styles.meta}>{meta}</Text>
          {card.badge && (
            <Text style={card.badge === 'needs_confirmation' ? styles.badgeConfirm : styles.badgeEmpty}>
              {BADGE[card.badge]}
            </Text>
          )}
        </View>
      </Pressable>
      {card.match && <Text style={styles.match}>{card.match}</Text>}
    </View>
  );
}

/** 대상 탭: 같은 대상의 자료를 모아 본다. 정렬 세 가지, 종류 칩 하나, 이름·남긴 정보 검색 */
export default function Targets() {
  const [list, setList] = useState<TargetList | 'unavailable' | null>(null);
  const [sort, setSort] = useState<Sort>('recent');
  const [kind, setKind] = useState<string | null>(null);
  const [input, setInput] = useState('');
  const [q, setQ] = useState('');
  const [sorting, setSorting] = useState(false);
  const [emptyOpen, setEmptyOpen] = useState(false);
  const [reload, setReload] = useState(0);

  // 검색어는 입력이 멈춘 뒤 찾는다.
  useEffect(() => {
    const timer = setTimeout(() => setQ(input.trim()), 300);
    return () => clearTimeout(timer);
  }, [input]);

  // 다른 화면에서 돌아오면 다시 읽는다(처음 열 때는 아래 effect가 읽는다).
  const focused = useRef(false);
  useFocusEffect(
    useCallback(() => {
      if (focused.current) setReload((n) => n + 1);
      focused.current = true;
    }, []),
  );

  useEffect(() => {
    let current = true;
    void store
      // 검색 중에는 종류 칩이 숨으므로 종류로 거르지 않는다.
      .targets(q ? { sort, q } : { sort, ...(kind ? { kind } : {}) })
      .then((result) => current && setList(result));
    return () => {
      current = false;
    };
  }, [sort, kind, q, reload]);

  const data = list && list !== 'unavailable' ? list : null;
  const nothingYet = data && !q && !kind && data.targets.length === 0 && data.empty.length === 0;

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>대상</Text>
        {nothingYet ? (
          <View style={styles.none}>
            <Ionicons name="radio-button-on-outline" size={32} color={colors.textMuted} />
            <Text style={styles.noneTitle}>아직 대상이 없어요</Text>
            <Text style={styles.noneBody}>
              {'자료를 저장하면 그 안에서 찾은 대상이 여기 모여요.\n같은 대상의 자료를 한곳에서 볼 수 있어요.'}
            </Text>
            <Pressable style={styles.noneButton} onPress={() => router.push('/library')} accessibilityRole="button">
              <Text style={styles.noneButtonText}>보관함으로</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.search}>
              <Ionicons name="search" size={18} color={colors.textMuted} />
              <TextInput
                style={styles.searchInput}
                value={input}
                onChangeText={setInput}
                placeholder="대상 이름이나 남긴 정보로 찾기"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                accessibilityLabel="대상 찾기"
              />
              {input ? (
                <Pressable onPress={() => setInput('')} accessibilityRole="button" accessibilityLabel="지우기" hitSlop={8}>
                  <Ionicons name="close" size={18} color={colors.textMuted} />
                </Pressable>
              ) : null}
            </View>
            {!q && data && data.kinds.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {[{ id: null, name: '전체' }, ...data.kinds].map((k) => (
                  <Pressable
                    key={k.id ?? 'all'}
                    style={[styles.chip, kind === k.id && styles.chipOn]}
                    onPress={() => setKind(k.id)}
                    accessibilityRole="button"
                    accessibilityState={{ selected: kind === k.id }}
                  >
                    <Text style={[styles.chipText, kind === k.id && styles.chipTextOn]}>{k.name}</Text>
                  </Pressable>
                ))}
              </ScrollView>
            )}
            {list === 'unavailable' ? (
              <Text style={styles.muted}>연결되면 볼 수 있어요.</Text>
            ) : !data ? (
              <Text style={styles.muted}>불러오는 중…</Text>
            ) : (
              <>
                <View style={styles.row}>
                  <Text style={styles.count}>
                    대상 {data.targets.length + (q ? data.empty.length : 0)}개{q ? ' · 이름과 남긴 정보에서 찾음' : ''}
                  </Text>
                  {!q && (
                    <Pressable onPress={() => setSorting(true)} accessibilityRole="button" style={styles.sortButton}>
                      <Text style={styles.sortText}>{SORTS.find((s) => s.key === sort)?.label}</Text>
                      <Ionicons name="chevron-down" size={16} color={colors.textPrimary} />
                    </Pressable>
                  )}
                </View>
                {(q ? [...data.targets, ...data.empty] : data.targets).map((card) => (
                  <Card key={card.id} card={card} />
                ))}
                {q ? (
                  <Pressable
                    style={styles.library}
                    onPress={() => router.push({ pathname: '/search', params: { q } })}
                    accessibilityRole="button"
                  >
                    <View style={styles.cardBody}>
                      <Text style={styles.libraryTitle}>자료에서 ‘{q}’ 찾기</Text>
                      <Text style={styles.meta}>보관함에서 저장 자료 단위로 찾아요</Text>
                    </View>
                    <Ionicons name="chevron-forward" size={18} color={colors.actionPrimary} />
                  </Pressable>
                ) : (
                  data.empty.length > 0 && (
                    <View style={styles.emptyBox}>
                      <Pressable
                        style={styles.row}
                        onPress={() => setEmptyOpen((o) => !o)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: emptyOpen }}
                      >
                        <Text style={styles.emptyTitle}>연결된 자료가 없는 대상 {data.empty.length}</Text>
                        <Ionicons name={emptyOpen ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textPrimary} />
                      </Pressable>
                      <Text style={styles.meta}>연결을 정리해도 직접 남긴 정보는 보관해요. 눌러서 펼쳐요.</Text>
                      {emptyOpen && data.empty.map((card) => <Card key={card.id} card={card} />)}
                    </View>
                  )
                )}
              </>
            )}
          </>
        )}
      </ScrollView>
      <Modal visible={sorting} transparent animationType="slide" onRequestClose={() => setSorting(false)}>
        <Pressable style={styles.backdrop} onPress={() => setSorting(false)} accessibilityLabel="닫기" />
        <View style={styles.sheet}>
          <Text style={styles.sheetTitle}>정렬</Text>
          {SORTS.map((s) => (
            <Pressable
              key={s.key}
              style={styles.sheetRow}
              onPress={() => {
                setSort(s.key);
                setSorting(false);
              }}
              accessibilityRole="button"
              accessibilityState={{ selected: s.key === sort }}
            >
              <Text style={styles.sheetText}>{s.label}</Text>
              {s.key === sort && <Ionicons name="checkmark" size={20} color={colors.actionPrimary} />}
            </Pressable>
          ))}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const pill = { borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' as const, alignSelf: 'flex-start' as const, fontSize: 12, fontWeight: '600' as const };

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  title: { fontSize: 22, fontWeight: '700', color: colors.textPrimary, marginTop: 24, marginBottom: 6 },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
  },
  searchInput: { flex: 1, fontSize: 15, color: colors.textPrimary, paddingVertical: 12 },
  chips: { gap: 8 },
  chip: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    backgroundColor: colors.bgPage,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipOn: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  chipText: { fontSize: 14, color: colors.textPrimary },
  chipTextOn: { color: colors.textOnAction, fontWeight: '600' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  count: { fontSize: 14, color: colors.textPrimary },
  sortButton: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  sortText: { fontSize: 14, fontWeight: '600', color: colors.textPrimary },
  card: {
    flexDirection: 'row',
    gap: 12,
    alignItems: 'center',
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: 8,
    backgroundColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  thumbEmpty: { backgroundColor: 'transparent', borderStyle: 'dashed', borderWidth: 1, borderColor: colors.borderSubtle },
  thumbText: { fontSize: 12, color: colors.textMuted },
  cardBody: { flex: 1, gap: 4 },
  name: { fontSize: 16, fontWeight: '600', color: colors.textPrimary },
  meta: { fontSize: 13, color: colors.textMuted },
  badgeConfirm: { ...pill, color: colors.textPrimary, backgroundColor: colors.statusWarnBg },
  badgeEmpty: { ...pill, color: colors.textPrimary, backgroundColor: colors.borderSubtle },
  match: {
    fontSize: 13,
    color: colors.actionPrimary,
    backgroundColor: colors.statusInfoBg,
    borderBottomLeftRadius: 10,
    borderBottomRightRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: -4,
    overflow: 'hidden',
  },
  library: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    marginTop: 6,
  },
  libraryTitle: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary },
  emptyBox: { backgroundColor: colors.borderSubtle, borderRadius: 12, padding: 14, gap: 6, marginTop: 6 },
  emptyTitle: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  muted: { fontSize: 15, color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  none: {
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 16,
    padding: 20,
    marginTop: 120,
  },
  noneTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  noneBody: { fontSize: 14, color: colors.textMuted, textAlign: 'center', lineHeight: 21 },
  noneButton: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    backgroundColor: colors.bgPage,
  },
  noneButtonText: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.3)' },
  sheet: { backgroundColor: colors.bgPage, borderTopLeftRadius: 16, borderTopRightRadius: 16, padding: 16, gap: 4 },
  sheetTitle: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginBottom: 8 },
  sheetRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 14 },
  sheetText: { fontSize: 16, color: colors.textPrimary },
});
