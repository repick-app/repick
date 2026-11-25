import { word } from '../words';
import { CameraView, useCameraPermissions } from 'expo-camera';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { store } from '../core/expo';
import { Band, BottomSheet, Button, Toggle } from '../design';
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
  const params = useLocalSearchParams<{ supplementFor?: string; label?: string }>();
  const fixture = useFixture()?.camera;
  const { supplementFor, label } = fixture?.supplementFor ? fixture : params;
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
          // 예전 전체 화면처럼 배경 흐림을 눌러도 닫지 않는다. Android 뒤로 가기만 닫는다.
          dismissOnScrim={false}
          onClose={() => router.back()}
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
            <SaveButtons cancelLabel="다시 찍기" onCancel={retake} label={word('맡기기', '저장')} onSave={save} disabled={busy} />
          )}
        </View>
        <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
      </View>
    );
  }

  if (photo && supplementFor) {
    // S2 108:993 보완 사진 촬영 후
    return (
      <View style={[styles.supplement, { paddingTop: screenTop(insets.top) }]}>
        <View style={styles.supplementHeader}>
          <Text style={[type.heading, styles.supplementText]}>보완 사진 확인</Text>
        </View>
        <View style={styles.supplementChip}>
          <Text style={[type.label, styles.supplementInfo]}>‘{label}’ 보완용</Text>
        </View>
        <Image source={{ uri: photo.uri }} style={styles.supplementPreview} resizeMode="contain" accessibilityLabel="찍은 사진" />
        <Band tone="neutral" medium toneBody title="아직 저장 전이에요" body="저장하면 보관함에 새 자료로 남고, 지정한 항목을 바로 다시 알아봐요." />
        {photo.location && (
          <View style={styles.supplementLocation}>
            <View style={styles.grow}>
              <Text style={[type.body, styles.supplementText]}>이 사진의 촬영 위치를 단서로 쓰기</Text>
              <Text style={[type.caption, styles.supplementMuted]}>이 사진에만 적용돼요 · 나중에 자료 상세에서도 켤 수 있어요</Text>
            </View>
            <Toggle value={useLocation} onValueChange={setUseLocation} label="이 사진의 촬영 위치를 단서로 쓰기" />
          </View>
        )}
        <View style={styles.grow} />
        {failure === 'retry' ? (
          <RetryBar onRetry={save} onCancel={() => router.back()} />
        ) : (
          <View style={styles.supplementButtons}>
            <Button kind="secondary" label="다시 찍기" onPress={retake} style={styles.grow} />
            <Button label="저장하고 알아보기" disabled={busy} onPress={save} style={styles.grow} />
          </View>
        )}
        <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
      </View>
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
  supplement: { flex: 1, backgroundColor: colors.bgGround, paddingHorizontal: space.s16, paddingBottom: space.s24, gap: space.s14 },
  // 시안 헤더는 높이 100인 빈 칸 때문에 높이가 100이다(108:999).
  supplementHeader: { height: size.headerSpacer, flexDirection: 'row', alignItems: 'center' },
  supplementChip: {
    alignSelf: 'flex-start',
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.pill,
    paddingHorizontal: space.s12,
    paddingVertical: space.s6,
  },
  supplementPreview: { height: size.capturePreview, borderRadius: radius.panel, backgroundColor: colors.bgWallpaper },
  supplementLocation: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    padding: space.s14,
  },
  supplementButtons: { flexDirection: 'row', gap: space.s10 },
  supplementText: { color: colors.textPrimary },
  supplementMuted: { color: colors.textMuted },
  supplementInfo: { color: colors.statusInfoText },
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
  dark: { flex: 1, backgroundColor: colors.cameraBg },
  grow: { flex: 1, gap: 2 },
  disabled: { opacity: 0.5 },
});
