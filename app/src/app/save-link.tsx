import { getStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { SaveError } from '../core/store';
import { DeviceFullSheet, type Failure, RetryBar, failureOf } from '../saving';
import { colors } from '../ui';

export default function SaveLink() {
  const [url, setUrl] = useState('');
  const [memoOpen, setMemoOpen] = useState(false);
  const [memo, setMemo] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [busy, setBusy] = useState(false);
  const cannotSave = busy || !url.trim();

  async function save() {
    setBusy(true);
    setInvalid(false);
    setFailure(null);
    try {
      await store.save({ kind: 'link', url, memo });
      router.back();
    } catch (e) {
      if (e instanceof SaveError && e.reason === 'invalid') setInvalid(true);
      else setFailure(failureOf(e));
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
          <Text style={styles.title}>링크</Text>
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
        <View style={styles.row}>
          <TextInput
            style={[styles.input, styles.grow]}
            value={url}
            onChangeText={setUrl}
            placeholder="https://"
            keyboardType="url"
            autoCapitalize="none"
            autoCorrect={false}
            accessibilityLabel="링크 주소"
          />
          {/* 클립보드는 이 버튼을 누를 때만 읽는다. */}
          <Pressable
            style={styles.paste}
            onPress={async () => setUrl((await getStringAsync()).trim())}
            accessibilityRole="button"
          >
            <Text style={styles.pasteText}>붙여넣기</Text>
          </Pressable>
        </View>
        {invalid && <Text style={styles.error}>웹 주소(https://…)를 확인해 주세요.</Text>}
        <Pressable
          onPress={() => setMemoOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: memoOpen }}
        >
          <Text style={styles.link}>{memoOpen ? '▾' : '▸'} 메모 덧붙이기(선택)</Text>
        </Pressable>
        {memoOpen && (
          <TextInput
            style={[styles.input, styles.memo]}
            value={memo}
            onChangeText={setMemo}
            placeholder="왜 저장했는지 적어 두면 나중에 찾기 쉬워요"
            multiline
            textAlignVertical="top"
            accessibilityLabel="메모"
          />
        )}
        {failure === 'retry' && <RetryBar onRetry={save} onCancel={() => router.back()} />}
      </KeyboardAvoidingView>
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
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
  row: { flexDirection: 'row', gap: 8 },
  grow: { flex: 1 },
  input: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: colors.textPrimary,
  },
  memo: { minHeight: 100 },
  paste: { justifyContent: 'center', paddingHorizontal: 14, borderRadius: 12, backgroundColor: colors.statusInfoBg },
  pasteText: { fontSize: 15, fontWeight: '600', color: colors.actionPrimary },
  error: { color: colors.statusDangerText, fontSize: 14 },
});
