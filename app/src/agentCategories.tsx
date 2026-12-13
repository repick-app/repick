import { File, Paths } from 'expo-file-system';
import { type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { DeskActions, DeskAsk, DeskChoice, DeskSay } from './agentDesk';
import { type FacetIndex, NO_TARGET, OTHER_KIND } from './core/groups';
import { type Sprout, type SproutGroup, sproutWhy, sprouts } from './core/agentCategories';
import { type MyCategory, categoryKey, norm } from './core/myCategories';
import { askLabel, namesLine } from './core/recommend';
import { Toggle } from './design';
import { features } from './features';
import type { Card } from './materials';
import { addCategory, removeCategory } from './myCategories';
import { colors, radius, space, type } from './ui';

/**
 * 기능 ‘에이전트의 카테고리’(features.agentCategories): 에이전트도 보관함 ‘종류별’에 카테고리를 더한다(core/agentCategories.ts).
 * - 더할 만한 때: 맞는 카테고리가 없어 모아 둔 메모 가운데 같은 종류가 둘 이상일 때, 여섯 개 넘게 늘어난 카테고리 안에 같은 자세한 종류가 둘 이상일 때.
 *   모델을 쓰지 않는다. 에이전트가 정리하며 붙여 둔 자세한 종류를 센다.
 * - 기본은 먼저 묻는다: 보관함의 에이전트 자리에서 ‘‘라멘집’ 카테고리를 만들까요?’ · ‘승인’ ‘거절’(추천과 승인과 같은 모양이다).
 * - ‘＋ 카테고리’를 누르면 나오는 ‘에이전트가 알아서 만들기’를 켜 두면 묻지 않고 만들고 ‘만들어 두었어요’로 알린다.
 * - 어느 쪽이든 만든 뒤에는 ‘되돌리기’·‘확인’이 남는다. 거절하거나 되돌린 이름은 다시 꺼내지 않는다.
 * 설정과 거절한 이름은 이 기기에만 저장된다. 내 카테고리(myCategories)와 에이전트 자리의 배치(oneDesk)가 켜져 있어야 한다.
 */
type Settings = { auto: boolean; off: string[] };
const FILE = 'agent-categories.json';
const DEFAULT: Settings = { auto: false, off: [] };

let settings: Settings | null = null;
let loading: Promise<void> | null = null;
/** 에이전트가 방금 만든 카테고리(최근 것부터). 앱을 다시 열면 비어 있다. */
type Made = { name: string; names: string[] };
let made: Made[] = [];
const growing = new Set<string>();
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

function load(): Promise<void> {
  loading ??= (async () => {
    try {
      const file = new File(Paths.document, FILE);
      const saved: unknown = file.exists ? JSON.parse(await file.text()) : null;
      const row = saved && typeof saved === 'object' ? (saved as { auto?: unknown; off?: unknown }) : {};
      settings = { auto: row.auto === true, off: Array.isArray(row.off) ? row.off.filter((name): name is string => typeof name === 'string') : [] };
    } catch {
      settings = DEFAULT;
    }
    tell();
  })();
  return loading;
}

function save(next: Settings) {
  settings = next;
  tell();
  try {
    new File(Paths.document, FILE).write(JSON.stringify(next));
  } catch {
    // 기기에 적지 못해도 화면 상태는 유지한다.
  }
}

function useSettings(): Settings | null {
  useEffect(() => void load(), []);
  return useSyncExternalStore(subscribe, () => settings);
}

const setMade = (next: Made[]) => {
  made = next;
  tell();
};

/** 카테고리를 만들고 한 일을 알림에 남긴다. 만든 카테고리의 키를 준다. */
async function grow(sprout: Sprout, names: string[]): Promise<string> {
  const key = norm(sprout.name);
  if (growing.has(key)) return categoryKey(sprout.name);
  growing.add(key);
  try {
    const made_ = await addCategory(sprout.name, 'agent');
    setMade([{ name: sprout.name, names }, ...made.filter((report) => norm(report.name) !== key)]);
    return made_;
  } finally {
    growing.delete(key);
  }
}

/** 다시 꺼내지 않을 이름으로 적는다(거절 · 되돌리기). */
function never(name: string) {
  const now = settings ?? DEFAULT;
  if (!now.off.some((other) => norm(other) === norm(name))) save({ ...now, off: [...now.off, name] });
}

type Pane = { name: string; cards: Card[]; mine?: MyCategory };

/** 종류별 그룹에서 에이전트가 더할 만한 카테고리를 찾을 재료: 더한 카테고리는 빼고, 메모마다 자세한 종류(종류가 없으면 주제)를 낸다. */
function sproutGroups(groups: Pane[], facets: FacetIndex): SproutGroup[] {
  return groups
    .filter((group) => !group.mine)
    .map((group) => ({
      name: group.name,
      loose: group.name === OTHER_KIND || group.name === NO_TARGET,
      memos: group.cards.map((card) => {
        const facet = facets.byId.get(card.id);
        const detail = (facet?.kinds ?? []).filter((kind) => !facets.kindGroups.includes(kind));
        return { id: card.id, kinds: facet?.kinds.length ? detail : (facet?.topics ?? []) };
      }),
    }));
}

/**
 * 보관함이 쓰는 값: 에이전트가 만든 카테고리의 알림(made)과 만들자는 물음(ask). 둘 다 에이전트 자리 안에 놓는 조각이다.
 * groups: 종류별 그룹(더한 카테고리가 얹힌 것), nameOf: 메모의 이름, onShow: 그 카테고리를 골라 보인다.
 */
export function useGrowth(
  groups: Pane[],
  facets: FacetIndex | null,
  nameOf: (id: string) => string,
  onShow: (key: string) => void,
): { made: ReactNode; ask: ReactNode } {
  const now = useSettings();
  const reports = useSyncExternalStore(subscribe, () => made);
  const [busy, setBusy] = useState(false);
  // 큰 종류 목록이 없으면(서버 기능이 꺼졌거나 아직 읽지 못함) 찾지 않는다.
  const found =
    now && facets?.kindGroups.length
      ? sprouts(sproutGroups(groups, facets), [...facets.kindGroups, ...groups.map((group) => group.name)], now.off)
      : [];
  const names = (sprout: Sprout) => sprout.ids.map(nameOf);
  const auto = !!now?.auto;
  const signature = found.map((sprout) => sprout.name).join('|');
  // 알아서 만들기를 켜 두었으면 묻지 않고 만든다.
  useEffect(() => {
    if (!auto) return;
    for (const sprout of found) void grow(sprout, names(sprout));
    // found는 그릴 때마다 새 값이라 이름으로 본다.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, signature]);

  const report = reports[0];
  const close = (name: string) => setMade(made.filter((other) => other.name !== name));
  const sprout = auto ? undefined : found[0];
  const buttons = sprout ? (
    <DeskActions>
      <DeskChoice
        primary
        label="승인"
        disabled={busy}
        onPress={() => {
          setBusy(true);
          void grow(sprout, names(sprout))
            .then(onShow)
            .finally(() => setBusy(false));
        }}
        hint="카테고리를 만들고 그 메모를 옮겨요"
      />
      <DeskChoice label="거절" disabled={busy} onPress={() => never(sprout.name)} hint="이 이름으로는 다시 묻지 않아요" />
    </DeskActions>
  ) : null;
  // 알기 쉬운 추천(features.clearAsk): 어떤 행동인지 · 물음 · 까닭 · 옮길 메모를 한 장에 보인다.
  const clear = sprout && features.clearAsk ? (
    <DeskAsk
      label={askLabel('카테고리 만들기', found.length)}
      title={`‘${sprout.name}’ 카테고리를 만들까요?`}
      why={sproutWhy(sprout)}
      memos={sprout.ids.map((id) => ({ id, name: nameOf(id) }))}
      working={busy}
    >
      {buttons}
    </DeskAsk>
  ) : null;
  return {
    made: report ? (
      <View style={styles.say} accessibilityLiveRegion="polite">
        <DeskSay
          head={{ title: `‘${report.name}’ 카테고리를 만들어 두었어요`, detail: namesLine(report.names), working: false }}
          onPress={() => onShow(categoryKey(report.name))}
          hint="그 카테고리를 봐요"
          lines={2}
        />
        <DeskActions>
          <DeskChoice
            label="되돌리기"
            onPress={() => {
              never(report.name);
              void removeCategory(report.name);
              close(report.name);
            }}
            hint="만든 카테고리를 지우고 다시 만들지 않아요. 메모는 원래 카테고리로 돌아가요"
          />
          <DeskChoice label="확인" onPress={() => close(report.name)} />
        </DeskActions>
      </View>
    ) : null,
    ask: clear ?? (sprout ? (
      <View style={styles.say} accessibilityLiveRegion="polite">
        <DeskSay
          head={{
            title: `‘${sprout.name}’ 카테고리를 만들까요?`,
            detail: [sprout.from ? `${sprout.from.name} ${sprout.from.count}개 중 ${sprout.ids.length}개` : `맞는 카테고리가 없던 메모 ${sprout.ids.length}개`, namesLine(names(sprout), 2)].join(' · '),
            working: busy,
          }}
          lines={2}
        />
        <DeskActions>
          <DeskChoice
            primary
            label="승인"
            disabled={busy}
            onPress={() => {
              setBusy(true);
              void grow(sprout, names(sprout))
                .then(onShow)
                .finally(() => setBusy(false));
            }}
            hint="카테고리를 만들고 그 메모를 옮겨요"
          />
          <DeskChoice label="거절" disabled={busy} onPress={() => never(sprout.name)} hint="이 이름으로는 다시 묻지 않아요" />
        </DeskActions>
      </View>
    ) : null),
  };
}

/** ‘＋ 카테고리’의 이름 칸 아래에 놓는 줄: 에이전트가 묻지 않고 만들게 할지 */
export function GrowToggle() {
  const now = useSettings();
  const on = !!now?.auto;
  return (
    <View style={styles.toggle}>
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, styles.primary]}>에이전트가 알아서 만들기</Text>
        <Text style={[type.caption, styles.muted]}>
          {on ? '같은 종류의 메모가 모이면 묻지 않고 카테고리를 만들고 알려 드려요. 만든 뒤에 되돌릴 수 있어요.' : '켜 두면 같은 종류의 메모가 모일 때 묻지 않고 만들어요. 꺼 두면 만들기 전에 여쭤봐요.'}
        </Text>
      </View>
      <Toggle compact value={on} onValueChange={(value) => void load().then(() => save({ ...(settings ?? DEFAULT), auto: value }))} label="에이전트가 알아서 카테고리 만들기" />
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  say: { gap: space.s10 },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
});
