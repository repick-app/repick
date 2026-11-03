import { useState } from 'react';
import { KeyboardAvoidingView, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { session } from '../core/expo';
import type { Result } from '../core/session';
import { colors } from '../ui';
import { useOnSignedIn } from './_layout';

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
  const onSignedIn = useOnSignedIn();
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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

  const verify = () => run(() => session.verifyCode(email, code), onSignedIn);

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.body} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.intro}>
          <Text style={styles.logo}>repick</Text>
          <Text style={styles.title}>저장한 관심 정보를{'\n'}필요할 때 다시 찾아요</Text>
          <Text style={styles.subtitle}>
            {step === 'email' ? '이메일로 받은 인증 코드로 시작해요.' : `${email.trim()}로 보낸 6자리 코드를 입력해 주세요.`}
          </Text>
        </View>

        <View style={styles.form}>
          {step === 'email' ? (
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
          <Pressable
            style={[styles.primary, busy && styles.disabled]}
            disabled={busy}
            onPress={step === 'email' ? sendCode : verify}
            accessibilityRole="button"
          >
            <Text style={styles.primaryText}>{step === 'email' ? '인증 코드 받기' : '확인'}</Text>
          </Pressable>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  body: { flex: 1, paddingHorizontal: 16, justifyContent: 'space-between', paddingBottom: 16 },
  intro: { marginTop: 160, gap: 12 },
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
  row: { flexDirection: 'row', justifyContent: 'space-between', paddingVertical: 6 },
  link: { color: colors.primary, fontSize: 15, fontWeight: '500' },
});
