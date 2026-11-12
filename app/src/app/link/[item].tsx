import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../../core/expo';
import type { LinkCompared, LinkComparison, LinkDecision, TargetCard } from '../../core/store';
import { Button, StatusBadge } from '../../design';
import { useFixture } from '../../fixture';
import { Icon } from '../../icons';
import { LinkFailedBanner } from '../../organization';
import { colors, radius, screenTop, size, space, type } from '../../ui';

/** 후보·현재 연결·직접 고른 대상 카드: 맞는 점·다른 점·내 보관함의 이 대상 자료 수 */
function TargetChoice({
  target,
  selected,
  onSelect,
  badge,
}: {
  target: LinkCompared;
  selected: boolean;
  onSelect?: () => void;
  badge?: string;
}) {
  return (
    <Pressable
      style={[styles.choice, selected && styles.choiceSelected]}
      onPress={onSelect}
      disabled={!onSelect}
      accessibilityRole="radio"
      accessibilityState={{ checked: selected }}
    >
      <View style={styles.choiceHead}>
        {onSelect && <View style={[styles.radio, selected && styles.radioOn]} />}
        <Text style={[type.bodyStrong, styles.grow, styles.text]}>{target.name ?? '이름 없는 대상'}</Text>
        {badge && <StatusBadge tone="warn" label={badge} />}
      </View>
      {target.matches.length > 0 && (
        <Text style={[type.caption, styles.secondary]}>맞는 점 · {target.matches.join(', ')}</Text>
      )}
      {target.differences.map((d) => (
        <Text key={d} style={[type.caption, styles.warn]}>
          다른 점 · {d}
        </Text>
      ))}
      <Text style={[type.caption, styles.muted]}>내 보관함의 이 대상 자료 {target.materialCount}개</Text>
    </Pressable>
  );
}

/**
 * 항목 연결 비교: 후보 확인(이 대상에 연결 / 해당 없음 / 나중에 확인 / 다른 대상 직접 찾기),
 * 연결 확인 필요(유지 / 해제 / 재연결 / 나중에), 연결된 항목의 해제·다른 대상에 연결.
 * 아무것도 고르지 않고 나가면 아무것도 바뀌지 않는다(무응답은 동의가 아니다).
 * 반영 중에도 화면을 떠날 수 있다. 반영 중·반영 실패는 store에 남아 자료 상세에서도 보이고 다시 시도할 수 있다.
 */
