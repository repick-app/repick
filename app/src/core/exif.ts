/** 사진 선택·카메라가 돌려준 EXIF에서 촬영 시각과 위치를 읽는다. iOS는 GPS가 `{GPS}` 안에 있다. */
type Exif = Record<string, unknown> | null | undefined;

export type CaptureInfo = { capturedAt?: string; location?: { lat: number; lng: number } };

const num = (value: unknown) => (typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN);

export function captureInfo(exif: Exif): CaptureInfo {
  if (!exif) return {};
  const gps = { ...exif, ...((exif['{GPS}'] as Record<string, unknown> | undefined) ?? {}) };
  const info: CaptureInfo = {};

  // "2026:11:02 18:30:00" 형식이며 시간대가 없으면 기기 현지 시각으로 본다.
  const taken = String(exif.DateTimeOriginal ?? exif.DateTime ?? '');
  const m = taken.match(/^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/);
  if (m) {
    const offset = String(exif.OffsetTimeOriginal ?? '');
    const date = /^[+-]\d{2}:\d{2}$/.test(offset)
      ? new Date(`${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}${offset}`)
      : new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    if (!Number.isNaN(date.getTime())) info.capturedAt = date.toISOString();
  }

  let lat = num(gps.GPSLatitude ?? gps.Latitude);
  let lng = num(gps.GPSLongitude ?? gps.Longitude);
  if (String(gps.GPSLatitudeRef ?? gps.LatitudeRef) === 'S') lat = -Math.abs(lat);
  if (String(gps.GPSLongitudeRef ?? gps.LongitudeRef) === 'W') lng = -Math.abs(lng);
  // (0, 0)은 위치가 없는 사진이 흔히 쓰는 값이다.
  if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) {
    info.location = { lat, lng };
  }
  return info;
}
