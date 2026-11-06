import type { ConfigContext, ExpoConfig } from 'expo/config';

// app.json에 Google 로그인 설정을 더한다. 클라이언트 ID는 저장소에 넣지 않고 환경 변수로 받는다(README ‘Google 로그인 설정’).
// iOS는 역순 클라이언트 ID를 URL scheme으로 등록해야 Google 로그인에서 앱으로 돌아온다.
// SDK 플러그인은 scheme 없이 실행되면 멈추므로 iOS 클라이언트 ID가 있을 때만 넣는다(Android는 플러그인 없이 동작한다).
export default ({ config }: ConfigContext): ExpoConfig => {
  const iosClientId = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID;
  const suffix = '.apps.googleusercontent.com';
  const plugins = [...(config.plugins ?? [])];
  if (iosClientId?.endsWith(suffix)) {
    const iosUrlScheme = `com.googleusercontent.apps.${iosClientId.slice(0, -suffix.length)}`;
    plugins.push(['react-native-nitro-google-signin', { iosUrlScheme }]);
  }
  return { ...config, name: config.name ?? 'repick', slug: config.slug ?? 'repick', plugins };
};