export default function LinkScreen() {
  // target: 다시 보낸 결정이 한 번 더 확인을 요구했을 때 그 대상을 고른 채로 연다.
  const { item, target } = useLocalSearchParams<{ item: string; target?: string }>();
  const fixture = useFixture();
  const insets = useSafeAreaInsets();
  const [data, setData] = useState<LinkComparison | 'unavailable' | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<LinkCompared | null>(null);
  const [searching, setSearching] = useState(false);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<TargetCard[] | null>(null);
  const [, setTick] = useState(0);
  useEffect(() => store.subscribe(() => setTick((n) => n + 1)), []);
  // 반영 중에 화면을 떠났으면 결과가 와도 다른 화면을 닫거나 알림을 띄우지 않는다.
  const mounted = useRef(true);
  useEffect(
    () => () => {
      mounted.current = false;
    },
    [],
  );
  const work = store.linkState(item);
  const applying = work?.state === 'applying';
  const failed = work?.state === 'failed' ? work.decision : null;

  useEffect(() => {
    if (fixture?.link) {
      setData(fixture.link.comparison);
      setSelected(fixture.link.selected ?? null);
      return;
    }
    let current = true;
    void store.itemLink(item, target).then((d) => {
      if (!current) return;
      setData(d);
      if (d !== 'unavailable' && d.picked) {
        setPicked(d.picked);
        setSelected(d.picked.targetId);
      }
    });
    return () => {
      current = false;
    };
  }, [item, target, fixture]);

  async function submit(decision: LinkDecision) {
    try {
      const result = await store.decideLink(item, decision);
      if (!mounted.current) return;
      if (result === 'conflict') {
        const target = [...(data && data !== 'unavailable' ? data.candidates : []), picked].find(
          (t) => t?.targetId === decision.targetId,
        );
        Alert.alert('구분 정보가 서로 달라요', [...(target?.differences ?? []), '그래도 이 대상에 연결할까요?'].join('\n'), [
          { text: '취소', style: 'cancel' },
          { text: '그래도 연결', onPress: () => void submit({ ...decision, confirmed: true }) },
        ]);
        return;
      }
      router.back();
    } catch {
      // 아무것도 바뀌지 않았다. 반영 실패는 store에 남아 고른 것 그대로 다시 시도할 수 있다.
    }
  }

  async function search() {
    const list = await store.targets({ q: query.trim() });
    setResults(list === 'unavailable' ? [] : [...list.targets, ...list.empty]);
  }

  async function pick(targetId: string) {
    const d = await store.itemLink(item, targetId);
    if (d === 'unavailable' || !d.picked) return;
    setPicked(d.picked);
    setSelected(targetId);
    setSearching(false);
  }

  if (!data || data === 'unavailable') {
    return (
      <View style={[styles.screen, { paddingTop: screenTop(insets.top) }]}>
        <Text style={[type.body, styles.loading]}>{data === null ? '불러오는 중…' : '연결되면 볼 수 있어요.'}</Text>
      </View>
    );
  }

  const name = data.name || '이 대상';
  const others = data.otherItems.filter(Boolean);
  const shown = new Set([data.current?.targetId, ...data.candidates.map((c) => c.targetId)]);
  const canLink = selected !== null && selected !== data.current?.targetId;

  return (
    <View style={styles.screen}>
      <ScrollView
        contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}
        keyboardShouldPersistTaps="handled"
      >
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
          </Pressable>
          <Text style={[type.heading, styles.text]}>{name} 연결 확인</Text>
        </View>
        {failed && (
          <LinkFailedBanner
            name={name}
            onRetry={() => void submit(failed)}
            onCancel={() => {
              store.cancelLink(item);
              setSelected(null);
            }}
          />
        )}
        <View style={styles.scope}>
          <Icon name="scope" color={colors.statusInfoText} size={size.icon18} />
          <Text style={[type.caption, styles.grow, styles.info]}>
            이 자료의 {name} 연결만 바뀌어요. {others.length > 0 ? `같은 자료의 ${others.join('·')} 연결·` : ''}원본·메모·분류는
            그대로예요.
          </Text>
        </View>
        <View style={styles.clues}>
          <Text style={[type.label, styles.muted]}>원본 단서</Text>
          <Text style={[type.body, styles.text]}>{data.clues.length > 0 ? data.clues.join(' · ') : '읽은 단서가 없어요'}</Text>
        </View>
        {data.current && (
          <>
            <Text style={[type.label, styles.muted]}>지금 연결</Text>
            {data.needsConfirmation && (
              <Text style={[type.caption, styles.warn]}>연결은 그대로예요. 새 근거가 지금 대상과 달라 확인이 필요해요.</Text>
            )}
            <TargetChoice target={data.current} selected={false} badge={data.needsConfirmation ? '확인 필요' : undefined} />
          </>
        )}
        {(data.candidates.length > 0 || picked) && <Text style={[type.label, styles.muted]}>후보</Text>}
        {data.candidates.map((c) => (
          <TargetChoice key={c.targetId} target={c} selected={selected === c.targetId} onSelect={() => setSelected(c.targetId)} />
        ))}
        {picked && !shown.has(picked.targetId) && (
          <TargetChoice
            target={picked}
            selected={selected === picked.targetId}
            onSelect={() => setSelected(picked.targetId)}
            badge={picked.conflict ? '구분 충돌' : '직접 찾음'}
          />
        )}
        {searching && (
          <View style={styles.search}>
            <TextInput
              style={[type.body, styles.input]}
              value={query}
              onChangeText={setQuery}
              onSubmitEditing={() => void search()}
              placeholder="대상 이름이나 남긴 정보로 찾기"
              returnKeyType="search"
              autoFocus
              accessibilityLabel="대상 찾기"
            />
            {results?.length === 0 && <Text style={[type.caption, styles.muted]}>찾은 대상이 없어요</Text>}
            {results
              ?.filter((r) => !shown.has(r.id))
              .map((r) => (
                <Pressable key={r.id} style={styles.result} onPress={() => void pick(r.id)} accessibilityRole="button">
                  <Text style={[type.bodyStrong, styles.text]}>{r.name ?? '이름 없는 대상'}</Text>
                  <Text style={[type.caption, styles.muted]}>
                    {r.kind ? `${r.kind} · ` : ''}자료 {r.materialCount}
                  </Text>
                </Pressable>
              ))}
          </View>
        )}
        <View style={styles.actions}>
          {data.candidates.length > 0 && (
            <TextButton label="해당 없음" disabled={applying} onPress={() => void submit({ decision: 'none' })} />
          )}
          <TextButton label="다른 대상 직접 찾기" disabled={applying} onPress={() => setSearching((s) => !s)} />
          {(data.candidates.length > 0 || data.needsConfirmation) && !data.deferred && (
            <TextButton label="나중에 확인" disabled={applying} onPress={() => void submit({ decision: 'defer' })} />
          )}
          {data.needsConfirmation && (
            <TextButton label="연결 유지" disabled={applying} onPress={() => void submit({ decision: 'keep' })} />
          )}
          {data.current && (
            <TextButton label="연결 해제" disabled={applying} onPress={() => void submit({ decision: 'unlink' })} />
          )}
        </View>
        {data.deferred && <Text style={[type.caption, styles.muted]}>나중에 확인하기로 했어요. 새 근거가 생기면 다시 알려 드려요.</Text>}
      </ScrollView>
      <View style={styles.footer}>
        {applying && <StatusBadge tone="info" label="반영 중" />}
        {(data.candidates.length > 0 || picked) && (
          <Button
            label={data.current ? '이 대상으로 바꿔 연결' : '이 대상에 연결'}
            disabled={!canLink || applying}
            onPress={() => selected && void submit({ decision: 'link', targetId: selected })}
          />
        )}
      </View>
    </View>
  );
}

function TextButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  return <Button kind="text" label={label} onPress={onPress} disabled={disabled} />;
}

// I 34:166
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, gap: space.s12 },
  grow: { flex: 1 },
  text: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  warn: { color: colors.statusWarnText },
  info: { color: colors.statusInfoText },
  loading: { color: colors.textMuted, textAlign: 'center', marginTop: 40 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  scope: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s8,
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.control,
    padding: space.s12,
  },
  clues: { gap: space.s4 },
  choice: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    padding: space.s14,
    gap: space.s6,
  },
  // 고른 후보 테두리 2(34:188). 라디오 테두리와 같은 값이다.
  choiceSelected: { borderColor: colors.actionPrimary, borderWidth: size.radioBorder },
  choiceHead: { flexDirection: 'row', alignItems: 'center', gap: space.s10 },
  radio: {
    width: size.radio,
    height: size.radio,
    borderRadius: radius.pill,
    borderWidth: size.radioBorder,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPage,
  },
  radioOn: { borderWidth: size.radioBorderOn, borderColor: colors.actionPrimary },
  search: { gap: space.s8 },
  input: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    padding: space.s12,
    color: colors.textPrimary,
  },
  result: { backgroundColor: colors.bgPage, borderRadius: radius.control, padding: space.s12, gap: space.s2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap' },
  footer: { paddingHorizontal: space.s16, paddingTop: space.s12, paddingBottom: space.s24, gap: space.s8 },
});
