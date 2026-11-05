import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NameForm } from '../../bundles';
import { store } from '../../core/expo';
import type { BundleDetail } from '../../core/store';
import { MaterialCard, serverCard } from '../../materials';
import { colors } from '../../ui';

/** 상단 실패 안내(Figma M4). 다시 시도하면 같은 일을 한 번 더 한다. */
type Failure = { title: string; retry: () => void };

/**
 * 묶음 상세(Figma M2): 담긴 자료와 ‘•••’ 관리 메뉴(M3: 이름 바꾸기·자료 고르기·빼기·삭제).
 * 빼거나 지워도 자료는 보관함에 남고 다른 묶음·대상 연결은 그대로다.
 */
export default function Bundle() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const [bundle, setBundle] = useState<BundleDetail | 'unavailable' | null>(null);
  const [menu, setMenu] = useState<'menu' | 'delete' | null>(null);
  const [renaming, setRenaming] = useState(false);
  // null = 고르기 모드가 아님
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => void store.bundleOpened(id), [id]);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const load = () => void store.bundle(id).then((b) => current && setBundle(b));
      load();
      const unsubscribe = store.subscribe(load);
      return () => {
        current = false;
        unsubscribe();
      };
    }, [id]),
  );

  async function run(title: string, work: () => Promise<void>) {
    setBusy(true);
    setFailure(null);
    try {
      await work();
    } catch {
      setFailure({ title, retry: () => void run(title, work) });
    } finally {
      setBusy(false);
    }
  }

  const remove = (ids: string[]) =>
    run('묶음에서 빼지 못했어요', async () => {
      await store.removeFromBundle(id, ids);
      setPicked(null);
    });
  const destroy = () =>
    run('묶음을 삭제하지 못했어요', async () => {
      await store.deleteBundle(id);
      router.back();
    });

  if (bundle === null) return <SafeAreaView style={styles.screen} />;
  if (bundle === 'unavailable') {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.content}>
          <Back />
          <Text style={styles.empty}>묶음을 불러오지 못했어요. 연결되면 다시 볼 수 있어요.</Text>
        </View>
      </SafeAreaView>
    );
  }

  const count = bundle.materials.length;
  const chosen = picked ? bundle.materials.filter((m) => picked.has(m.id)).map((m) => m.id) : [];
  const toggle = (mid: string) =>
    setPicked((s) => {
      const next = new Set(s);
      if (!next.delete(mid)) next.add(mid);
      return next;
    });

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <View style={styles.header}>
          <Back />
          <Text style={styles.title} numberOfLines={1}>
            {picked ? `${chosen.length}개 선택` : bundle.name}
          </Text>
          {picked ? (
            <Pressable onPress={() => setPicked(null)} accessibilityRole="button" hitSlop={8}>
              <Text style={styles.action}>취소</Text>
            </Pressable>
          ) : (
            <Pressable onPress={() => setMenu('menu')} accessibilityRole="button" accessibilityLabel="묶음 관리" hitSlop={8}>
              <Text style={styles.more}>•••</Text>
            </Pressable>
          )}
        </View>
        {failure && (
          <View style={styles.failure} accessibilityLiveRegion="assertive">
            <View style={styles.failureHead}>
              <Text style={styles.failureTitle}>{failure.title}</Text>
              <Pressable onPress={failure.retry} disabled={busy} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.action}>다시 시도</Text>
              </Pressable>
            </View>
            <Text style={styles.failureBody}>묶음과 자료는 그대로예요. 연결이 돌아오면 다시 시도해 주세요.</Text>
          </View>
        )}
        {renaming && (
          <NameForm
            label="이름 바꾸기"
            initial={bundle.name}
            submit="저장"
            failedText="이름을 저장하지 못했어요. 입력한 이름은 그대로 두었어요."
            onSubmit={async (name) => {
              await store.renameBundle(id, name);
              setRenaming(false);
              setFailure(null);
            }}
            onCancel={() => setRenaming(false)}
          />
        )}
        {!picked && (
          <View style={styles.info}>
            <Text style={styles.meta}>
              자료 {count} · {bundle.origin === 'manual' ? '내가 만든 묶음' : '제안으로 만든 묶음'}
            </Text>
            <Pressable
              onPress={() => router.navigate({ pathname: '/library', params: { pick: id } })}
              accessibilityRole="button"
              hitSlop={8}
            >
              <Text style={styles.action}>＋ 자료 추가</Text>
            </Pressable>
          </View>
        )}
        {count === 0 ? (
          <Text style={styles.empty}>{'아직 담긴 자료가 없어요.\n‘＋ 자료 추가’로 보관함에서 골라 담아 보세요.'}</Text>
        ) : (
          bundle.materials.map((m) =>
            picked ? (
              <MaterialCard key={m.id} card={serverCard(m)} selected={picked.has(m.id)} onPress={() => toggle(m.id)} />
            ) : (
              <MaterialCard key={m.id} card={serverCard(m)} />
            ),
          )
        )}
        {count > 0 && !picked && (
          <Text style={styles.hint}>‘•••’ → ‘자료 고르기 · 빼기’로 이 묶음에서만 뺍니다. 원본 자료는 보관함에 남아요.</Text>
        )}
      </ScrollView>
      {picked && (
        <View style={styles.bar}>
          <Pressable
            style={[styles.primary, (!chosen.length || busy) && styles.disabled]}
            disabled={!chosen.length || busy}
            onPress={() => void remove(chosen)}
            accessibilityRole="button"
            accessibilityState={{ disabled: !chosen.length || busy, busy }}
          >
            <Text style={styles.primaryText}>묶음에서 빼기 · {chosen.length}개</Text>
          </Pressable>
        </View>
      )}
      <Modal visible={menu !== null} transparent animationType="slide" onRequestClose={() => setMenu(null)}>
        <Pressable style={styles.backdrop} onPress={() => setMenu(null)} accessibilityLabel="닫기">
          <Pressable style={styles.sheet}>
            <View style={styles.handle} />
            <MenuItem
              label="이름 바꾸기"
              onPress={() => {
                setMenu(null);
                setRenaming(true);
              }}
            />
            <MenuItem
              label="자료 고르기 · 빼기"
              onPress={() => {
                setMenu(null);
                setPicked(new Set());
              }}
            />
            <MenuItem label="묶음 삭제" danger onPress={() => setMenu('delete')} />
            {menu === 'delete' && (
              <>
                <View style={styles.deleteNote}>
                  <Text style={styles.deleteNoteText}>
                    묶음을 삭제해도 자료 {count}개는 보관함에 그대로 남아요. 다른 묶음과 대상 연결도 바뀌지 않아요.
                  </Text>
                </View>
                <Pressable
                  style={styles.danger}
                  onPress={() => {
                    setMenu(null);
                    void destroy();
                  }}
                  accessibilityRole="button"
                >
                  <Text style={styles.primaryText}>묶음 삭제</Text>
                </Pressable>
              </>
            )}
            <Pressable style={styles.cancel} onPress={() => setMenu(null)} accessibilityRole="button">
              <Text style={styles.action}>취소</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

