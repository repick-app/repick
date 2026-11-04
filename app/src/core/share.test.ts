import { planShare } from './share';

const jpeg = { path: 'file:///shared/a.jpg', mimeType: 'image/jpeg', size: 1000, fileName: 'a.jpg' };
const png = { path: 'file:///shared/b.png', mimeType: 'image/png', size: 2000, fileName: 'b.png' };
const video = { path: 'file:///shared/c.mp4', mimeType: 'video/mp4', size: 3000, fileName: 'c.mp4' };

test('each shared image becomes its own material and only the link that actually came with it is kept as its source', () => {
  const plan = planShare({
    type: 'media',
    files: [jpeg, png],
    text: '애월 카페 https://cafe.example/bomnal',
    webUrl: 'https://cafe.example/bomnal',
  });

  expect(plan.refused).toBe(0);
  expect(plan.materials).toEqual([
    {
      kind: 'image',
      inputPath: 'share_in',
      uri: jpeg.path,
      mimeType: 'image/jpeg',
      fileSize: 1000,
      locationEnabled: false,
      sharedUrl: 'https://cafe.example/bomnal',
      sharedText: '애월 카페 https://cafe.example/bomnal',
    },
    expect.objectContaining({ kind: 'image', uri: png.path, sharedUrl: 'https://cafe.example/bomnal' }),
  ]);
  expect(plan.materials.some((m) => m.kind === 'link')).toBe(false);
});

test('text that is just the shared link is not kept a second time', () => {
  const plan = planShare({
    type: 'media',
    files: [jpeg],
    text: 'https://cafe.example/bomnal',
    webUrl: 'https://cafe.example/bomnal',
  });

  expect(plan.materials[0]).toMatchObject({ sharedUrl: 'https://cafe.example/bomnal' });
  expect(plan.materials[0]).not.toHaveProperty('sharedText');
});

test('images without any link or text get no source', () => {
  const plan = planShare({ type: 'media', files: [jpeg], text: null, webUrl: null });

  expect(plan.materials).toEqual([expect.not.objectContaining({ sharedUrl: expect.anything() })]);
});

test('unsupported formats mixed in are counted before saving and only images are saved', () => {
  const plan = planShare({ type: 'media', files: [video, jpeg], text: null, webUrl: null });

  expect(plan.refused).toBe(1);
  expect(plan.materials).toHaveLength(1);
});

test('when nothing can be saved the plan is empty', () => {
  const plan = planShare({ type: 'file', files: [video], text: null, webUrl: null });

  expect(plan).toEqual({ materials: [], refused: 1 });
});

test('a shared link becomes a link material and shared text stays text even when it contains a URL', () => {
  expect(planShare({ type: 'weburl', files: null, text: 'https://x.example/a', webUrl: 'https://x.example/a' }))
    .toEqual({ materials: [{ kind: 'link', url: 'https://x.example/a', inputPath: 'share_in' }], refused: 0 });
  expect(planShare({ type: 'text', files: null, text: '가 보기 https://x.example/a', webUrl: 'https://x.example/a' }))
    .toEqual({ materials: [{ kind: 'text', text: '가 보기 https://x.example/a', inputPath: 'share_in' }], refused: 0 });
});

test('text with words around a link stays text even when the library marks it as a web URL', () => {
  expect(planShare({ type: 'weburl', files: null, text: '가 보기 https://x.com/a', webUrl: 'https://x.com/a' })).toEqual({
    materials: [{ kind: 'text', text: '가 보기 https://x.com/a', inputPath: 'share_in' }],
    refused: 0,
  });
});

test('text that comes with only unsupported files is still saved and the files are counted', () => {
  expect(planShare({ type: 'file', files: [video], text: '애월 영상 메모', webUrl: null })).toEqual({
    materials: [{ kind: 'text', text: '애월 영상 메모', inputPath: 'share_in' }],
    refused: 1,
  });
});

test('a link that comes with only unsupported files is still saved as a link', () => {
  expect(planShare({ type: 'file', files: [video], text: null, webUrl: 'https://x.com/a' })).toEqual({
    materials: [{ kind: 'link', url: 'https://x.com/a', inputPath: 'share_in' }],
    refused: 1,
  });
});
