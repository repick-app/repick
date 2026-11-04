import { randomUUID } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { openDatabaseSync } from 'expo-sqlite';
import createClient from 'openapi-fetch';
import { Platform } from 'react-native';
import type { paths } from '../api/schema';
import { createSessionCore } from './session';
import { type Files, createStore } from './store';

// Android 에뮬레이터에서 호스트 PC는 10.0.2.2다.
const baseUrl =
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080');

const api = createClient<paths>({ baseUrl });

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
};

export const store = createStore({
  files,
  sql: openDatabaseSync('repick.db'),
  api,
  auth: session,
  newId: randomUUID,
});
