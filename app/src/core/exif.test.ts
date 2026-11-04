import { captureInfo } from './exif';

test('reads Android-style flat GPS with hemisphere refs', () => {
  expect(
    captureInfo({
      DateTimeOriginal: '2026:11:02 18:30:00',
      OffsetTimeOriginal: '+09:00',
      GPSLatitude: 33.4,
      GPSLatitudeRef: 'N',
      GPSLongitude: 126.3,
      GPSLongitudeRef: 'E',
    }),
  ).toEqual({ capturedAt: '2026-11-02T09:30:00.000Z', location: { lat: 33.4, lng: 126.3 } });
});

test('reads iOS-style nested GPS and southern/western hemispheres', () => {
  expect(
    captureInfo({ '{GPS}': { Latitude: 33.9, LatitudeRef: 'S', Longitude: 18.4, LongitudeRef: 'W' } }).location,
  ).toEqual({ lat: -33.9, lng: -18.4 });
});

test('photos without location or time give nothing', () => {
  expect(captureInfo({ GPSLatitude: 0, GPSLongitude: 0 })).toEqual({});
  expect(captureInfo(undefined)).toEqual({});
  expect(captureInfo({ DateTimeOriginal: 'garbage' })).toEqual({});
});
