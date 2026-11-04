import { CameraView, useCameraPermissions } from 'expo-camera';
import { File } from 'expo-file-system';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { captureInfo } from '../core/exif';
import { type PickedPhoto, pickPhotos, toNewMaterial } from '../photos';
import { DeviceFullSheet, type Failure, RetryBar, failureOf } from '../saving';
import { colors } from '../ui';

/** 앱 내 카메라 → 미리보기 ‘다시 찍기 / 저장’. 찍기 전에 닫으면 자료가 생기지 않는다. */
export default function Camera() {
  const [permission, requestPermission] = useCameraPermissions();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(false);
  const [shotFailed, setShotFailed] = useState(false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(null);
  const [useLocation, setUseLocation] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [busy, setBusy] = useState(false);

  async function shoot() {
    try {
      const shot = await camera.current?.takePictureAsync({ exif: true, quality: 1 });
      if (!shot) throw new Error('no picture');
      setPhoto({
        uri: shot.uri,
        mimeType: shot.format === 'png' ? 'image/png' : 'image/jpeg',
        fileSize: new File(shot.uri).size,
        ...captureInfo(shot.exif),
      });
    } catch {
      setShotFailed(true);
    }
  }

  async function save() {
    if (!photo) return;
    setBusy(true);
    setFailure(null);
    try {
      await store.save(toNewMaterial(photo, 'camera', useLocation));
      router.back();
    } catch (e) {
      setFailure(failureOf(e));
    } finally {
      setBusy(false);
    }
  }

  const retake = () => {
    setPhoto(null);
    setShotFailed(false);
    setFailure(null);
  };

  if (!permission) return <View style={styles.dark} />;

  if (!permission.granted || shotFailed) {
    return (
      <SafeAreaView style={styles.screen}>
        <View style={styles.fallback}>
          <Text style={styles.title}>{shotFailed ? '촬영하지 못했어요' : '카메라를 쓸 수 없어요'}</Text>
          <Text style={styles.muted}>저장된 사진 없음</Text>
          {!shotFailed && (
            <Pressable
              style={styles.primary}
              onPress={() => (permission.canAskAgain ? requestPermission() : Linking.openSettings())}
              accessibilityRole="button"
            >
              <Text style={styles.primaryText}>{permission.canAskAgain ? '카메라 허용' : '설정에서 허용'}</Text>
            </Pressable>
          )}
          <Pressable
            style={styles.secondary}
            onPress={async () => {
              if (await pickPhotos()) router.replace('/save-photos');
            }}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryText}>사진 가져오기</Text>
          </Pressable>
          {permission.granted && (
            <Pressable style={styles.secondary} onPress={retake} accessibilityRole="button">
              <Text style={styles.secondaryText}>다시 찍기</Text>
            </Pressable>
          )}
          <Pressable onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.link}>닫기</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (photo) {
    return (
      <SafeAreaView style={styles.dark}>
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="찍은 사진" />
        <View style={styles.bottom}>
          {photo.location && (
            <Pressable onPress={() => setUseLocation((v) => !v)} accessibilityRole="switch" accessibilityState={{ checked: useLocation }}>
              <Text style={styles.light}>
                {useLocation ? '☑' : '☐'} 이 사진의 촬영 위치를 단서로 쓰기
              </Text>
            </Pressable>
          )}
          {failure === 'retry' ? (
            <RetryBar onRetry={save} onCancel={() => router.back()} />
          ) : (
            <View style={styles.row}>
              <Pressable style={styles.secondary} onPress={retake} accessibilityRole="button">
                <Text style={styles.secondaryText}>다시 찍기</Text>
              </Pressable>
              <Pressable
                style={[styles.primary, styles.grow, busy && styles.disabled]}
                disabled={busy}
                onPress={save}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>저장</Text>
              </Pressable>
            </View>
          )}
        </View>
        <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
      </SafeAreaView>
    );
  }

  return (
    <View style={styles.dark}>
      <CameraView
        ref={camera}
        style={StyleSheet.absoluteFill}
        onCameraReady={() => setReady(true)}
        onMountError={() => setShotFailed(true)}
      />
      <SafeAreaView style={styles.overlay}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Text style={styles.light}>닫기</Text>
        </Pressable>
        <Pressable
          style={[styles.shutter, !ready && styles.disabled]}
          disabled={!ready}
          onPress={shoot}
          accessibilityRole="button"
          accessibilityLabel="촬영"
        />
      </SafeAreaView>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  dark: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  shutter: { width: 72, height: 72, borderRadius: 36, borderWidth: 5, borderColor: '#fff', marginBottom: 24 },
  preview: { flex: 1 },
  bottom: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1 },
  light: { color: '#fff', fontSize: 16, fontWeight: '600' },
  fallback: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: colors.text },
  muted: { fontSize: 15, color: colors.muted, marginBottom: 8 },
  link: { fontSize: 16, fontWeight: '600', color: colors.primary, textAlign: 'center', marginTop: 8 },
  primary: { backgroundColor: colors.primary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: '#fff', fontSize: 16, fontWeight: '600' },
  secondary: {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  secondaryText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
