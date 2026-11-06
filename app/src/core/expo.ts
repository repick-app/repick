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

export const session = createSessionCore({
  kv: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync, delete: SecureStore.deleteItemAsync },
  api,
  // 보관 코어는 아래에서 만든다. 정리는 인증 상태가 바뀔 때(그 뒤에) 불린다.
  device: {
    clearRecent: (accountId) => store.clearRecent(accountId),
    forgetAccount: (accountId) => store.forgetAccount(accountId),
  },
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

// expo/fetch의 FormData는 RN식 { uri } 파트를 받지 않고 bytes()가 있는 파트만 보낸다.
const part = (f: File, name: string, type: string) => ({ name, type, bytes: () => f.bytes() });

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
  formPart: async (path, name, type) => part(existing(path), name, type),
  jpegPreview: async (path) => {
    const image = await ImageManipulator.manipulate(existing(path).uri).resize({ width: 480 }).renderAsync();
    const { uri } = await image.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
    return part(new File(uri), 'preview.jpg', 'image/jpeg');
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
  newId: randomUUID,
});

// 인증 상태가 바뀌면(재인증 필요 등) 화면이 목록·상세를 다시 읽어 숨길 것을 숨긴다.
session.subscribe(store.changed);
