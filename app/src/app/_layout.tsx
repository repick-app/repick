import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { createContext, useContext, useEffect, useState } from 'react';
import { session } from '../core/expo';
import type { SessionState } from '../core/session';

const SignedIn = createContext<() => void>(() => {});
export const useOnSignedIn = () => useContext(SignedIn);

export default function RootLayout() {
  const [state, setState] = useState<SessionState | 'loading'>('loading');

  useEffect(() => {
    session.restore().then(setState);
  }, []);

  if (state === 'loading') return null;

  return (
    <SignedIn.Provider value={() => setState('signed_in')}>
      <StatusBar style="dark" />
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Protected guard={state === 'signed_in'}>
          <Stack.Screen name="(tabs)" />
        </Stack.Protected>
        <Stack.Protected guard={state === 'signed_out'}>
          <Stack.Screen name="sign-in" />
        </Stack.Protected>
      </Stack>
    </SignedIn.Provider>
  );
}
