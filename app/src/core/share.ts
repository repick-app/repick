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
 * shortcut: Android는 사진·글만 받는다(expo-share-intent 9.0.0이 파일 앱의 동영상에서 앱을 멈춘다), 라이브러리가 고쳐지면 app.json 필터를 넓힌다.
 */
export function planShare(shared: Shared): SharePlan {
  const files = shared.files ?? [];
  const images = files.filter((f) => EXTENSIONS[f.mimeType]);
  // 저장할 수 없는 파일만 왔으면 세어 두고, 함께 온 링크·글이 있으면 그것만 저장한다.
  const refused = files.length - images.length;
  if (images.length > 0) {
    const url = shared.webUrl ?? undefined;
    const trimmed = shared.text?.trim();
    // 글이 받은 링크 그 자체면 같은 것을 두 번 보관하지 않는다.
    const text = trimmed && trimmed !== url ? trimmed : undefined;
    return {
      refused,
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
  // 라이브러리는 글 속에 URL만 있어도 weburl로 보낸다. 링크 그 자체일 때만 링크 자료로 받는다.
  if (shared.type === 'weburl' && shared.webUrl && (!shared.text || shared.text.trim() === shared.webUrl)) {
    return { refused, materials: [{ kind: 'link', url: shared.webUrl, inputPath: 'share_in' }] };
  }
  const text = shared.text?.trim();
  return { refused, materials: text ? [{ kind: 'text', text, inputPath: 'share_in' }] : [] };
}
