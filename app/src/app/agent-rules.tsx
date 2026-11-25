import { word } from '../words';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { KeyboardAvoidingView, StyleSheet, Text, TextInput } from 'react-native';
import { store } from '../core/expo';
import { Band } from '../design';
import { SaveButtons, SaveScreen } from '../saving';
import { colors, radius, size, space, type } from '../ui';

/**
 * 기능 ‘내 정리 기준’(features.myRules): AI가 내 자료를 정리할 때 따를 기준을 내 말로 적는다.
 * 저장한 뒤에 정리되는 자료부터 따른다(이미 정리된 자료는 그대로다). 설정에서 연다.
 */
export default function AgentRules() {
  const [rules, setRules] = useState('');
  const [max, setMax] = useState(500);
  // loading: 읽는 중 · ready · unavailable: 읽지 못함(연결 없음·서버 기능 꺼짐)
  const [state, setState] = useState<'loading' | 'ready' | 'unavailable'>('loading');
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    void store.agentRules().then((result) => {
      if (!current) return;
      if (result === 'unavailable') return setState('unavailable');
      setRules(result.rules);
      setMax(result.maxLength);
      setState('ready');
    });
    return () => {
      current = false;
    };
  }, []);

  async function save() {
    setBusy(true);
    setError(false);
    const saved = await store.saveAgentRules(rules);
    setBusy(false);
    if (saved) router.back();
    else setError(true);
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior="padding">
      <SaveScreen title="내 정리 기준" footer={<SaveButtons label="저장" onSave={save} disabled={busy || state !== 'ready'} />}>
        <TextInput
          style={[type.body, styles.input]}
          value={rules}
          onChangeText={setRules}
          editable={state === 'ready'}
          maxLength={max}
          placeholder={'예) 맛집은 동네 이름까지 적어 줘\n예) 옷은 종류에 브랜드도 넣어 줘'}
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
          accessibilityLabel="내 정리 기준"
        />
        <Text style={[type.caption, styles.muted]}>
          {state === 'unavailable' ? '연결되면 기준을 적을 수 있어요.' : `${rules.length} / ${max}자 · 비우고 저장하면 기준을 없애요.`}
        </Text>
        {error && (
          <Text style={[type.caption, styles.error]} accessibilityLiveRegion="polite">
            저장하지 못했어요. 연결을 확인하고 다시 시도해 주세요.
          </Text>
        )}
        <Band
          row
          tone="info"
          icon="spark"
          title={word('다음에 맡기는 자료부터 따를게요', '다음에 저장하는 자료부터 따라요')}
          body="제목·키워드·분류를 어떤 말로 쓸지에만 쓰여요. 자료에 없는 내용을 지어내게 하지는 않아요."
        />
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
