import { Redirect, useLocalSearchParams, useNavigation } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { FRAMES } from '../../designFrames';
import { FixtureProvider } from '../../fixture';
import { colors, type } from '../../ui';

/**
 * 디자인 확인 화면(개발 빌드 전용). repick://design/50-438 처럼 Figma 프레임 ID(‘:’ 대신 ‘-’)로 연다.
 * 그 프레임 상태를 시안의 문구·데이터로 만든 고정 데이터와 실제 화면 컴포넌트로 그린다. scripts/figma-compare.sh가 쓴다.
 */
export default function DesignFrame() {
  const { frame } = useLocalSearchParams<{ frame: string }>();
  const navigation = useNavigation();
  // 링크마다 확인 화면이 새로 쌓인다. 아래 쌓인 화면(이전 프레임의 열린 시트 등)이 남지 않게 이 화면만 남긴다.
  useEffect(() => {
    const state = navigation.getState();
    if (state && state.routes.length > 1) {
      // 부분 상태로는 처리되지 않는다(‘RESET was not handled’). 지금 상태에서 이 화면만 남긴 완전한 상태로 바꾼다.
      navigation.reset({ ...state, index: 0, routes: [state.routes[state.index]] } as never);
    }
  }, [navigation, frame]);
  if (!__DEV__) return <Redirect href="/" />;
  const entry = FRAMES[frame.replace('-', ':')];
  if (!entry) {
    return (
      <View style={styles.missing}>
        <Text style={[type.body, { color: colors.textPrimary }]}>등록하지 않은 프레임이에요: {frame}</Text>
      </View>
    );
  }
  // 프레임을 바꿔 열 때 같은 화면도 새로 그린다(이전 프레임 상태·열린 시트가 남지 않게).
  return (
    <FixtureProvider key={frame} value={entry.fixture}>
      {entry.render()}
    </FixtureProvider>
  );
}

const styles = StyleSheet.create({
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.bgGround },
});
