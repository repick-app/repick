import { File } from 'expo-file-system';
import {
  type ImagePickerAsset,
  UIImagePickerPreferredAssetRepresentationMode,
  launchImageLibraryAsync,
} from 'expo-image-picker';
import { requestPermissionsAsync } from 'expo-media-library';
import { Platform } from 'react-native';
import { captureInfo } from './core/exif';
import { EXTENSIONS, type NewMaterial } from './core/store';

/** 사진 선택·카메라 결과를 저장 화면과 저장 코어로 넘긴다. */
export type PickedPhoto = {
  uri: string;
  mimeType: string;
  fileSize: number;
  capturedAt?: string;
  location?: { lat: number; lng: number };
};

const BY_EXTENSION: Record<string, string> = {
  ...Object.fromEntries(Object.entries(EXTENSIONS).map(([type, extension]) => [extension, type])),
  jpeg: 'image/jpeg',
};

export function toPicked(
  asset: Pick<ImagePickerAsset, 'uri' | 'mimeType' | 'exif'> & Partial<Pick<ImagePickerAsset, 'fileSize' | 'fileName'>>,
) {
  const extension = (asset.fileName ?? asset.uri).split('.').pop()?.toLowerCase() ?? '';
  const file = new File(asset.uri);
  return {
    uri: asset.uri,
    // 형식을 모르면 빈 문자열로 두어 저장 코어가 거절하게 한다.
    mimeType: asset.mimeType ?? BY_EXTENSION[extension] ?? '',
    fileSize: asset.fileSize ?? (file.exists ? file.size : 0),
    ...captureInfo(asset.exif),
  } satisfies PickedPhoto;
}

export const toNewMaterial = (
  photo: PickedPhoto,
  inputPath: 'photo_import' | 'camera',
  locationEnabled: boolean,
  supplementForItemId?: string,
): NewMaterial => ({
  kind: 'image',
  inputPath,
  locationEnabled: locationEnabled && !!photo.location,
  ...photo,
  ...(supplementForItemId ? { supplementForItemId } : {}),
});

/** 사진 선택 결과를 저장 화면으로 넘기는 자리. 화면 이동 파라미터로 넘기기엔 크다. 다음 선택이 덮어쓴다. */
let picked: PickedPhoto[] = [];
export const setPicked = (photos: PickedPhoto[]) => (picked = photos);
export const lastPicked = () => picked;

/** 사진첩에서 여러 장을 고른다. 동영상은 고르지 못하게 하고, 원본 표현(HEIC 등)을 그대로 받는다. */
export async function pickPhotos(): Promise<boolean> {
  // Android는 ACCESS_MEDIA_LOCATION을 받아야 가져온 사진의 GPS EXIF가 지워지지 않는다. 거절해도 사진은 고를 수 있다.
  if (Platform.OS === 'android') await requestPermissionsAsync(false, ['photo']).catch(() => undefined);
  const result = await launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    exif: true,
    quality: 1,
    preferredAssetRepresentationMode: UIImagePickerPreferredAssetRepresentationMode.Current,
  });
  if (result.canceled || !result.assets.length) return false;
  setPicked(result.assets.map(toPicked));
  return true;
}
