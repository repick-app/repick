import { EXTENSIONS, type NewMaterial } from './store';

/** 공유로 받은 것(expo-share-intent의 ShareIntent 중 쓰는 부분) */
export type Shared = {
  type: 'media' | 'file' | 'text' | 'weburl' | null;
  files: { path: string; mimeType: string; size: number | null; fileName?: string | null }[] | null;
  text?: string | null;
  webUrl: string | null;
};

export type SharePlan = { materials: NewMaterial[]; refused: number };

/**
 * 공유 받은 것을 저장할 자료로 나눈다.
 * - 사진은 장마다 자료가 되고, 실제로 함께 받은 링크·글만 ‘함께 받은 링크’ 출처로 붙인다(별도 링크 자료를 만들지 않는다).
 * - 사진만 받을 수 있다. 동영상·임의 파일은 저장 전에 세어 알린다.
 * - 링크만 받았으면 링크 자료, 글이면 글 자료다(글 속 URL은 단서로만 쓴다).
 */
export function planShare(shared: Shared): SharePlan {
  const files = shared.files ?? [];
  if (files.length > 0) {
    const images = files.filter((f) => EXTENSIONS[f.mimeType]);
    const text = shared.text?.trim() || undefined;
    const url = shared.webUrl ?? undefined;
    return {
      refused: files.length - images.length,
      materials: images.map((f) => ({
        kind: 'image' as const,
        inputPath: 'share_in' as const,
        uri: f.path,
        mimeType: f.mimeType,
        fileSize: f.size ?? 0,
        locationEnabled: false,
        ...(url ? { sharedUrl: url } : {}),
        ...(text ? { sharedText: text } : {}),
      })),
    };
  }
  if (shared.type === 'weburl' && shared.webUrl) {
    return { refused: 0, materials: [{ kind: 'link', url: shared.webUrl, inputPath: 'share_in' }] };
  }
  const text = shared.text?.trim();
  return text ? { refused: 0, materials: [{ kind: 'text', text, inputPath: 'share_in' }] } : { refused: 0, materials: [] };
}
