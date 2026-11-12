import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { type PickedPhoto, pickPhotos, toNewMaterial, toPicked } from '../photos';
import { DeviceFullSheet, type Failure, RetryBar, failureOf } from '../saving';
import { colors } from '../ui';

/**
 * 앱 내 카메라 → 미리보기 ‘다시 찍기 / 저장’. 찍기 전에 닫으면 자료가 생기지 않는다.
 * supplementFor(항목 ID)가 있으면 단서 보완 사진이다(Figma S2): 별도 자료로 저장하고 원래 자료 상세로 돌아간다.
 */
export default function Camera() {
  const { supplementFor, label } = useLocalSearchParams<{ supplementFor?: string; label?: string }>();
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
      setPhoto(toPicked({ uri: shot.uri, mimeType: shot.format === 'png' ? 'image/png' : 'image/jpeg', exif: shot.exif }));
    } catch {
      setShotFailed(true);
    }
  }

  async function save() {
    if (!photo) return;
    setBusy(true);
    setFailure(null);
    try {
      await store.save(toNewMaterial(photo, 'camera', useLocation, supplementFor));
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
          {/* 권한 거부·촬영 실패 모두 같은 세 가지 대안을 보여 준다. */}
          <Pressable style={styles.primary} onPress={() => Linking.openSettings()} accessibilityRole="button">
            <Text style={styles.primaryText}>설정에서 허용</Text>
          </Pressable>
          <Pressable
            style={styles.secondary}
            onPress={async () => {
              if (await pickPhotos()) router.replace({ pathname: '/save-photos', params: { supplementFor, label } });
            }}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryText}>사진 가져오기</Text>
          </Pressable>
          <Pressable
            style={styles.secondary}
            onPress={() => {
              // 권한이 없으면 다시 묻고, 더 물을 수 없으면 설정으로 보낸다. 권한이 있으면 촬영 화면으로 돌아간다.
              if (!permission.granted && !permission.canAskAgain) return void Linking.openSettings();
              if (!permission.granted) void requestPermission();
              retake();
            }}
            accessibilityRole="button"
          >
            <Text style={styles.secondaryText}>다시 찍기</Text>
          </Pressable>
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
        <Text style={styles.heading}>{supplementFor ? '보완 사진 확인' : '방금 찍은 사진'}</Text>
        {supplementFor && <Text style={styles.chip}>‘{label}’ 보완용</Text>}
        <Image source={{ uri: photo.uri }} style={styles.preview} resizeMode="contain" accessibilityLabel="찍은 사진" />
        <View style={styles.bottom}>
          <Text style={styles.note}>
            {supplementFor
              ? '아직 저장 전이에요. 저장하면 보관함에 새 자료로 남고, 지정한 항목을 바로 다시 알아봐요.'
              : '아직 저장 전이에요. 저장하면 보관함에 남고, 무엇인지 정리는 이어서 해요.'}
          </Text>
          {photo.location && (
            <View style={styles.locationRow}>
              <View style={styles.grow}>
                <Text style={styles.locationTitle}>이 사진의 촬영 위치를 단서로 쓰기</Text>
                <Text style={styles.locationBody}>이 사진에만 적용돼요 · 나중에 자료 상세에서도 켤 수 있어요</Text>
              </View>
              <Switch value={useLocation} onValueChange={setUseLocation} accessibilityLabel="이 사진의 촬영 위치를 단서로 쓰기" />
            </View>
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
                <Text style={styles.primaryText}>{supplementFor ? '저장하고 알아보기' : '저장'}</Text>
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
  screen: { flex: 1, backgroundColor: colors.bgGround },
  dark: { flex: 1, backgroundColor: '#000' },
  overlay: { flex: 1, justifyContent: 'space-between', alignItems: 'center', padding: 20 },
  shutter: { width: 72, height: 72, borderRadius: 36, borderWidth: 5, borderColor: colors.textOnAction, marginBottom: 24 },
  preview: { flex: 1 },
  bottom: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1, gap: 2 },
  light: { color: colors.textOnAction, fontSize: 16, fontWeight: '600' },
  heading: { color: colors.textOnAction, fontSize: 17, fontWeight: '700', padding: 16 },
  chip: {
    alignSelf: 'flex-start',
    marginHorizontal: 16,
    marginBottom: 8,
    fontSize: 12,
    color: colors.actionPrimary,
    backgroundColor: colors.statusInfoBg,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    overflow: 'hidden',
  },
  note: { color: colors.textOnAction, fontSize: 12, lineHeight: 17 },
  locationRow: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: colors.bgPage, borderRadius: 14, padding: 12 },
  locationTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  locationBody: { fontSize: 12, color: colors.textMuted },
  fallback: { flex: 1, justifyContent: 'center', padding: 24, gap: 12 },
  title: { fontSize: 20, fontWeight: '700', color: colors.textPrimary },
  muted: { fontSize: 15, color: colors.textMuted, marginBottom: 8 },
  link: { fontSize: 16, fontWeight: '600', color: colors.actionPrimary, textAlign: 'center', marginTop: 8 },
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 16, fontWeight: '600' },
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 15,
    paddingHorizontal: 18,
    alignItems: 'center',
  },
  secondaryText: { color: colors.textPrimary, fontSize: 16, fontWeight: '600' },
  disabled: { opacity: 0.5 },
});
