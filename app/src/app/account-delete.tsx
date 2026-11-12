import Ionicons from '@expo/vector-icons/Ionicons';
import { getNetworkStateAsync } from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { markAccountDeleted, useAccount } from '../account';
import { isOnline, session, store } from '../core/expo';
import { cardTitle } from '../materials';
import type { LocalMaterial } from '../core/store';
import { colors } from '../ui';

type Sheet = 'confirm' | 'offline' | null;

/** A8 계정 삭제 안내 → A9 최종 확인 시트(오프라인이면 A11). 최종 확인 전에는 아무것도 지우지 않는다. */
export default function AccountDelete() {
  const account = useAccount();
  const pending = account?.accountId ? (account.pending[account.accountId] ?? 0) : 0;
  const [unsent, setUnsent] = useState<LocalMaterial[]>([]);
  const [sheet, setSheet] = useState<Sheet>(null);

  useFocusEffect(
    useCallback(() => {
      const load = () => void store.pending().then(setUnsent);
      load();
      return store.subscribe(load);
    }, []),
  );

  async function next() {
    setSheet(isOnline(await getNetworkStateAsync()) ? 'confirm' : 'offline');
  }

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable style={styles.header} onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          <Text style={styles.heading}>계정 삭제</Text>
        </Pressable>

        <Text style={styles.heading}>삭제하면 지워지는 것</Text>
        <View style={styles.card}>
          <Text style={styles.body}>· 보관함의 자료·정리 내용·묶음</Text>
          <Text style={styles.body}>· 서버에 보관한 원본 사진</Text>
          <Text style={styles.body}>· 공유 중인 링크 · 바로 닫혀요</Text>
          {pending > 0 && <Text style={styles.body}>· 이 기기의 보내지 못한 자료 {pending}개</Text>}
        </View>

        <Text style={styles.heading}>그대로 남는 것</Text>
        <View style={styles.card}>
          <Text style={styles.body}>· 휴대폰 사진첩에 따로 저장한 사진</Text>
          <Text style={styles.body}>· 이 기기에 있는 다른 계정의 자료</Text>
        </View>

        {pending > 0 && (
          <>
            <View style={styles.warn}>
              <Text style={styles.warnTitle}>보내지 못한 자료 {pending}개는 서버에 없어요</Text>
              <Text style={styles.caption}>
                삭제하면 되찾을 수 없어요. 필요하면 먼저 자료 상세의 ‘사진첩에 저장’으로 남겨 두세요.
              </Text>
            </View>
            <View style={styles.card}>
              {unsent.map((item) => (
                <Text key={item.id} style={styles.body} numberOfLines={1}>
                  · {cardTitle(item.preview, item.kind)}
                </Text>
              ))}
            </View>
            <Pressable style={styles.textButton} onPress={() => router.push('/pending')} accessibilityRole="button">
              <Text style={styles.textButtonText}>보내지 못한 자료 보기</Text>
            </Pressable>
          </>
        )}
      </ScrollView>

      <View style={styles.bottom}>
        <Pressable style={[styles.secondary, styles.flex]} onPress={() => router.back()} accessibilityRole="button">
          <Text style={styles.secondaryText}>취소</Text>
        </Pressable>
        <Pressable style={[styles.danger, styles.flex]} onPress={() => void next()} accessibilityRole="button">
          <Text style={styles.dangerText}>계속</Text>
        </Pressable>
      </View>

      <ConfirmSheet visible={sheet === 'confirm'} pending={pending} onClose={() => setSheet(null)} />
      <OfflineSheet visible={sheet === 'offline'} onClose={() => setSheet(null)} />
    </SafeAreaView>
  );
}

