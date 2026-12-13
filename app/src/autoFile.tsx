import { AgentMark } from './agentMark';
import { router, useFocusEffect } from 'expo-router';
import * as SecureStore from 'expo-secure-store';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { readFinished } from './bundleFinish';
import { store } from './core/expo';
import { Toggle } from './design';
import { features } from './features';
import { Icon } from './icons';
import { cardTitle, serverCard } from './materials';
import { colors, radius, size, space, type } from './ui';

// ‘자동으로 담기’ 설정과 되돌린 자료 목록은 서버 API가 없어 이 기기에만 저장한다(expo-secure-store).
const clean = (id: string) => id.replace(/[^A-Za-z0-9._-]/g, '');
const autoKey = (id: string) => `bundle_auto_${clean(id)}`;
const skipKey = (id: string) => `bundle_auto_skip_${clean(id)}`;
/** 되돌린 자료를 기억하는 수(값 하나의 크기 한도 안에 들게) */
const SKIPS = 40;

async function readAuto(id: string) {
  return (await SecureStore.getItemAsync(autoKey(id)).catch(() => null)) === '1';
}

async function readSkips(id: string): Promise<string[]> {
  try {
    const list = JSON.parse((await SecureStore.getItemAsync(skipKey(id))) ?? '[]');
    return Array.isArray(list) ? list : [];
  } catch {
    return [];
  }
}

/** 에이전트가 알아서 담은 일 한 건(묶음 하나). 앱을 다시 열면 비어 있다. */
export type FileReport = { bundleId: string; bundleName: string; ids: string[]; names: string[] };

let reports: FileReport[] = [];
const listeners = new Set<() => void>();
const setReports = (next: FileReport[]) => {
  reports = next;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

let running = false;
let again = false;
// 이번 실행에서 이미 담아 본 자료(담기지 않은 후보를 되풀이해 보내지 않는다)
const tried = new Set<string>();

/**
 * ‘자동으로 담기’를 켠 묶음에 넣을 만한 새 자료(서버가 규칙으로 고른 추가 후보)가 있으면 바로 담고 알림에 남긴다.
 * 끝낸 묶음과 사용자가 되돌린 자료는 담지 않는다. 자료·묶음이 바뀔 때마다 부른다(겹쳐 돌지 않는다).
 */
export async function fileNow() {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    const bundles = await store.bundles();
    if (bundles === 'unavailable') return;
    for (const bundle of bundles) {
      if (!(await readAuto(bundle.id))) continue;
      if (features.bundleFinish && (await readFinished(bundle.id))) continue;
      const candidates = await store.bundleCandidates(bundle.id);
      if (candidates === 'unavailable') continue;
      const skips = new Set(await readSkips(bundle.id));
      const fresh = candidates.filter((c) => !skips.has(c.material.id) && !tried.has(`${bundle.id}:${c.material.id}`));
      if (!fresh.length) continue;
      const ids = fresh.map((c) => c.material.id);
      ids.forEach((id) => tried.add(`${bundle.id}:${id}`));
      // 담지 못하면 묶음은 그대로다. 후보는 묶음 상세의 ‘넣을 만한 새 자료’에 남는다.
      const added = await store.addCandidates(bundle.id, ids).catch(() => 0);
      if (!added) continue;
      const names = fresh.map((c) => {
        const card = serverCard(c.material);
        return card.targets || cardTitle(card.preview, card.kind);
      });
      const before = reports.find((r) => r.bundleId === bundle.id);
      setReports([
        { bundleId: bundle.id, bundleName: bundle.name, ids: [...(before?.ids ?? []), ...ids], names: [...(before?.names ?? []), ...names] },
        ...reports.filter((r) => r.bundleId !== bundle.id),
      ]);
    }
  } finally {
    running = false;
    if (again) {
      again = false;
      void fileNow();
    }
  }
}

/** 다른 계기가 없어도 다시 확인하는 간격(ms). 서버는 추가 후보를 정리 직후와 주기 점검 때 만든다. */
const RECHECK = 60000;

/**
 * 기능 ‘묶음에 자동으로 담기’(features.autoFile)를 돌리는 자리. 탭 화면에 한 번 놓는다(그리는 것은 없다).
 * 앱을 쓰는 동안 자료·묶음이 바뀔 때, 새 자료의 정리가 끝났을 때(agentReport.tsx가 부른다), 그리고 1분마다 확인한다.
 */
export function AutoFiler() {
  useEffect(() => {
    if (!features.autoFile) return;
    void fileNow();
    const unsubscribe = store.subscribe(() => void fileNow());
    const timer = setInterval(() => void fileNow(), RECHECK);
    return () => {
      unsubscribe();
      clearInterval(timer);
    };
  }, []);
  return null;
}

