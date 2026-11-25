import { word } from '../words';
import { getStringAsync } from 'expo-clipboard';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { store } from '../core/expo';
import { SaveError } from '../core/store';
import { Band, Button } from '../design';
import { useFixture } from '../fixture';
import { Icon } from '../icons';
import { DeviceFullSheet, type Failure, FailureBand, SaveButtons, SaveScreen, failureOf } from '../saving';
import { colors, radius, size, space, type } from '../ui';

export default function SaveLink() {
  const fixture = useFixture()?.saveInput;
  const [url, setUrl] = useState(fixture?.url ?? '');
  const [memoOpen, setMemoOpen] = useState(false);
  const [memo, setMemo] = useState('');
  const [invalid, setInvalid] = useState(false);
  const [failure, setFailure] = useState<Failure>(fixture?.failure ?? null);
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
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <SaveScreen
        title="링크 붙여넣기"
        footer={<SaveButtons label={failure === 'retry' ? word('다시 맡기기', '다시 저장') : word('맡기기', '저장')} onSave={save} disabled={cannotSave} />}
      >
        <View style={styles.box}>
          <Text style={[type.caption, styles.muted]}>링크</Text>
          <View style={styles.row}>
            <TextInput
              style={[type.body, styles.input]}
              value={url}
              onChangeText={setUrl}
              placeholder="링크를 붙여넣어 주세요"
              placeholderTextColor={colors.textMuted}
              keyboardType="url"
              autoCapitalize="none"
              autoCorrect={false}
              accessibilityLabel="링크 주소"
            />
            {/* 클립보드는 이 버튼을 누를 때만 읽는다. */}
            <Button kind="secondary" label="붙여넣기" onPress={async () => setUrl((await getStringAsync()).trim())} />
          </View>
        </View>
        {invalid && <Text style={[type.caption, styles.error]}>웹 주소(https://…)를 확인해 주세요.</Text>}
        <Text style={[type.caption, styles.muted]}>
          복사해 둔 링크는 ‘붙여넣기’를 눌렀을 때만 가져와요. 앱이 클립보드를 먼저 읽지 않아요.
        </Text>
        <Pressable
          style={[styles.box, styles.memoRow]}
          onPress={() => setMemoOpen((open) => !open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: memoOpen }}
        >
          <Icon name="plus" color={colors.textSecondary} size={size.icon18} />
          <Text style={[type.body, styles.memoLabel]}>메모 덧붙이기 (선택)</Text>
        </Pressable>
        {memoOpen && (
          <TextInput
            style={[type.body, styles.box, styles.memo]}
            value={memo}
            onChangeText={setMemo}
            placeholder="왜 저장했는지 적어 두면 나중에 찾기 쉬워요"
            placeholderTextColor={colors.textMuted}
            multiline
            textAlignVertical="top"
            accessibilityLabel="메모"
          />
        )}
        {failure === 'retry' ? (
          <FailureBand body="보관함에는 아직 추가되지 않았어요. 입력한 링크는 그대로 남아 있으니 다시 저장할 수 있어요." />
        ) : (
          <Band
            row
            tone="info"
            icon="spark"
            title={word('맡기면 바로 보관함에 둘게요', '저장하면 바로 보관함에 남아요')}
            body={word('페이지 내용은 맡은 뒤에 가져올게요. 가져오지 못해도 링크는 그대로 둘게요.', '페이지 내용은 저장한 뒤 가져와요. 가져오지 못해도 링크는 그대로 남아요.')}
          />
        )}
      </SaveScreen>
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  box: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s8,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  input: { flex: 1, padding: 0, color: colors.textPrimary },
  muted: { color: colors.textMuted },
  error: { color: colors.statusDangerText },
  memoRow: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.s12 },
  memoLabel: { flex: 1, color: colors.textSecondary },
  memo: { minHeight: 100, color: colors.textPrimary },
});