/** A9 최종 확인. 보내지 못한 자료가 있으면 함께 지워진다는 확인을 체크해야 삭제할 수 있다. */
function ConfirmSheet({ visible, pending, onClose }: { visible: boolean; pending: number; onClose: () => void }) {
  const [checked, setChecked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = (pending === 0 || checked) && !busy;

  const close = () => {
    setChecked(false);
    setFailed(null);
    onClose();
  };

  async function remove() {
    setBusy(true);
    setFailed(null);
    // 성공하면 세션 코어가 이 계정의 기기 자료를 지우고 로그아웃 상태로 바꿔 첫 화면(로그인)이 열린다.
    // 그 화면이 완료 띠를 보이도록 먼저 표시해 두고, 실패하면 거둔다.
    markAccountDeleted(true);
    const result = await session.deleteAccount();
    if (result === 'deleted') return;
    markAccountDeleted(false);
    setBusy(false);
    // 요청이 서버에 닿았는지 모른다. 다시 보내면 이미 삭제된 경우에도 삭제 완료로 끝난다.
    setFailed(
      result === 'offline'
        ? '연결이 끊겨 삭제됐는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
        : '삭제하지 못했어요. 아무것도 지우지 않았어요. 잠시 후 다시 시도해 주세요.',
    );
  }

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={busy ? undefined : close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.heading}>계정을 삭제할까요?</Text>
          <Text style={styles.muted}>되돌릴 수 없어요. 로그인과 공유 링크를 바로 닫고, 끝나면 첫 화면으로 돌아가요.</Text>
          {pending > 0 && (
            <Pressable
              style={styles.check}
              onPress={() => setChecked((v) => !v)}
              disabled={busy}
              accessibilityRole="checkbox"
              accessibilityState={{ checked }}
            >
              <View style={[styles.box, checked && styles.boxOn]}>
                {checked && <Ionicons name="checkmark" size={16} color="#fff" />}
              </View>
              <Text style={[styles.body, styles.flex]}>보내지 못한 자료 {pending}개도 함께 지워지는 것을 확인했어요</Text>
            </Pressable>
          )}
          {failed && (
            <Text style={styles.failed} accessibilityLiveRegion="polite">
              {failed}
            </Text>
          )}
          <Pressable
            style={[styles.danger, !ready && styles.disabled]}
            disabled={!ready}
            onPress={() => void remove()}
            accessibilityRole="button"
            accessibilityState={{ disabled: !ready }}
          >
            <Text style={styles.dangerText}>{busy ? '삭제하는 중…' : '계정 삭제'}</Text>
          </Pressable>
          <Pressable style={styles.secondary} disabled={busy} onPress={close} accessibilityRole="button">
            <Text style={styles.secondaryText}>취소</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

/** A11 인터넷 연결이 없을 때: 시작하지 않는다. */
function OfflineSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.heading}>인터넷에 연결되면 삭제할 수 있어요</Text>
          <Text style={styles.muted}>계정 삭제는 서버에서 처리해야 해요. 지금은 아무것도 지우지 않았어요.</Text>
          <Pressable style={styles.secondary} onPress={onClose} accessibilityRole="button">
            <Text style={styles.secondaryText}>확인</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// Figma A8·A9·A11. 시트·버튼 모양은 account.tsx의 로그아웃 시트와 같다.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20 },
  heading: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: 14, padding: 14, gap: 8 },
  body: { fontSize: 15, color: colors.textPrimary, lineHeight: 22 },
  warn: { backgroundColor: colors.statusWarnBg, borderRadius: 14, padding: 14, gap: 4 },
  warnTitle: { fontSize: 15, fontWeight: '500', color: colors.statusWarnText },
  caption: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  muted: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  textButton: { height: 48, justifyContent: 'center', paddingHorizontal: 18, alignSelf: 'flex-start' },
  textButtonText: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
  bottom: { flexDirection: 'row', gap: 10, paddingHorizontal: 16, paddingBottom: 16 },
  flex: { flex: 1 },
  danger: { backgroundColor: colors.statusDangerText, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  dangerText: { color: colors.textOnAction, fontSize: 15, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.bgPage,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 10,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 6 },
  box: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: colors.actionPrimary, borderColor: colors.actionPrimary },
  failed: { color: colors.statusDangerText, fontSize: 14 },
});
