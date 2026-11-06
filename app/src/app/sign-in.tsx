import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AccountDeletedBand, PendingForAccounts, SignedOutShareSheet, takeAccountDeleted, useAccount } from '../account';
import { session } from '../core/expo';
import type { Provider, Result, SocialProvider } from '../core/session';
import { continueWith, type ProviderOutcome } from '../core/socialSignIn';
import { obtainGoogleIdToken } from '../googleSignIn';
import { obtainKakaoIdToken } from '../kakaoSignIn';
import { colors } from '../ui';
import { useAuthState } from './_layout';

// 임시 로그인 경로: Google·카카오 로그인 도입 시 없앤다(#71).
function reason(result: Result) {
  if (result.ok) return null;
  switch (result.error) {
    case 'email_invalid':
      return '이메일 주소를 확인해 주세요.';
    case 'resend_too_soon':
      return `${result.retryAfterSeconds ?? 60}초 뒤에 다시 받을 수 있어요.`;
    case 'code_invalid':
      return '코드가 맞지 않아요. 메일의 코드를 다시 확인해 주세요.';
    case 'code_expired':
      return '코드 유효 시간이 지났어요. 코드를 다시 받아 주세요.';
    case 'code_attempts_exceeded':
      return '입력 횟수를 넘었어요. 코드를 다시 받아 주세요.';
    case 'code_used':
      return '이미 사용한 코드예요. 코드를 다시 받아 주세요.';
    default:
      return '잠시 후 다시 시도해 주세요.';
  }
}

export default function SignIn() {
  const reauth = useAuthState() === 'reauth_required';
  const account = useAccount();
  // 재인증: 원래 계정으로 돌아오도록 그 계정을 먼저 채운다(다른 계정으로 들어가면 그 계정이 된다).
  const original = reauth && account?.accountId ? account.accounts[account.accountId] : undefined;
  const expected = original?.label ?? undefined;
  // 재인증: 원래 로그인 수단만 보인다(모르면 모두).
  const offers = (provider: Provider) => !original || original.provider === provider;
  const returning = account ? Object.keys(account.accounts).length > 0 : false;
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // 이 기기에서 계정을 삭제하고 막 돌아왔다(A10).
  const [deleted] = useState(takeAccountDeleted);

  useEffect(() => {
    if (expected) setEmail((current) => current || expected);
  }, [expected]);

  async function run(action: () => Promise<Result>, onOk: () => void) {
    setBusy(true);
    setMessage(null);
    try {
      const result = await action();
      if (result.ok) onOk();
      else setMessage(reason(result));
    } catch {
      setMessage('연결할 수 없어요. 잠시 후 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  const sendCode = () =>
    run(
      () => session.requestCode(email),
      () => {
        setCode('');
        setStep('code');
        setMessage(step === 'code' ? '새 코드를 보냈어요.' : null);
      },
    );

  // 로그인되면 세션 코어가 알리고 화면이 바뀐다.
  const verify = () => run(() => session.verifyCode(email, code), () => {});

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
      <KeyboardAvoidingView style={styles.body} behavior="padding">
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
            {step === 'code'
              ? `${email.trim()}로 보낸 6자리 코드를 입력해 주세요.`
              : deleted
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
          {step === 'email' && (
            <>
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
              {!original && <Text style={styles.caption}>또는 이메일 인증 코드로 시작해요.</Text>}
            </>
          )}
          {!offers('email') ? null : step === 'email' ? (
            <TextInput
              style={styles.input}
              value={email}
              onChangeText={setEmail}
              placeholder="이메일"
              keyboardType="email-address"
              autoCapitalize="none"
              autoComplete="email"
              accessibilityLabel="이메일"
            />
          ) : (
            <TextInput
              style={styles.input}
              value={code}
              onChangeText={setCode}
              placeholder="인증 코드 6자리"
              keyboardType="number-pad"
              maxLength={6}
              autoComplete="one-time-code"
              accessibilityLabel="인증 코드"
            />
          )}
          {message && (
            <Text style={styles.message} accessibilityLiveRegion="polite">
              {message}
            </Text>
          )}
          {offers('email') && (
            <Pressable
              style={[styles.primary, busy && styles.disabled]}
              disabled={busy}
              onPress={step === 'email' ? sendCode : verify}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{step === 'email' ? '인증 코드 받기' : '확인'}</Text>
            </Pressable>
          )}
          {step === 'code' && (
            <View style={styles.row}>
              <Pressable onPress={sendCode} disabled={busy} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.link}>코드 다시 받기</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  setStep('email');
                  setMessage(null);
                }}
                accessibilityRole="button"
                hitSlop={8}
              >
                <Text style={styles.link}>이메일 바꾸기</Text>
              </Pressable>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
      {!reauth && <SignedOutShareSheet />}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: 16, paddingBottom: 16 },
  intro: { flexGrow: 1, justifyContent: 'center', gap: 12 },
  logo: { fontSize: 22, fontWeight: '800', color: colors.text },
  title: { fontSize: 24, fontWeight: '700', color: colors.text, lineHeight: 34 },
  subtitle: { fontSize: 15, color: colors.muted, lineHeight: 22 },
  form: { gap: 10 },
  input: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 16,
    paddingVertical: 14,
    fontSize: 16,
    color: colors.text,
  },
  message: { color: colors.danger, fontSize: 14 },
  primary: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  disabled: { opacity: 0.5 },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  // Figma A1 ‘Google로 계속하기’·‘카카오로 계속하기’(Secondary 버튼)
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    paddingHorizontal: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.text, fontSize: 15, fontWeight: '500' },
  caption: { color: colors.muted, fontSize: 12, lineHeight: 17, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  link: { color: colors.primary, fontSize: 15, fontWeight: '500' },
});
