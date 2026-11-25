import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { store } from './core/expo';
import { noteToMaterial } from './core/quickNote';
import { features } from './features';
import { NoteAware } from './noteAware';
import { SaveError } from './core/store';
import { Icon, type IconName } from './icons';
import type { Card } from './materials';
import { pickPhotos } from './photos';
import { ShareHowSheet } from './saveWays';
import { DeviceFullSheet } from './saving';
import { colors, disabledOpacity, radius, size, space, type } from './ui';

/** 저장한 뒤 ‘맡았어요’ 한 줄을 보여 두는 시간(ms) */
const SAVED_SHOWN = 5000;

type State = 'idle' | 'saved' | 'invalid' | 'failed' | 'device_full';

/**
 * 기능 ‘바로 적기’(features.quickNote): 홈에서 화면을 옮기지 않고 적어서 바로 맡긴다.
 * - 칸에 적고 ‘맡기기’를 누르면 그 자리에서 저장된다. 웹 주소만 적으면 링크로, 주소에 짧은 글이 붙으면 링크 + 메모로,
 *   그 밖은 메모(글 자료)로 저장한다(core/quickNote.ts). 무엇으로 저장할지는 누르기 전에 칸 아래에 보인다.
 * - 글로 적을 수 없는 것(사진·캡처, 촬영, 다른 앱에서 공유)은 칸 아래 버튼으로 한 번에 간다.
 * 홈의 ‘저장하는 방법’ 줄(SaveWays)을 대신한다. 저장 뒤의 정리와 알림은 원래 흐름 그대로다(정리 중 → 방금 정리했어요).
 */
export function QuickNote({ cards }: { cards?: Card[] }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [state, setState] = useState<State>('idle');
  const [shareOpen, setShareOpen] = useState(false);
  const note = noteToMaterial(text);

  useEffect(() => {
    if (state !== 'saved') return;
    const timer = setTimeout(() => setState('idle'), SAVED_SHOWN);
    return () => clearTimeout(timer);
  }, [state]);

  async function save() {
    if (!note || busy) return;
    setBusy(true);
    try {
      await store.save(note);
      setText('');
      setState('saved');
      Keyboard.dismiss();
    } catch (e) {
      // 적은 글은 지우지 않는다(다시 누르면 된다).
      setState(e instanceof SaveError && e.reason === 'device_full' ? 'device_full' : e instanceof SaveError && e.reason === 'invalid' ? 'invalid' : 'failed');
    } finally {
      setBusy(false);
    }
  }

  const hint = HINT[state] ?? (note ? KIND_HINT(note) : null);
  const disabled = !note || busy;
  return (
    <View style={styles.box}>
      <TextInput
        style={[type.body, styles.input]}
        value={text}
        onChangeText={(value) => {
          setText(value);
          if (state !== 'idle') setState('idle');
        }}
        placeholder={features.noteAware && cards ? '적어서 맡기거나, 찾을 것을 물어보세요' : '기억해 둘 것을 적어 주세요 (메모·링크)'}
        placeholderTextColor={colors.textMuted}
        multiline
        textAlignVertical="top"
        autoCapitalize="none"
        accessibilityLabel="기억해 둘 것 적기"
      />
      {hint && (
        <Text
          style={[type.caption, state === 'invalid' || state === 'failed' ? styles.danger : styles.info]}
          accessibilityLiveRegion="polite"
        >
          {hint}
        </Text>
      )}
      {/* 맡길 때 알아보기(features.noteAware): 적는 동안 이미 맡아 둔 이름과 맞는 자료를 알린다. */}
      {features.noteAware && cards && state !== 'saved' && <NoteAware text={text} cards={cards} />}
      <View style={styles.tools}>
        <Tool
          icon="image"
          label="사진·캡처"
          onPress={async () => {
            if (await pickPhotos()) router.push('/save-photos');
          }}
        />
        <Tool icon="camera" label="촬영" onPress={() => router.push('/camera')} />
        <Tool icon="download" label="다른 앱에서" name="다른 앱에서 공유로 저장하는 방법" onPress={() => setShareOpen(true)} />
        <View style={styles.spacer} />
        <Pressable
          style={[styles.send, disabled && styles.disabled]}
          onPress={() => void save()}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="맡기기"
          accessibilityState={{ disabled }}
          hitSlop={8}
        >
          <Text style={[type.label, styles.sendText]}>맡기기</Text>
        </Pressable>
      </View>
      <ShareHowSheet visible={shareOpen} onClose={() => setShareOpen(false)} />
      <DeviceFullSheet visible={state === 'device_full'} onClose={() => setState('idle')} />
    </View>
  );
}

const HINT: Partial<Record<State, string>> = {
  saved: '맡았어요. 정리가 끝나면 여기서 알려 드릴게요.',
  invalid: '웹 주소(https://…)를 확인해 주세요.',
  failed: '저장하지 못했어요. 적은 글은 그대로 두었어요.',
};

/** 누르기 전에 무엇으로 저장할지 알려 준다. */
const KIND_HINT = (note: NonNullable<ReturnType<typeof noteToMaterial>>) =>
  features.agentWords
    ? note.kind === 'text'
      ? '메모로 맡아 둘게요'
      : note.memo
        ? '링크로 맡고, 적은 글은 메모로 붙여 둘게요'
        : '링크로 맡아 둘게요'
    : note.kind === 'text'
      ? '메모로 저장해요'
      : note.memo
        ? '링크로 저장하고, 적은 글은 메모로 붙여요'
        : '링크로 저장해요';

function Tool({ icon, label, name, onPress }: { icon: IconName; label: string; name?: string; onPress: () => void | Promise<void> }) {
  return (
    <Pressable
      style={styles.tool}
      onPress={() => void onPress()}
      accessibilityRole="button"
      accessibilityLabel={name ?? `${label} 저장`}
      hitSlop={6}
    >
      <Icon name={icon} color={colors.actionPrimary} size={size.iconSmall} />
      <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  box: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s14,
    paddingTop: space.s12,
    paddingBottom: space.s10,
    gap: space.s8,
  },
  // 두 줄 높이로 시작해 적는 만큼 늘어나고, 다섯 줄을 넘으면 칸 안에서 넘겨 본다.
  input: { minHeight: 48, maxHeight: 120, padding: 0, color: colors.textPrimary },
  tools: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  tool: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  spacer: { flex: 1 },
  send: { backgroundColor: colors.actionPrimary, borderRadius: radius.pill, paddingHorizontal: space.s14, paddingVertical: space.s8 },
  sendText: { color: colors.textOnAction },
  disabled: { opacity: disabledOpacity },
  secondary: { color: colors.textSecondary },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
});
