import { Tabs, router } from 'expo-router';
import { createContext, useContext, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { AutoFiler } from '../../autoFile';
import { features } from '../../features';
import { SaveButton, TabBar } from '../../tabBar';
import { colors } from '../../ui';

// 보관함 선택 모드처럼 화면 아래를 쓰는 동안 ‘+ 저장’을 숨긴다.
const HideSave = createContext<(hidden: boolean) => void>(() => {});
export const useHideSave = () => useContext(HideSave);

export default function TabsLayout() {
  const [saveHidden, setSaveHidden] = useState(false);
  return (
    <HideSave.Provider value={setSaveHidden}>
      <View style={styles.root}>
        <AutoFiler />
        <Tabs
          screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.bgGround } }}
          // 한 화면(features.oneScreen): 하단 탭을 그리지 않는다. 홈에서 다 하고, 다른 화면은 홈으로 돌아가는 줄을 둔다.
          tabBar={({ state, navigateToTab }) => features.oneScreen ? null : (
            <TabBar
              active={state.routes[state.index].name}
              onPress={(name) => {
                const route = state.routes.find((r) => r.name === name);
                if (route) navigateToTab(route.key);
              }}
            />
          )}
        >
          <Tabs.Screen name="index" options={{ title: '홈' }} />
          <Tabs.Screen name="library" options={{ title: '보관함' }} />
          <Tabs.Screen name="collections" options={{ title: '묶음' }} />
          <Tabs.Screen name="targets" options={{ title: '대상' }} />
          {/* 에이전트 탭은 features.agentStructure가 켜져 있을 때만 탭 바에 보인다(tabBar.tsx). */}
          <Tabs.Screen name="agent" options={{ title: '에이전트' }} />
        </Tabs>
        {/* 기능 나누기(features.separate): 저장은 홈의 ‘저장하는 방법’에서만 한다(다른 탭의 떠 있는 버튼을 뺀다). */}
        {!saveHidden && !(features.separate && features.homeGuide) && !features.oneScreen && <SaveButton onPress={() => router.push('/save')} />}
      </View>
    </HideSave.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
});
