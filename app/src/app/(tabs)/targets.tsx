import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { TargetCard, TargetList } from '../../core/store';
import { BottomSheet, Button, Chip, TargetCard as TargetCardView, type Tone } from '../../design';
import { features } from '../../features';
import { useFixture } from '../../fixture';
import { Icon } from '../../icons';
import { LibrarySwitch } from '../../librarySwitch';
import { colors, radius, screenTop, size, space, type } from '../../ui';
import { type Progress, useProgressMap } from '../../targetActions';
import { TargetSheetFilters, targetViewLabel } from '../../targetFilters';

type Sort = 'recent' | 'name' | 'count';

const SORTS: { key: Sort; label: string }[] = [
  { key: 'recent', label: '최근 연결순' },
  { key: 'name', label: '이름순' },
  { key: 'count', label: '자료 많은순' },
];

const BADGE: Record<NonNullable<TargetCard['badge']>, { tone: Tone; label: string }> = {
  needs_confirmation: { tone: 'warn', label: '연결 확인 필요' },
  no_materials: { tone: 'neutral', label: '연결 자료 없음' },
};

const day = (iso?: string | null) => {
  if (!iso) return null;
  const d = new Date(iso);
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return '오늘';
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
};

// repick/대상 카드(65:737). 검색 결과면 아래에 일치 근거 띠(66:943)가 붙는다.
function Card({ card, progress }: { card: TargetCard; progress?: Progress }) {
  const linked = day(card.lastLinkedAt);
  // [로컬 시연 전용] 진행 상태를 맨 앞에 붙인다.
  const done = progress === 'done' ? '✓ 해 봄' : progress === 'want' ? '할 일' : null;
  const meta =
    card.materialCount > 0
      ? [done, card.kind, `자료 ${card.materialCount}`, linked && `${linked} 연결`].filter(Boolean).join(' · ')
      : [card.kind, '연결된 자료 없음', card.memo && '직접 남긴 정보 있음'].filter(Boolean).join(' · ');
  return (
    <View>
      <Pressable
        onPress={() => router.push({ pathname: '/target/[id]', params: { id: card.id } })}
        accessibilityRole="button"
      >
        <TargetCardView
          name={`${card.name ?? '이름 없는 대상'}${card.nameConflict ? ' · 이름 확인 필요' : ''}`}
          meta={meta}
          badge={card.badge ? BADGE[card.badge] : undefined}
          empty={card.materialCount === 0}
          image={card.image}
        />
      </Pressable>
      {card.match && (
        <View style={styles.match}>
          <Text style={[type.caption, { color: colors.statusInfoText }]}>{card.match}</Text>
        </View>
      )}
    </View>
  );
}

