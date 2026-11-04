import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { NetworkStateType, type NetworkState, getNetworkStateAsync } from 'expo-network';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseSync } from 'expo-sqlite';
import createClient from 'openapi-fetch';
import { Platform } from 'react-native';
import type { paths } from '../api/schema';
import { createSessionCore } from './session';
import { type Files, type Network, createStore } from './store';

// Android 에뮬레이터에서 호스트 PC는 10.0.2.2다.
const baseUrl =
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080');

const api = createClient<paths>({ baseUrl });

/** 서버에서 상한(/api/storage/limits)을 받기 전에 쓰는 원본 파일 크기 상한 */
export const MAX_ORIGINAL_BYTES = 30 * 1024 * 1024;

export const session = createSessionCore({
  kv: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync },
  api,
  newId: randomUUID,
});

const file = (path: string) => {
  const f = new File(Paths.document, path);
  f.parentDirectory.create({ intermediates: true, idempotent: true });
  return f;
};

const existing = (path: string) => {
  const f = new File(Paths.document, path);
  if (!f.exists) throw new Error(`missing ${path}`);
  return f;
};

const files: Files = {
  write: (path, content) => file(path).write(content),
  read: (path) => new File(Paths.document, path).text(),
  move: (from, to) => new File(Paths.document, from).move(file(to)),
  remove: async (path) => {
    const f = new File(Paths.document, path);
    if (f.exists) f.delete();
  },
  list: async (dir) => {
    const d = new Directory(Paths.document, dir);
    return d.exists ? d.list().map((entry) => entry.name) : [];
  },
  copyIn: (uri, to) => new File(uri).copy(file(to)),
  copy: (from, to) => existing(from).copy(file(to)),
  size: async (path) => existing(path).size,
  uri: (path) => new File(Paths.document, path).uri,
  formPart: async (path, name, type) => ({ uri: existing(path).uri, name, type }),
  jpegPreview: async (path) => {
    const image = await ImageManipulator.manipulate(existing(path).uri).resize({ width: 480 }).renderAsync();
    const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    return { uri, name: 'preview.jpg', type: 'image/jpeg' };
  },
  download: async (url, headers, to) => {
    await File.downloadFileAsync(url, file(to), { headers, idempotent: true });
  },
  freeBytes: async () => Paths.availableDiskSpace,
};

/** 연결 여부. 아직 모르면(앱 시작 직후 등) 연결된 것으로 본다. */
export const isOnline = (state: NetworkState) => state.isConnected !== false && state.isInternetReachable !== false;

const network: Network = {
  state: async () => {
    const state = await getNetworkStateAsync();
    return {
      online: isOnline(state),
      wifi: state.type === NetworkStateType.WIFI || state.type === NetworkStateType.ETHERNET,
    };
  },
};

export const store = createStore({
  files,
  sql: openDatabaseSync('repick.db'),
  api,
  auth: session,
  network,
  baseUrl,
  maxOriginalBytes: MAX_ORIGINAL_BYTES,
  newId: randomUUID,
});
