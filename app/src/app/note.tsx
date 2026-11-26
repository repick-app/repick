import { router } from 'expo-router';
import { useState } from 'react';
import { Image, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { noteToMaterial } from '../core/quickNote';
import { SaveError } from '../core/store';
import { features } from '../features';
import { Icon } from '../icons';
import { useMaterials } from '../materials';
import { withMemo } from '../memoField';
import { NoteAware } from '../noteAware';
import { type PickedPhoto, lastPicked, pickPhotos, toNewMaterial } from '../photos';
import { ShareHowSheet } from '../saveWays';
import { DeviceFullSheet } from '../saving';
import { colors, disabledOpacity, radius, screenTop, size, space, type } from '../ui';

type Failure = 'invalid' | 'failed' | 'device_full' | 'photo' | null;

/**
 * 메모 쓰기(features.memoCompose): 메모 탭의 ‘＋ 새 메모’가 여는 전체 화면 쓰기다(메모 앱의 새 메모 화면).
 * - 열리면 바로 적을 수 있고, 화면 전체가 적는 곳이다. 다 적고 ‘맡기기’를 누르면 맡기고 벽으로 돌아간다.
 * - 웹 주소만 적으면 링크로, 주소에 짧은 글이 붙으면 링크 + 메모로, 그 밖은 메모로 맡는다(바로 적기와 같은 규칙, core/quickNote.ts).
 *   무엇으로 맡을지는 누르기 전에 아래에 보인다. 이미 맡아 둔 이름을 적으면 알려 준다(맡길 때 알아보기).
 * - 이름·분류는 적지 않는다(맡은 뒤 에이전트가 붙인다).
 * - 사진 함께 맡기기(features.memoPhotos): ‘사진 붙이기’로 사진을 고르면 글과 사진을 한 번에 맡긴다.
 *   사진마다 자료 하나로 남고, 적은 글은 사진마다 메모로 붙는다(사진 맡기기 화면의 ‘메모 덧붙이기’와 같다).
 */
export default function Note() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [shareOpen, setShareOpen] = useState(false);
  const note = noteToMaterial(text);
  // 사진 함께 맡기기(features.memoPhotos): 붙인 사진. 있으면 글은 사진의 메모가 된다.
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const disabled = (!note && !photos.length) || busy;

  async function addPhotos() {
    if (!(await pickPhotos())) return;
    setPhotos((current) => [...current, ...lastPicked().filter((photo) => !current.some((had) => had.uri === photo.uri))]);
    if (failure) setFailure(null);
  }

  async function save() {
    if (disabled) return;
    setBusy(true);
    let left = photos;
    try {
      // 사진은 장마다 따로 맡긴다. 맡긴 사진은 빼 두어, 다시 누르면 남은 것만 맡긴다.
      for (const photo of photos) {
        await store.save(withMemo(toNewMaterial(photo, 'photo_import', false), text));
        left = left.filter((p) => p !== photo);
      }
      if (!photos.length && note) await store.save(note);
      router.back();
    } catch (e) {
      // 적은 글은 지우지 않는다(다시 누르면 된다).
      const reason = e instanceof SaveError ? e.reason : null;
      setPhotos(left);
      setFailure(reason === 'device_full' ? 'device_full' : reason === 'invalid' ? 'invalid' : reason === 'unsupported' || reason === 'too_large' ? 'photo' : 'failed');
      setBusy(false);
    }
  }

  const hint =
    failure === 'invalid'
      ? '웹 주소(https://…)를 확인해 주세요.'
      : failure === 'failed'
        ? '맡지 못했어요. 적은 글은 그대로 두었어요.'
        : failure === 'photo'
          ? '맡을 수 없는 사진이 있어요(동영상이거나 너무 커요). 그 사진을 빼고 다시 눌러 주세요.'
          : photos.length
            ? note
              ? `사진 ${photos.length}장으로 맡고, 적은 글은 사진에 메모로 붙여 둘게요`
              : `사진 ${photos.length}장으로 맡아 둘게요`
            : note
          ? note.kind === 'text'
            ? '메모로 맡아 둘게요'
            : note.memo
              ? '링크로 맡고, 적은 글은 메모로 붙여 둘게요'
              : '링크로 맡아 둘게요'
          : '이름·분류는 적지 않아도 돼요. 맡은 뒤에 붙여 둘게요.';

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: screenTop(insets.top) }]} behavior="padding">
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Icon name="x" color={colors.textPrimary} size={size.icon} />
        </Pressable>
        <Text style={[type.heading, styles.primary, styles.flex]} accessibilityRole="header">
          새 메모
        </Text>
        <Pressable
          style={[styles.send, disabled && styles.disabled]}
          onPress={() => void save()}
          disabled={disabled}
          accessibilityRole="button"
          accessibilityLabel="맡기기"
          accessibilityState={{ disabled, busy }}
        >
          <Text style={[type.label, styles.onAction]}>맡기기</Text>
        </Pressable>
      </View>
      <TextInput
        style={[type.body, styles.input]}
        value={text}
        onChangeText={(value) => {
          setText(value);
          if (failure) setFailure(null);
        }}
        placeholder="기억해 둘 것을 적어 주세요. 링크를 붙여 넣어도 돼요."
        placeholderTextColor={colors.textMuted}
        multiline
        autoFocus
        textAlignVertical="top"
        autoCapitalize="none"
        accessibilityLabel="메모 내용"
      />
      {photos.length > 0 && (
        <ScrollView horizontal style={styles.strip} contentContainerStyle={styles.photos} showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled">
          {photos.map((photo, i) => (
            <View key={photo.uri}>
              <Image source={{ uri: photo.uri }} style={styles.photo} accessibilityLabel={`붙인 사진 ${i + 1}`} accessibilityIgnoresInvertColors />
              <Pressable
                style={styles.remove}
                onPress={() => setPhotos((current) => current.filter((p) => p !== photo))}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`붙인 사진 ${i + 1} 빼기`}
                hitSlop={8}
              >
                <Icon name="x" color={colors.textOnAction} size={size.icon14} />
              </Pressable>
            </View>
          ))}
        </ScrollView>
      )}
      <View style={[styles.foot, { paddingBottom: space.s12 + insets.bottom }]}>
        {features.memoPhotos && (
          <Pressable style={styles.attach} onPress={() => void addPhotos()} disabled={busy} accessibilityRole="button" accessibilityLabel="사진 붙이기" hitSlop={8}>
            <Icon name="image" color={colors.actionPrimary} size={size.iconSmall} />
            <Text style={[type.label, styles.action]}>{photos.length ? '사진 더 붙이기' : '사진 붙이기'}</Text>
          </Pressable>
        )}
        {features.noteAware && <NoteAware text={text} cards={cards} />}
        <View style={styles.row}>
          <Text
            style={[type.caption, failure === 'invalid' || failure === 'failed' || failure === 'photo' ? styles.danger : note || photos.length ? styles.info : styles.muted, styles.flex]}
            accessibilityLiveRegion="polite"
          >
            {hint}
          </Text>
          <Pressable onPress={() => setShareOpen(true)} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.caption, styles.action]}>다른 앱에서 맡기는 방법</Text>
          </Pressable>
        </View>
      </View>
      <ShareHowSheet visible={shareOpen} onClose={() => setShareOpen(false)} />
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  onAction: { color: colors.textOnAction },
  screen: { flex: 1, backgroundColor: colors.bgPage },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingHorizontal: space.s16, paddingBottom: space.s10 },
  send: { backgroundColor: colors.actionPrimary, borderRadius: radius.pill, paddingHorizontal: space.s16, paddingVertical: space.s8 },
  disabled: { opacity: disabledOpacity },
  input: { flex: 1, paddingHorizontal: space.s16, paddingVertical: space.s8, color: colors.textPrimary },
  foot: { borderTopColor: colors.borderSubtle, borderTopWidth: size.border, paddingHorizontal: space.s16, paddingTop: space.s10, gap: space.s6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  strip: { flexGrow: 0 },
  photos: { gap: space.s8, paddingHorizontal: space.s16, paddingVertical: space.s10 },
  photo: { width: size.materialThumb, height: size.materialThumb, borderRadius: radius.thumb, backgroundColor: colors.bgWallpaper },
  remove: {
    position: 'absolute',
    top: space.s4,
    right: space.s4,
    width: size.iconSmall,
    height: size.iconSmall,
    borderRadius: radius.pill,
    backgroundColor: colors.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  attach: { flexDirection: 'row', alignItems: 'center', gap: space.s6, alignSelf: 'flex-start' },
});