function Back() {
  return (
    <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8}>
      <Ionicons name="arrow-back" size={22} color={colors.text} />
    </Pressable>
  );
}

function MenuItem({ label, danger, onPress }: { label: string; danger?: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.menuItem} onPress={onPress} accessibilityRole="button">
      <Text style={[styles.menuText, danger && styles.dangerText]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 120, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 16 },
  title: { flex: 1, fontSize: 17, fontWeight: '700', color: colors.text },
  more: { fontSize: 17, fontWeight: '700', color: colors.textSecondary },
  action: { fontSize: 13, fontWeight: '500', color: colors.primary },
  info: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  meta: { fontSize: 12, color: colors.muted },
  hint: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22, marginTop: 80 },
  failure: { backgroundColor: colors.dangerSoft, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, gap: 6 },
  failureHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  failureTitle: { flex: 1, fontSize: 13, fontWeight: '500', color: colors.danger },
  failureBody: { fontSize: 12, color: colors.textSecondary },
  bar: { position: 'absolute', left: 16, right: 16, bottom: 12 },
  primary: { backgroundColor: colors.primary, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '500' },
  disabled: { opacity: 0.4 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(31,31,36,0.32)' },
  sheet: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 32,
    gap: 4,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border, marginBottom: 8 },
  menuItem: { paddingVertical: 14 },
  menuText: { fontSize: 15, fontWeight: '500', color: colors.text },
  dangerText: { color: colors.danger },
  deleteNote: { backgroundColor: colors.neutral, borderRadius: 14, paddingHorizontal: 14, paddingVertical: 12, marginVertical: 8 },
  deleteNoteText: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  danger: { backgroundColor: colors.danger, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  cancel: { height: 48, alignItems: 'center', justifyContent: 'center' },
});