/** 묶음 상세의 ‘새 자료 자동으로 담기’ 줄. 켜면 지금 있는 추가 후보부터 바로 담는다. */
export function AutoFileToggle({ id }: { id: string }) {
  const [on, setOn] = useState(false);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      void readAuto(id).then((value) => current && setOn(value));
      return () => {
        current = false;
      };
    }, [id]),
  );
  async function change(value: boolean) {
    setOn(value);
    try {
      if (value) await SecureStore.setItemAsync(autoKey(id), '1');
      else {
        // 끄면 되돌린 자료 기억도 지운다(다시 켜면 처음부터다).
        await SecureStore.deleteItemAsync(autoKey(id));
        await SecureStore.deleteItemAsync(skipKey(id));
      }
    } catch {
      // 기기 저장에 실패해도 화면 상태는 유지한다.
    }
    if (value) void fileNow();
  }
  return (
    <View style={styles.toggle}>
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, styles.primary]}>새 자료 자동으로 담기</Text>
        <Text style={[type.caption, styles.muted]}>
          {on
            ? '관련 있어 보이는 새 자료를 바로 담고 알려 드려요. 담은 뒤에 되돌릴 수 있어요.'
            : '켜 두면 관련 있어 보이는 새 자료를 묻지 않고 담아요.'}
        </Text>
      </View>
      <Toggle compact value={on} onValueChange={(value) => void change(value)} label="새 자료 자동으로 담기" />
    </View>
  );
}

/**
 * 에이전트가 알아서 담은 일을 알리는 띠: ‘후쿠오카 여행에 3개를 넣어 두었어요’와 담은 자료 이름.
 * ‘되돌리기’는 그 자료를 묶음에서 빼고 다시 자동으로 담지 않게 기억한다. bundleId를 주면 그 묶음 것만 보인다.
 */
/** 에이전트가 알아서 담은 일(최근 것부터). 기능이 꺼져 있으면 비어 있다. */
export function useFileReports(): FileReport[] {
  const all = useSyncExternalStore(subscribe, () => reports);
  return features.autoFile ? all : [];
}

/** 알림만 닫는다(담은 자료는 그대로다). */
export const closeFileReport = (report: FileReport) => setReports(reports.filter((r) => r.bundleId !== report.bundleId));

/** 담은 자료를 묶음에서 빼고, 다시 자동으로 담지 않게 기억한다. 실패하면 묶음은 그대로다. */
export async function undoFileReport(report: FileReport) {
  try {
    await SecureStore.setItemAsync(
      skipKey(report.bundleId),
      JSON.stringify([...report.ids, ...(await readSkips(report.bundleId))].slice(0, SKIPS)),
    ).catch(() => {});
    await store.removeFromBundle(report.bundleId, report.ids);
    closeFileReport(report);
  } catch {
    Alert.alert('되돌리지 못했어요', '묶음은 그대로예요. 연결을 확인하고 다시 눌러 주세요.');
  }
}

export function AutoFileReport({ bundleId }: { bundleId?: string }) {
  const all = useFileReports();
  const list = bundleId ? all.filter((r) => r.bundleId === bundleId) : all;
  if (!list.length) return null;
  const close = closeFileReport;
  const undo = undoFileReport;
  return (
    <>
      {list.map((report) => (
        <View key={report.bundleId} style={styles.report} accessibilityLiveRegion="polite">
          <View style={styles.head}>
            <AgentMark icon="spark" color={colors.statusInfoText} />
            <Text style={[type.bodyStrong, styles.info, styles.flex]}>
              ‘{report.bundleName}’에 {report.ids.length}개를 넣어 두었어요
            </Text>
          </View>
          <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
            {report.names.join(' · ')}
          </Text>
          <View style={styles.actions}>
            {!bundleId && (
              <Pressable
                onPress={() => {
                  close(report);
                  router.push({ pathname: '/bundle/[id]', params: { id: report.bundleId } });
                }}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={[type.label, styles.info]}>묶음 보기</Text>
              </Pressable>
            )}
            <Pressable onPress={() => void undo(report)} accessibilityRole="button" accessibilityLabel="넣은 자료 되돌리기" hitSlop={8}>
              <Text style={[type.label, styles.info]}>되돌리기</Text>
            </Pressable>
            <Pressable onPress={() => close(report)} accessibilityRole="button" accessibilityLabel="알림 닫기" hitSlop={8}>
              <Text style={[type.label, styles.muted]}>확인</Text>
            </Pressable>
          </View>
        </View>
      ))}
    </>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  info: { color: colors.statusInfoText },
  toggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  report: { backgroundColor: colors.statusInfoBg, borderRadius: radius.card, padding: space.s12, gap: space.s6 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s16, paddingTop: space.s2 },
});
