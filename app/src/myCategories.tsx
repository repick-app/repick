import { File, Paths } from 'expo-file-system';
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { NameForm } from './bundles';
import type { FacetIndex } from './core/groups';
import { type MyCategory, categoryKey, inCategory, putIn, sameName, takeOut } from './core/myCategories';
import { BottomSheet, Button } from './design';
import { Icon } from './icons';
import { type Card, cardTitle } from './materials';
import { colors, radius, size, space, type } from './ui';

/**
 * 기능 ‘내 카테고리’(features.myCategories): 보관함 ‘종류별’에 내가 카테고리를 더한다(core/myCategories.ts).
 * - 왼쪽 줄 아래의 ‘＋ 카테고리’로 이름만 정해 만든다. 이름과 맞는 메모(종류·주제·이름에 그 낱말이 있는 메모)는 에이전트가 그 카테고리에 넣는다.
 * - 메모를 길게 눌러 ‘카테고리 정하기’로 직접 넣거나 뺀다(메모 탭과 보관함 어디서든). 그 자리에서 새 카테고리를 만들어 넣을 수도 있다.
 * - 더한 카테고리에 든 메모는 원래 카테고리에서 빠진다. 이름 옆 ‘관리’로 카테고리를 지우면 메모는 원래 카테고리로 돌아간다.
 * 서버에 카테고리 API가 없어 이 기기에만 적어 둔다(고정한 메모·챙긴 표시와 같다). 메모가 늘어도 되게 파일에 적는다.
 * 이 파일은 그 값과 조각이다. 놓는 자리는 libraryPanes.tsx와 memoWall.tsx의 길게 누르기 시트다.
 */
const FILE = 'my-categories.json';
const NONE: MyCategory[] = [];

let list: MyCategory[] | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []);

function parse(text: string): MyCategory[] {
  const rows: unknown = JSON.parse(text);
  if (!Array.isArray(rows)) return [];
  return rows
    .filter((row): row is { name: string; by?: unknown; add?: unknown; drop?: unknown } => !!row && typeof row.name === 'string' && !!row.name.trim())
    .map((row) => ({ name: row.name, by: row.by === 'agent' ? 'agent' : 'me', add: strings(row.add), drop: strings(row.drop) }));
}

function load(): Promise<void> {
  loading ??= (async () => {
    try {
      const file = new File(Paths.document, FILE);
      list = file.exists ? parse(await file.text()) : [];
    } catch {
      list = [];
    }
    tell();
  })();
  return loading;
}

function save(next: MyCategory[]) {
  list = next;
  tell();
  try {
    new File(Paths.document, FILE).write(JSON.stringify(next));
  } catch {
    // 기기에 적지 못해도 화면 상태는 유지한다.
  }
}

/** 더한 카테고리(만든 순서). 읽기 전에는 비어 있다. */
export function useMyCategories(): MyCategory[] {
  useEffect(() => void load(), []);
  return useSyncExternalStore(subscribe, () => list ?? NONE);
}

/** 카테고리를 더하고 그 키를 준다. 같은 이름이 이미 있으면 그것의 키를 준다. */
export async function addCategory(name: string, by: MyCategory['by']): Promise<string> {
  await load();
  const now = list ?? [];
  const same = now.find((category) => sameName(category.name, name));
  if (!same) save([...now, { name: name.trim(), by, add: [], drop: [] }]);
  return categoryKey(same?.name ?? name);
}

/** 카테고리만 지운다. 메모는 원래 카테고리로 돌아간다. */
export async function removeCategory(name: string) {
  await load();
  save((list ?? []).filter((category) => !sameName(category.name, name)));
}

async function changeCategory(name: string, change: (category: MyCategory) => MyCategory) {
  await load();
  save((list ?? []).map((category) => (sameName(category.name, name) ? change(category) : category)));
}

/** 메모를 카테고리 이름과 견줄 낱말: 에이전트가 붙인 종류·주제와 메모의 이름 */
export function wordsOf(card: Card, facets: FacetIndex | null): string[] {
  const facet = facets?.byId.get(card.id);
  const tags = facet ? [...facet.kinds, ...facet.topics] : [card.targetKind, card.topic];
  return [...tags, card.targets || cardTitle(card.preview, card.kind)].filter((word): word is string => !!word);
}

/** 왼쪽 줄 아래에 붙여 두는 ‘＋ 카테고리’(줄이 길어도 늘 보인다) */
export function CategoryAdd({ onPress }: { onPress: () => void }) {
  return (
    <Pressable style={styles.add} onPress={onPress} accessibilityRole="button" accessibilityLabel="카테고리 더하기">
      <Icon name="plus" color={colors.actionPrimary} size={size.icon} />
      <Text style={[type.caption, styles.action]}>카테고리</Text>
    </Pressable>
  );
}

/**
 * 기준 칩 아래의 새 카테고리 이름 칸. 이미 있는 이름(더한 것이든 원래 것이든)을 적으면 새로 만들지 않고 그 카테고리를 보인다.
 * taken: 지금 놓인 카테고리의 키와 이름. children: 이름 칸 아래에 이어 놓을 것(에이전트의 카테고리 설정).
 */
