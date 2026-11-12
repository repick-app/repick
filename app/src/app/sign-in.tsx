import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AccountDeletedBand, PendingForAccounts, SignedOutShareSheet, takeAccountDeleted, useAccount } from '../account';
import { session } from '../core/expo';
import type { SocialProvider } from '../core/session';
import { continueWith, PROVIDER_NAMES, type ProviderOutcome } from '../core/socialSignIn';
import { obtainGoogleIdToken } from '../googleSignIn';
import { obtainKakaoIdToken } from '../kakaoSignIn';
import { Button, Logo } from '../design';
import { useFixture } from '../fixture';
import { colors, screenTop, size, space, type } from '../ui';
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
  const fixture = useFixture();
  const [deleted] = useState(() => fixture?.accountDeleted ?? takeAccountDeleted());
  const insets = useSafeAreaInsets();

  // 취소·실패면 이 화면에 남아 이유를 보인다.
  async function continueWithProvider(provider: SocialProvider, obtain: (nonce: string) => Promise<ProviderOutcome>) {
    setBusy(true);
    setMessage(null);
    const outcome = await continueWith(provider, obtain, session);
    setBusy(false);
    if (!outcome.ok) setMessage(outcome.message);
  }

  // 시안의 위 여백: 첫 실행(A1) 150, 로그아웃·삭제 뒤(A4·A10) 90. 첫 실행에만 동의 안내가 붙는다.
  const firstRun = !reauth && !returning && !deleted;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.intro, { paddingTop: screenTop(insets.top) }]}>
        {reauth && (
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.bodyStrong, styles.link]}>뒤로</Text>
          </Pressable>
        )}
        <View style={{ height: firstRun ? size.firstRunTop : size.signedOutTop }} />
        <Logo />
        {deleted ? (
          <AccountDeletedBand />
        ) : (
          <Text style={[type.title, styles.title]}>
            {reauth || returning ? '다시 로그인해 주세요' : `저장한 관심 정보를\n필요할 때 다시 찾아요`}
          </Text>
        )}
        <Text style={[type.body, styles.subtitle]}>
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

      <View style={[styles.form, { paddingBottom: insets.bottom }]}>
        {offers('google') && (
          <Button
            kind="secondary"
            label="Google로 계속하기"
            disabled={busy}
            onPress={() => continueWithProvider('google', obtainGoogleIdToken)}
          />
        )}
        {offers('kakao') && (
          <Button
            kind="secondary"
            label="카카오로 계속하기"
            disabled={busy}
            onPress={() => continueWithProvider('kakao', obtainKakaoIdToken)}
          />
        )}
        {message && (
          <Text style={[type.caption, styles.message]} accessibilityLiveRegion="polite">
            {message}
          </Text>
        )}
        {firstRun && <Text style={[type.caption, styles.muted]}>계속하면 이용약관과 개인정보 처리방침에 동의하게 돼요.</Text>}
      </View>
      {!reauth && <SignedOutShareSheet />}
    </View>
  );
}

// Figma A1 115:957, A4 115:1114, A10 116:1138. 버튼 묶음은 아래 안전 영역 바로 위에 붙는다.
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  intro: { paddingHorizontal: space.s16, gap: space.s14 },
  title: { color: colors.textPrimary },
  subtitle: { color: colors.textSecondary },
  form: { paddingHorizontal: space.s16, gap: space.s10 },
  message: { color: colors.statusDangerText },
  muted: { color: colors.textMuted },
  link: { color: colors.actionPrimary },
});
