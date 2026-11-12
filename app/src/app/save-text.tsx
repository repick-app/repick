import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { colors } from '../ui';

export default function SaveText() {
  const [text, setText] = useState('');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);
  const cannotSave = busy || !text.trim();

  async function save() {
    setBusy(true);
    setError(false);
    try {
      await store.save({ kind: 'text', text });
      router.back();
    } catch {
      // 원본 저장 실패는 배지가 아니라 저장 화면에서 알린다.
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <SafeAreaView style={styles.screen}>
      <KeyboardAvoidingView style={styles.body} behavior="padding">
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>취소</Text>
          </Pressable>
          <Text style={styles.title}>텍스트 메모</Text>
          <Pressable
            onPress={save}
            disabled={cannotSave}
            accessibilityRole="button"
            accessibilityState={{ disabled: cannotSave }}
            hitSlop={8}
          >
            <Text style={[styles.link, cannotSave && styles.disabled]}>저장</Text>
          </Pressable>
        </View>
        <TextInput
          style={styles.input}
          value={text}
          onChangeText={setText}
          placeholder="기억해 둘 내용을 적어 주세요"
          multiline
          autoFocus
          textAlignVertical="top"
          accessibilityLabel="메모 내용"
        />
        {error && (
          <Text style={styles.error} accessibilityLiveRegion="polite">
            기기에 저장하지 못했어요. 다시 시도해 주세요.
          </Text>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  body: { flex: 1, padding: 16, gap: 12 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  link: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary },
  disabled: { opacity: 0.4 },
  input: {
    flex: 1,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
    fontSize: 16,
    lineHeight: 24,
    color: colors.textPrimary,
  },
  error: { color: colors.statusDangerText, fontSize: 14 },
});