export function CategoryForm({
  taken,
  onCreated,
  onCancel,
  children,
}: {
  taken: { key: string; name: string }[];
  onCreated: (key: string) => void;
  onCancel: () => void;
  children?: ReactNode;
}) {
  return (
    <>
      <NameForm
        label="새 카테고리 · 이름과 맞는 메모는 저절로 들어가요"
        placeholder="카테고리 이름"
        submit="만들기"
        failedText="카테고리를 만들지 못했어요. 입력한 이름은 그대로 두었어요."
        onSubmit={async (name) => onCreated(taken.find((group) => sameName(group.name, name))?.key ?? (await addCategory(name, 'me')))}
        onCancel={onCancel}
      />
      {children}
    </>
  );
}

/** 이름 줄 오른쪽의 ‘관리’: 더한 카테고리를 지운다(메모는 지우지 않는다). */
export function CategoryManage({ category, onGone }: { category: MyCategory; onGone: () => void }) {
  const ask = () =>
    Alert.alert(
      `‘${category.name}’ · ${category.by === 'agent' ? '에이전트가' : '내가'} 만든 카테고리`,
      '카테고리를 지워도 메모는 지워지지 않고 원래 카테고리로 돌아가요.',
      [
        { text: '취소', style: 'cancel' },
        {
          text: '카테고리 지우기',
          style: 'destructive',
          onPress: () => {
            onGone();
            void removeCategory(category.name);
          },
        },
      ],
    );
  return (
    <Pressable onPress={ask} accessibilityRole="button" accessibilityLabel={`${category.name} 카테고리 관리`} hitSlop={8}>
      <Text style={[type.label, styles.action]}>관리</Text>
    </Pressable>
  );
}

/** 더한 카테고리가 아직 비어 있을 때의 안내 */
export function CategoryEmpty() {
  return (
    <Text style={[type.body, styles.muted]}>
      아직 든 메모가 없어요. 이름과 맞는 메모를 맡기면 여기에 들어와요. 메모를 길게 눌러 ‘카테고리 정하기’로 직접 넣을 수도 있어요.
    </Text>
  );
}

/**
 * ‘카테고리 정하기’ 시트: 메모 하나를 더한 카테고리에 넣거나 뺀다. 새 카테고리를 만들어 바로 넣을 수도 있다.
 * start(card)로 열고, element를 화면에 한 번 놓는다.
 */
export function useCategoryPick(facets: FacetIndex | null) {
  const mine = useMyCategories();
  const [card, setCard] = useState<Card | null>(null);
  const [name, setName] = useState('');
  const close = () => {
    setCard(null);
    setName('');
  };
  const memo = card ? { id: card.id, words: wordsOf(card, facets) } : null;
  const fresh = name.trim();
  const element = (
    <BottomSheet visible={!!card} onClose={close} title="카테고리 정하기" subtitle={card ? card.targets || cardTitle(card.preview, card.kind) : undefined} dense>
      {card && memo && (
        <>
          {mine.map((category) => {
            const inside = inCategory(category, memo);
            return (
              <Pressable
                key={category.name}
                style={styles.pick}
                onPress={() => {
                  void changeCategory(category.name, (now) => (inside ? takeOut(now, card.id) : putIn(now, card.id)));
                  close();
                }}
                accessibilityRole="button"
              >
                <Text style={[type.bodyStrong, styles.primary]}>{inside ? `‘${category.name}’에서 빼기` : `‘${category.name}’에 넣기`}</Text>
              </Pressable>
            );
          })}
          <View style={styles.fresh}>
            <TextInput
              style={[type.body, styles.input]}
              value={name}
              onChangeText={setName}
              maxLength={100}
              placeholder="새 카테고리 이름"
              placeholderTextColor={colors.textMuted}
              accessibilityLabel="새 카테고리 이름"
            />
            <Button
              label="만들어 넣기"
              disabled={!fresh}
              accessibilityState={{ disabled: !fresh }}
              onPress={() => {
                void addCategory(fresh, 'me').then(() => changeCategory(fresh, (now) => putIn(now, card.id)));
                close();
              }}
            />
          </View>
        </>
      )}
    </BottomSheet>
  );
  return { start: setCard, element };
}

const styles = StyleSheet.create({
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  // 왼쪽 줄의 카테고리와 가운데를 맞춘다(줄의 왼쪽 여백 8).
  add: { alignItems: 'center', gap: space.s2, paddingVertical: space.s10, paddingHorizontal: space.s4, marginLeft: space.s8 },
  pick: { alignSelf: 'stretch', paddingVertical: space.s14 },
  fresh: { gap: space.s8, paddingTop: space.s8 },
  input: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.control,
    // 높이를 정하고 위아래 여백을 두지 않는다(Android에서 안내 글이 위로 잘리지 않게, 메모 탭의 찾기 칸과 같다).
    height: size.search,
    paddingVertical: 0,
    paddingHorizontal: space.s12,
    color: colors.textPrimary,
  },
});
