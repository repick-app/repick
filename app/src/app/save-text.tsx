import { word } from '../words';
import { router } from 'expo-router';
import { useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, TextInput } from 'react-native';
import { store } from '../core/expo';
import { Band } from '../design';
import { useFixture } from '../fixture';
import { SaveButtons, SaveScreen } from '../saving';
import { colors, radius, size, space, type } from '../ui';

export default function SaveText() {
  const fixture = useFixture()?.saveInput;
  const [text, setText] = useState(fixture?.text ?? '');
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
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <SaveScreen title="텍스트 메모" footer={<SaveButtons label={word('맡기기', '저장')} onSave={save} disabled={cannotSave} />}>
        <TextInput
          style={[type.body, styles.input]}
          value={text}
          onChangeText={setText}
          placeholder="기억해 둘 내용을 적어 주세요"
          placeholderTextColor={colors.textMuted}
          multiline
          autoFocus={!fixture}
          textAlignVertical="top"
          accessibilityLabel="메모 내용"
        />
        {error && (
          <Text style={[type.caption, styles.error]} accessibilityLiveRegion="polite">
            기기에 저장하지 못했어요. 다시 시도해 주세요.
          </Text>
        )}
        <Text style={[type.caption, styles.muted]}>
          글 속 링크도 글의 일부로 남겨 두고, 정리할 때 단서로 써요. 링크 자료로 따로 바꾸지 않아요.
        </Text>
        <Band row tone="info" icon="spark" title="이름·분류는 넣지 않아도 돼요" body={word('맡은 뒤에 설명형 제목과 키워드를 붙여 둘게요.', '저장한 뒤 AI가 설명형 제목과 키워드를 붙여요.')} />
      </SaveScreen>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  input: {
    height: size.textNoteHeight,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    color: colors.textPrimary,
  },
  muted: { color: colors.textMuted },
  error: { color: colors.statusDangerText },
});
