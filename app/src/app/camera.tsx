import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Platform, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { BottomSheet, Button, Toggle } from '../design';
import { useFixture } from '../fixture';
import { Icon } from '../icons';
import { type PickedPhoto, pickPhotos, toNewMaterial, toPicked } from '../photos';
import { DeviceFullSheet, type Failure, FailureBand, OptionRow, RetryBar, SaveButtons, failureOf } from '../saving';
import { colors, radius, screenTop, size, space, type } from '../ui';

/**
 * 앱 내 카메라 → 미리보기 ‘다시 찍기 / 저장’. 찍기 전에 닫으면 자료가 생기지 않는다.
 * supplementFor(항목 ID)가 있으면 단서 보완 사진이다(Figma S2): 별도 자료로 저장하고 원래 자료 상세로 돌아간다.
 */
export default function Camera() {
  const { supplementFor, label } = useLocalSearchParams<{ supplementFor?: string; label?: string }>();
  const fixture = useFixture()?.camera;
  const [devicePermission, requestPermission] = useCameraPermissions();
  // 디자인 확인 화면은 시뮬레이터 권한 대신 고정 데이터의 권한을 쓴다.
  const permission = fixture ? { granted: fixture.granted ?? true, canAskAgain: true } : devicePermission;
  const insets = useSafeAreaInsets();
  const camera = useRef<CameraView>(null);
  const [ready, setReady] = useState(!!fixture);
  const [shotFailed, setShotFailed] = useState(fixture?.shotFailed ?? false);
  const [photo, setPhoto] = useState<PickedPhoto | null>(fixture?.photo ?? null);
  const [useLocation, setUseLocation] = useState(false);
  const [failure, setFailure] = useState<Failure>(fixture?.failure ?? null);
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
    const denied = !permission.granted;
    // 권한 거부(I6)·촬영 실패(I7) 모두 같은 세 가지 대안을 보여 준다. 순서와 문구는 상태마다 시안을 따른다.
    const settings = (
      <OptionRow
        key="settings"
        icon="sliders-22"
        title="설정에서 카메라 허용하기"
        name="설정에서 허용"
        body="휴대폰 설정으로 이동해요"
        onPress={() => Linking.openSettings()}
      />
    );
    const photos = (
      <OptionRow
        key="photos"
        icon="image"
        title="사진 가져오기"
        body={denied ? '이미 찍어 둔 사진·캡처에서 골라요' : '이미 찍어 둔 사진에서 골라요'}
        onPress={async () => {
          if (await pickPhotos()) router.replace({ pathname: '/save-photos', params: { supplementFor, label } });
        }}
      />
    );
    const again = (
      <OptionRow
        key="again"
        icon="camera"
        title="다시 찍기"
        body="카메라를 다시 열어요"
        onPress={() => {
          // 권한이 없으면 다시 묻고, 더 물을 수 없으면 설정으로 보낸다. 권한이 있으면 촬영 화면으로 돌아간다.
          if (!permission.granted && !permission.canAskAgain) return void Linking.openSettings();
          if (!permission.granted) void requestPermission();
          retake();
        }}
      />
    );
    return (
      <View style={denied ? styles.ground : [styles.camera, { paddingTop: screenTop(insets.top) }]}>
        {!denied && (
          <View style={styles.failedBack}>
            <View style={styles.header}>
              <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
                <Icon name="x-24" color={colors.textOnAction} />
              </Pressable>
              <Text style={[type.heading, styles.light]}>촬영하기</Text>
            </View>
            <View style={styles.failedFrame} />
          </View>
        )}
        <BottomSheet
          visible
          // 예전 전체 화면처럼 배경 흐림을 눌러도 닫지 않는다. Android 뒤로 가기(onRequestClose)만 닫는다.
          // shortcut: BottomSheet가 흐림 누름과 onRequestClose를 한 콜백으로 받아 Android에서는 흐림 누름도 닫는다. 공통 시트에 흐림 누름 끄기가 생기면 바꾼다.
          onClose={Platform.OS === 'android' ? () => router.back() : () => {}}
          scrim={colors.scrimShare}
          handleWide
          dense={denied}
          title={denied ? '카메라를 쓸 수 없어요' : '사진을 찍지 못했어요'}
          subtitle={
            denied
              ? '카메라 접근이 허용되지 않았어요. 아무것도 저장되지 않았어요.'
              : '카메라가 응답하지 않았어요. 저장된 사진은 없어요.'
          }
        >
          {denied ? [settings, photos, again] : [again, photos, settings]}
          <Button kind="secondary" label="닫기" onPress={() => router.back()} />
        </BottomSheet>
      </View>
    );
  }

  if (photo && !supplementFor) {
    // D11 131:1492 촬영 후 미리보기
    return (
      <View style={[styles.camera, styles.preview, { paddingTop: screenTop(insets.top) }]}>
        <Text style={[type.bodyStrong, styles.light, styles.inset]}>방금 찍은 사진</Text>
        <Image source={{ uri: photo.uri }} style={styles.frame} resizeMode="contain" accessibilityLabel="찍은 사진" />
        <Text style={[type.caption, styles.light, styles.inset]}>
          아직 저장 전이에요. 저장하면 보관함에 남고, 무엇인지 정리는 이어서 해요.
        </Text>
        {photo.location && (
          <View style={styles.location}>
            <View style={styles.locationText}>
              <Text style={[type.bodyStrong, styles.primary]}>이 사진의 촬영 위치를 단서로 쓰기</Text>
              <Text style={[type.caption, styles.muted]}>이 사진에만 적용돼요 · 나중에 자료 상세에서도 켤 수 있어요</Text>
            </View>
            <Toggle subtle value={useLocation} onValueChange={setUseLocation} label="이 사진의 촬영 위치를 단서로 쓰기" />
          </View>
        )}
        <View style={[styles.inset, styles.bottom]}>
          {failure === 'retry' ? (
            <>
              <FailureBand body="기기에 저장하지 못했어요." />
              <SaveButtons label="다시 저장" onSave={save} />
            </>
          ) : (
            <SaveButtons cancelLabel="다시 찍기" onCancel={retake} label="저장" onSave={save} disabled={busy} />
          )}
        </View>
        <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
      </View>
    );
  }

  if (photo) {
    return (
      <SafeAreaView style={styles.dark}>
        <Text style={styles.heading}>{supplementFor ? '보완 사진 확인' : '방금 찍은 사진'}</Text>
        {supplementFor && <Text style={styles.chip}>‘{label}’ 보완용</Text>}
        <Image source={{ uri: photo.uri }} style={styles.oldPreview} resizeMode="contain" accessibilityLabel="찍은 사진" />
        <View style={styles.oldBottom}>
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
                style={[styles.primaryButton, styles.grow, busy && styles.disabled]}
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

  // I4 88:1002 촬영. 미리보기 영상은 OS 카메라가 그린다.
  return (
    <View style={[styles.camera, styles.live, { paddingTop: screenTop(insets.top) }]}>
      <View style={[styles.header, styles.inset]}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
          <Icon name="x-24" color={colors.textOnAction} />
        </Pressable>
        <Text style={[type.bodyStrong, styles.light, styles.grow]}>촬영하기</Text>
      </View>
      <View style={styles.frame}>
        {!fixture && (
          <CameraView
            ref={camera}
            style={StyleSheet.absoluteFill}
            onCameraReady={() => setReady(true)}
            onMountError={() => setShotFailed(true)}
          />
        )}
      </View>
      <View style={styles.grow} />
      <View style={styles.tools}>
        <Pressable
          style={[styles.shutter, !ready && styles.disabled]}
          disabled={!ready}
          onPress={shoot}
          accessibilityRole="button"
          accessibilityLabel="촬영"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  camera: { flex: 1, backgroundColor: colors.cameraBg },
  ground: { flex: 1, backgroundColor: colors.bgGround },
  // 시안 촬영 화면 아래 여백 40(88:1002 pb-40)
  live: { paddingBottom: space.s24 + space.s16, gap: space.s12 },
  preview: { paddingBottom: space.s24, gap: space.s12 },
  inset: { paddingHorizontal: space.s16 },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  light: { color: colors.textOnAction },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  frame: { height: size.cameraFrame, backgroundColor: colors.cameraSurface },
  tools: { flexDirection: 'row', justifyContent: 'center', paddingHorizontal: space.s32 },
  shutter: {
    width: size.shutter,
    height: size.shutter,
    borderRadius: size.shutter / 2,
    borderWidth: size.shutterBorder,
    borderColor: colors.shutterRing,
    backgroundColor: colors.textOnAction,
  },
  failedBack: { paddingHorizontal: space.s16, gap: space.s12 },
  failedFrame: { height: size.cameraFrame, borderRadius: radius.thumb, backgroundColor: colors.cameraSurface },
  location: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.card,
    padding: space.s14,
  },
  locationText: { flex: 1, gap: space.s2 },
  bottom: { gap: space.s12 },
  // 아래는 보완 사진 확인(S2) 상태다. 그 상태는 G6(#131)이 시안에 맞춘다.
  dark: { flex: 1, backgroundColor: colors.cameraBg },
  oldPreview: { flex: 1 },
  oldBottom: { padding: 16, gap: 12 },
  row: { flexDirection: 'row', gap: 10 },
  grow: { flex: 1, gap: 2 },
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
  primaryButton: { backgroundColor: colors.actionPrimary, borderRadius: 12, paddingVertical: 15, alignItems: 'center' },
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
