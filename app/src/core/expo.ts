import { randomUUID } from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import createClient from 'openapi-fetch';
import { Platform } from 'react-native';
import type { paths } from '../api/schema';
import { createSessionCore } from './session';

// Android 에뮬레이터에서 호스트 PC는 10.0.2.2다.
const baseUrl =
  process.env.EXPO_PUBLIC_API_URL ?? (Platform.OS === 'android' ? 'http://10.0.2.2:8080' : 'http://localhost:8080');

export const session = createSessionCore({
  kv: { get: SecureStore.getItemAsync, set: SecureStore.setItemAsync },
  api: createClient<paths>({ baseUrl }),
  newId: randomUUID,
});