/** 대상 탭(T2 66:813): 같은 대상의 자료를 모아 본다. 정렬 세 가지, 종류 칩 하나, 이름·남긴 정보 검색 */
export default function Targets() {
  const insets = useSafeAreaInsets();
  const fixture = useFixture();
  const [loaded, setList] = useState<TargetList | 'unavailable' | null>(null);
  const list = fixture?.targets ?? loaded;
  const [sort, setSort] = useState<Sort>('recent');
  const [kind, setKind] = useState<string | null>(null);
  const [input, setInput] = useState(fixture?.targetQuery ?? '');
  const [q, setQ] = useState(fixture?.targetQuery ?? '');
  const [sorting, setSorting] = useState(fixture?.sortSheet ?? false);
  const [emptyOpen, setEmptyOpen] = useState(fixture?.emptyOpen ?? false);
  const [reload, setReload] = useState(0);
  // [로컬 시연 전용] 진행 상태 거르기(기기에 저장한 값)
  const [stage, setStage] = useState<'all' | 'want' | 'done'>('all');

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
    if (fixture) return;
    let current = true;
    void store
      // 검색 중에는 종류 칩이 숨으므로 종류로 거르지 않는다.
      .targets(q ? { sort, q } : { sort, ...(kind ? { kind } : {}) })
      .then((result) => current && setList(result));
    return () => {
      current = false;
    };
  }, [sort, kind, q, reload, fixture]);

  const data = list && list !== 'unavailable' ? list : null;
  const progress = useProgressMap(data?.targets.map((t) => t.id) ?? [], reload);
  const hasProgress = Object.values(progress).some(Boolean);
  const shown = data ? data.targets.filter((t) => stage === 'all' || progress[t.id] === stage) : [];
  const nothingYet = data && !q && !kind && data.targets.length === 0 && data.empty.length === 0;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
        keyboardShouldPersistTaps="handled"
      >
        <Text style={[type.title, styles.text]}>대상</Text>
        <LibrarySwitch current="targets" />
        {nothingYet ? (
          <>
            <View style={styles.noneTop} />
            <View style={styles.none}>
              <Icon name="target" color={colors.textMuted} size={size.icon36} />
              <Text style={[type.heading, styles.text, styles.center]}>아직 대상이 없어요</Text>
              <Text style={[type.body, styles.center, { color: colors.textSecondary }]}>
                자료를 저장하면 그 안에서 찾은 대상이 여기 모여요. 같은 대상의 자료를 한곳에서 볼 수 있어요.
              </Text>
              <Button kind="secondary" label="보관함으로" style={styles.stretch} onPress={() => router.push('/library')} />
            </View>
          </>
        ) : (
          <>
            <View style={styles.search}>
              <Icon name="search" color={colors.textMuted} size={size.icon18} />
              <TextInput
                style={[type.body, styles.searchInput]}
                value={input}
                onChangeText={setInput}
                placeholder="대상 이름이나 남긴 정보로 찾기"
                placeholderTextColor={colors.textMuted}
                returnKeyType="search"
                accessibilityLabel="대상 찾기"
              />
              {input ? (
                <Pressable onPress={() => setInput('')} accessibilityRole="button" accessibilityLabel="지우기" hitSlop={8}>
                  <Icon name="x" color={colors.textMuted} size={size.icon18} />
                </Pressable>
              ) : null}
            </View>
            {/* 단순한 화면(features.simpleUi): 종류·진행 상태 칩은 ‘보기’ 시트 안에 있다. */}
            {!features.simpleUi && !q && data && data.kinds.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {[{ id: null, name: '전체' }, ...data.kinds].map((k) => (
                  <Chip
                    key={k.id ?? 'all'}
                    label={k.name}
                    variant={kind === k.id ? 'selected' : 'card'}
                    onPress={() => setKind(k.id)}
                    accessibilityState={{ selected: kind === k.id }}
                  />
                ))}
              </ScrollView>
            )}
            {!features.simpleUi && !q && hasProgress && (
              <View style={styles.stages}>
                {(
                  [
                    ['all', '전체'],
                    ['want', '할 일'],
                    ['done', '해 봄'],
                  ] as const
                ).map(([k, label]) => (
                  <Chip
                    key={k}
                    compact
                    label={`${label} ${k === 'all' ? (data?.targets.length ?? 0) : Object.values(progress).filter((p) => p === k).length}`}
                    variant={stage === k ? 'selected' : 'neutral'}
                    onPress={() => setStage(k)}
                    accessibilityState={{ selected: stage === k }}
                  />
                ))}
              </View>
            )}
            {list === 'unavailable' ? (
              <Text style={[type.body, styles.muted]}>연결되면 볼 수 있어요.</Text>
            ) : !data ? (
              <Text style={[type.body, styles.muted]}>불러오는 중…</Text>
            ) : (
              <>
                <View style={styles.row}>
                  <Text style={[type.label, styles.count]}>
                    대상 {shown.length + (q ? data.empty.length : 0)}개{q ? ' · 이름과 남긴 정보에서 찾음' : ''}
                  </Text>
                  {!q && (
                    <Pressable onPress={() => setSorting(true)} accessibilityRole="button" style={styles.row}>
                      <Text style={[type.label, styles.text]}>
                        {features.simpleUi
                          ? targetViewLabel(SORTS.find((s) => s.key === sort)?.label ?? '', data.kinds.find((k) => k.id === kind)?.name, stage)
                          : SORTS.find((s) => s.key === sort)?.label}
                      </Text>
                      <Icon name="down" color={colors.textPrimary} size={size.icon14} />
                    </Pressable>
                  )}
                </View>
                <View style={styles.list}>
                  {(q ? [...shown, ...data.empty] : shown).map((card) => (
                    <Card key={card.id} card={card} progress={progress[card.id]} />
                  ))}
                  {!q && data.empty.length > 0 && (
                    <>
                      <Pressable
                        style={emptyOpen ? styles.emptyOpen : styles.emptyBox}
                        onPress={() => setEmptyOpen((o) => !o)}
                        accessibilityRole="button"
                        accessibilityState={{ expanded: emptyOpen }}
                      >
                        {/* 접힘(T2 66:894)과 펼침(D5 130:1429)은 모양과 설명 위치가 다르다. */}
                        <View style={[styles.emptyHead, emptyOpen && styles.emptyHeadOpen]}>
                          <Text
                            style={[
                              type.bodyStrong,
                              styles.flex,
                              { color: emptyOpen ? colors.statusNeutralText : colors.textPrimary },
                            ]}
                          >
                            연결된 자료가 없는 대상 {data.empty.length}
                          </Text>
                          {emptyOpen ? (
                            <View style={styles.up}>
                              <Icon name="down-alt" color={colors.textSecondary} size={size.iconSmall} />
                            </View>
                          ) : (
                            <Icon name="down" color={colors.textSecondary} size={size.icon18} />
                          )}
                        </View>
                        {!emptyOpen && (
                          <Text style={[type.caption, { color: colors.textSecondary }]}>
                            연결을 정리해도 직접 남긴 정보는 보관해요. 눌러서 펼쳐요.
                          </Text>
                        )}
                      </Pressable>
                      {emptyOpen && (
                        <>
                          <Text
                            style={[type.caption, { color: colors.textMuted }]}
                            accessibilityLabel="연결을 정리해도 직접 남긴 정보는 보관해요. 눌러서 펼쳐요."
                          >
                            자료를 삭제하거나 연결을 풀어도 직접 남긴 정보는 여기 남아요. 새 자료 속 항목을 이 대상에 다시 연결할
                            수 있어요.
                          </Text>
                          {data.empty.map((card) => (
                            <Card key={card.id} card={card} />
                          ))}
                        </>
                      )}
                    </>
                  )}
                </View>
                {q ? (
                  <Pressable
                    style={styles.library}
                    onPress={() => router.push({ pathname: '/search', params: { q } })}
                    accessibilityRole="button"
                  >
                    <View style={styles.libraryBody}>
                      <Text style={[type.bodyStrong, { color: colors.actionPrimary }]}>자료에서 ‘{q}’ 찾기</Text>
                      <Text style={[type.caption, { color: colors.textSecondary }]}>보관함에서 저장 자료 단위로 찾아요</Text>
                    </View>
                    <Icon name="chev" color={colors.actionPrimary} size={size.iconSmall} />
                  </Pressable>
                ) : null}
              </>
            )}
          </>
        )}
      </ScrollView>
      <BottomSheet visible={sorting} onClose={() => setSorting(false)} title={features.simpleUi ? '보기' : '정렬'}>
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
            <Text style={[s.key === sort ? type.bodyStrong : type.body, styles.text, styles.flex]}>{s.label}</Text>
            {s.key === sort && <Icon name="check-alt" color={colors.actionPrimary} size={size.iconSmall} />}
          </Pressable>
        ))}
        {features.simpleUi && data && !q && (
          <TargetSheetFilters
            kinds={data.kinds}
            kind={kind}
            onKind={(id) => {
              setKind(id);
              setSorting(false);
            }}
            stage={stage}
            onStage={(next) => {
              setStage(next);
              setSorting(false);
            }}
            stageCounts={
              hasProgress
                ? {
                    all: data.targets.length,
                    want: Object.values(progress).filter((p) => p === 'want').length,
                    done: Object.values(progress).filter((p) => p === 'done').length,
                  }
                : undefined
            }
          />
        )}
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgPage },
  content: { paddingHorizontal: space.s16, paddingBottom: 160, gap: space.s12 },
  text: { color: colors.textPrimary },
  center: { textAlign: 'center', alignSelf: 'stretch' },
  flex: { flex: 1 },
  stretch: { alignSelf: 'stretch' },
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  // iOS TextInput은 lineHeight로 높이를 잡지 않아 줄 높이만큼 높이를 준다.
  searchInput: { flex: 1, color: colors.textPrimary, padding: 0, height: type.body.lineHeight },
  chips: { gap: space.s6 },
  stages: { flexDirection: 'row', gap: space.s6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  count: { flex: 1, color: colors.textSecondary },
  list: { gap: space.s10 },
  match: {
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.thumb,
    paddingHorizontal: space.s14,
    paddingVertical: space.s8,
  },
  library: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
  },
  libraryBody: { flex: 1, gap: space.s2 },
  emptyBox: {
    backgroundColor: colors.statusNeutralBg,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s4,
  },
  emptyOpen: { backgroundColor: colors.statusNeutralBg, borderRadius: radius.card, padding: space.s14 },
  emptyHead: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  emptyHeadOpen: { gap: space.s8 },
  // D5 130:1431: 아래 화살표를 180° 돌려 쓴다.
  up: { transform: [{ rotate: '180deg' }] },
  muted: { color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  noneTop: { height: size.emptyTop },
  none: {
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgCard,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.targetCard,
    paddingHorizontal: space.s20,
    paddingVertical: space.s24,
  },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingVertical: space.s12 },
});
