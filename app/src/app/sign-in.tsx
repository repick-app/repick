import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountDeletedBand, PendingForAccounts, SignedOutShareSheet, takeAccountDeleted, useAccount } from '../account';
import { session } from '../core/expo';
import type { SocialProvider } from '../core/session';
import { continueWith, PROVIDER_NAMES, type ProviderOutcome } from '../core/socialSignIn';
import { obtainGoogleIdToken } from '../googleSignIn';
import { obtainKakaoIdToken } from '../kakaoSignIn';
import { colors } from '../ui';
import { useAuthState } from './_layout';

export default function SignIn() {
  const reauth = useAuthState() === 'reauth_required';
  const account = useAccount();
  // 재인증: 원래 계정으로 돌아오도록 그 계정을 알린다(다른 계정으로 들어가면 그 계정이 된다).
  const original = reauth && account?.accountId ? account.accounts[account.accountId] : undefined;
  const expected = original?.label ?? undefined;
  // 재인증: 원래 로그인 수단만 보인다. 모르는 수단(기기에 남은 없앤 이메일 로그인 등)이면 모두.
  const offers = (provider: SocialProvider) =>
    !original || !(original.provider in PROVIDER_NAMES) || original.provider === provider;
  const returning = account ? Object.keys(account.accounts).length > 0 : false;
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 이 기기에서 계정을 삭제하고 막 돌아왔다(A10).
  const [deleted] = useState(takeAccountDeleted);

  // 취소·실패면 이 화면에 남아 이유를 보인다.
  async function continueWithProvider(provider: SocialProvider, obtain: (nonce: string) => Promise<ProviderOutcome>) {
    setBusy(true);
    setMessage(null);
    const outcome = await continueWith(provider, obtain, session);
    setBusy(false);
    if (!outcome.ok) setMessage(outcome.message);
  }

  return (
    <SafeAreaView style={styles.screen}>
      <View style={styles.body}>
        {reauth && (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>뒤로</Text>
          </Pressable>
        )}
        <ScrollView contentContainerStyle={styles.intro}>
          <Text style={styles.logo}>repick</Text>
          {deleted ? (
            <AccountDeletedBand />
          ) : (
            <Text style={styles.title}>
              {reauth || returning ? '다시 로그인해 주세요' : `저장한 관심 정보를\n필요할 때 다시 찾아요`}
            </Text>
          )}
          <Text style={styles.subtitle}>
            {deleted
              ? '다시 쓰려면 새로 로그인하세요. 삭제한 자료는 돌아오지 않아요.'
              : reauth
                ? `${expected ?? '원래'} 계정으로 다시 로그인하면 숨겨 둔 자료가 다시 보이고 저장한 자료를 이어서 보내요.`
                : returning
                  ? '로그인한 뒤에 새 자료를 저장할 수 있어요.'
                  : '보관함을 계정에 연결해 두면 휴대폰을 바꿔도 그대로 이어서 쓸 수 있어요.'}
          </Text>
          {/* 로그아웃한 계정의 보내지 못한 자료. 재인증 중인 현재 계정 것은 홈에서 보인다. */}
          {account && <PendingForAccounts view={account} except={reauth ? account.accountId : null} />}
        </ScrollView>

        <View style={styles.form}>
          {offers('google') && (
            <Pressable
              style={[styles.secondary, busy && styles.disabled]}
              disabled={busy}
              onPress={() => continueWithProvider('google', obtainGoogleIdToken)}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>Google로 계속하기</Text>
            </Pressable>
          )}
          {offers('kakao') && (
            <Pressable
              style={[styles.secondary, busy && styles.disabled]}
              disabled={busy}
              onPress={() => continueWithProvider('kakao', obtainKakaoIdToken)}
              accessibilityRole="button"
            >
              <Text style={styles.secondaryText}>카카오로 계속하기</Text>
            </Pressable>
          )}
          {message && (
            <Text style={styles.message} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
        </View>
      </View>
      {!reauth && <SignedOutShareSheet />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  body: { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
  intro: { flexGrow: 1, justifyContent: 'center', gap: 12 },
  logo: { fontSize: 22, fontWeight: '800', color: colors.textPrimary },
  title: { fontSize: 24, fontWeight: '700', color: colors.textPrimary, lineHeight: 34 },
  subtitle: { fontSize: 15, color: colors.textMuted, lineHeight: 22 },
  form: { gap: 10 },
  message: { color: colors.statusDangerText, fontSize: 14 },
  disabled: { opacity: 0.5 },
  // Figma A1 ‘Google로 계속하기’·‘카카오로 계속하기’(Secondary 버튼)
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  link: { color: colors.actionPrimary, fontSize: 15, fontWeight: '500' },
});
