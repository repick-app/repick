import { router, useFocusEffect } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useCallback, useMemo, useState } from 'react';
import { BackHandler, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { session, store } from './core/expo';
import type { AccountInfo, Provider } from './core/session';
import { planShare } from './core/share';
import { colors } from './ui';

/**
 * 로그인 수단 표시 이름. 서버 `Me.provider`에 공급자가 늘면 타입 검사가 여기 이름을 요구하고, 화면은 바꾸지 않는다
 * (기기에 남은 모르는 값은 그대로 보인다).
 */
const PROVIDER_NAMES: Record<Provider, string> = { email: '이메일', google: 'Google', kakao: '카카오' };
export const providerLabel = (provider: Provider) => PROVIDER_NAMES[provider] ?? provider;

export type AccountView = {
  /** 새 저장이 귀속되는 계정(로그인·재인증 필요). 로그아웃이면 null */
  accountId: string | null;
  /** 이 기기에서 로그인했던 계정의 표시 정보 */
  accounts: Record<string, AccountInfo>;
  /** 계정별 보내지 못한 자료 수 */
  pending: Record<string, number>;
};

/** 계정 표시 정보와 계정별 대기 수. 화면에 올 때와 자료·인증 상태가 바뀔 때 다시 읽는다. */
export function useAccount(): AccountView | null {
  const [view, setView] = useState<AccountView | null>(null);
  useFocusEffect(
    useCallback(() => {
      let current = true;
      const load = () =>
        void Promise.all([session.owner(), session.accounts(), store.pendingCounts()]).then(
          ([accountId, accounts, pending]) => current && setView({ accountId, accounts, pending }),
        );
      load();
      const offStore = store.subscribe(load);
      const offSession = session.subscribe(load);
      return () => {
        current = false;
        offStore();
        offSession();
      };
    }, []),
  );
  return view;
}

// 이 기기에서 방금 계정을 삭제했다. 삭제가 끝나면 로그인 화면이 한 번 완료 띠(A10)를 보인다.
let deletedHere = false;
export const markAccountDeleted = (value: boolean) => void (deletedHere = value);
/** 완료 띠를 보일지 한 번만 알려 준다. */
export function takeAccountDeleted() {
  const value = deletedHere;
  deletedHere = false;
  return value;
}

/** A10 계정 삭제 완료 띠 */
export function AccountDeletedBand() {
  return (
    <View style={styles.info} accessibilityLiveRegion="polite">
      <Text style={styles.infoTitle}>계정을 삭제했어요</Text>
      <Text style={styles.warnBody}>
        보관함과 공유 링크를 닫았어요. 서버에 남은 원본과 기록은 차례로 지워져요. 휴대폰 사진첩의 사진은 그대로예요.
      </Text>
    </View>
  );
}

/** 다른 계정의 보내지 못한 자료 수(내용은 보이지 않는다) */
export const otherPending = (view: AccountView) =>
  Object.entries(view.pending).reduce((sum, [id, n]) => (id === view.accountId ? sum : sum + n), 0);

/** A6 재로그인 필요: 홈 상단 주의 띠, 원래 로그인 수단으로 ‘다시 로그인’, 최근 본 자료 자리 */
export function ReauthNotice() {
  const view = useAccount();
  const info = view?.accountId ? view.accounts[view.accountId] : undefined;
  return (
    <>
      <View style={styles.warn} accessibilityLiveRegion="polite">
        <Text style={styles.warnTitle}>다시 로그인이 필요해요</Text>
        <Text style={styles.warnBody}>
          로그인 정보를 다시 확인해야 해요. 그동안 최근 본 자료는 숨겨 두고, 이 기기에 저장한 자료는 그대로 있어요.
        </Text>
      </View>
      <Pressable style={styles.primary} onPress={() => router.push('/sign-in')} accessibilityRole="button">
        <Text style={styles.primaryText}>
          {info ? `${providerLabel(info.provider)}로 다시 로그인` : '다시 로그인'}
        </Text>
      </Pressable>
      <Text style={styles.section}>최근 본 자료</Text>
      <View style={styles.card}>
        <Text style={styles.muted}>로그인하면 다시 보여요</Text>
      </View>
    </>
  );
}

/** A7 다른 계정으로 로그인: 이전 계정의 보내지 못한 자료는 개수만 중립 띠로 */
export function OtherAccountBand({ count }: { count: number }) {
  if (!count) return null;
  return (
    <View style={styles.neutral}>
      <Text style={styles.neutralTitle}>이 기기에 다른 계정의 보내지 못한 자료 {count}개가 있어요</Text>
      <Text style={styles.warnBody}>
        그 계정으로 로그인하면 이어서 보내요. 내용은 이 계정에서 보이지 않고, 이 계정으로 보내지 않아요.
      </Text>
    </View>
  );
}

/** A4 로그인 화면: 로그아웃한 계정마다 보내지 못한 자료 수 */
export function PendingForAccounts({ view, except }: { view: AccountView; except?: string | null }) {
  const entries = Object.entries(view.pending).filter(([id, n]) => n > 0 && id !== except);
  return entries.map(([id, n]) => {
    const label = view.accounts[id]?.label;
    return (
      <View key={id} style={styles.warn}>
        <Text style={styles.warnTitle}>이 기기에 보내지 못한 자료 {n}개가 있어요</Text>
        <Text style={styles.warnBody}>
          {label ? `${label} 계정의 자료예요. ` : '이전 계정의 자료예요. '}그 계정으로 로그인하면 이어서 보내요.
        </Text>
      </View>
    );
  });
}

/** A3 로그아웃 확인 시트 */
export function LogoutSheet({ visible, pending, onClose }: { visible: boolean; pending: number; onClose: () => void }) {
  const [busy, setBusy] = useState(false);
  async function logout() {
    setBusy(true);
    try {
      // 서버 폐기는 오프라인이면 다음 연결 때 한다. 로그아웃이 끝나면 로그인 화면으로 바뀐다.
      await session.logout();
    } finally {
      setBusy(false);
      onClose();
    }
  }
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>로그아웃할까요?</Text>
          <Text style={styles.muted12}>이 기기에 남은 최근 본 자료 사본은 지워져요. 서버의 보관함은 그대로예요.</Text>
          {pending > 0 && (
            <View style={styles.warn}>
              <Text style={styles.warnTitle}>보내지 못한 자료 {pending}개는 이 계정에 남아요</Text>
              <Text style={styles.warnBody}>다시 이 계정으로 로그인하면 이어서 보내요. 다른 계정으로는 보내지 않아요.</Text>
            </View>
          )}
          <Pressable
            style={[styles.primary, busy && styles.busy]}
            disabled={busy}
            onPress={() => void logout()}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>로그아웃</Text>
          </Pressable>
          <Pressable style={styles.secondary} disabled={busy} onPress={onClose} accessibilityRole="button">
            <Text style={styles.secondaryText}>취소</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const RECEIVED = { image: '받은 사진은', link: '받은 링크는', text: '받은 글은' };

/**
 * A5 로그아웃 상태에서 다른 앱의 공유를 받았을 때. 받은 것은 저장하지 않는다(이전 계정에 몰래 들어가지 않게).
 * ‘repick 열기’는 로그인 화면에 남고, ‘닫기’는 원래 앱으로 돌아간다(Android).
 */
export function SignedOutShareSheet() {
  const { hasShareIntent, shareIntent, resetShareIntent } = useShareIntentContext();
  const plan = useMemo(() => planShare(shareIntent), [shareIntent]);
  const images = plan.materials.filter((m) => m.kind === 'image').length;
  const kind = plan.materials[0]?.kind;
  const what = images ? `받은 사진 ${images}장은` : kind ? RECEIVED[kind] : '받은 자료는';
  const close = () => {
    resetShareIntent();
    if (Platform.OS === 'android') BackHandler.exitApp();
  };
  return (
    <Modal visible={hasShareIntent} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>repick에 저장하려면 로그인이 필요해요</Text>
          <Text style={styles.muted12}>{what} 저장하지 않았어요. repick을 열어 로그인한 뒤 다시 공유해 주세요.</Text>
          <Pressable style={styles.primary} onPress={() => resetShareIntent()} accessibilityRole="button">
            <Text style={styles.primaryText}>repick 열기</Text>
          </Pressable>
          <Pressable style={styles.secondary} onPress={close} accessibilityRole="button">
            <Text style={styles.secondaryText}>닫기</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

// shortcut: 시트·버튼 스타일이 deletion.tsx·enrich.tsx와 같다. 다른 티켓 화면을 건드리지 않으려고 공용 시트로 빼지 않았다.
const styles = StyleSheet.create({
  warn: { backgroundColor: colors.notice, borderRadius: 14, padding: 14, gap: 4 },
  warnTitle: { fontSize: 15, fontWeight: '500', color: colors.warnText },
  warnBody: { fontSize: 12, color: colors.textSecondary, lineHeight: 17 },
  info: { backgroundColor: colors.primarySoft, borderRadius: 14, padding: 14, gap: 4 },
  infoTitle: { fontSize: 15, fontWeight: '500', color: colors.primary },
  neutral: { backgroundColor: colors.neutral, borderRadius: 14, padding: 14, gap: 4 },
  neutralTitle: { fontSize: 15, fontWeight: '500', color: colors.neutralText },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 6 },
  card: { backgroundColor: colors.surface, borderRadius: 14, padding: 14 },
  muted: { fontSize: 15, color: colors.muted },
  muted12: { fontSize: 12, color: colors.muted, lineHeight: 17 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.surface,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 10,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.border },
  title: { fontSize: 17, fontWeight: '700', color: colors.text },
  busy: { opacity: 0.6 },
  primary: { backgroundColor: colors.primary, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: '#fff', fontSize: 15, fontWeight: '500' },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.text, fontSize: 15, fontWeight: '500' },
});
