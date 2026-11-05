import Ionicons from '@expo/vector-icons/Ionicons';
import { Tabs, router } from 'expo-router';
import { type ComponentProps, createContext, useContext, useState } from 'react';
import { type ColorValue, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../../ui';

type IconName = ComponentProps<typeof Ionicons>['name'];

const tab = (title: string, icon: IconName) => ({
  title,
  tabBarIcon: ({ color, size }: { color: ColorValue; size: number }) => <Ionicons name={icon} color={color as string} size={size} />,
});

// 보관함 선택 모드처럼 화면 아래를 쓰는 동안 ‘+ 저장’을 숨긴다.
const HideSave = createContext<(hidden: boolean) => void>(() => {});
export const useHideSave = () => useContext(HideSave);

export default function TabsLayout() {
  const [saveHidden, setSaveHidden] = useState(false);
  return (
    <HideSave.Provider value={setSaveHidden}>
      <View style={styles.root}>
        <Tabs
          screenOptions={{
            headerShown: false,
            tabBarActiveTintColor: colors.primary,
            tabBarInactiveTintColor: colors.muted,
            sceneStyle: { backgroundColor: colors.background },
          }}
        >
          <Tabs.Screen name="index" options={tab('홈', 'home-outline')} />
          <Tabs.Screen name="library" options={tab('보관함', 'archive-outline')} />
          <Tabs.Screen name="collections" options={tab('묶음', 'albums-outline')} />
          <Tabs.Screen name="targets" options={tab('대상', 'radio-button-on-outline')} />
        </Tabs>
        {!saveHidden && (
          <Pressable
            style={styles.save}
            onPress={() => router.push('/save')}
            accessibilityRole="button"
            accessibilityLabel="저장"
          >
            <Text style={styles.saveText}>+ 저장</Text>
          </Pressable>
        )}
      </View>
    </HideSave.Provider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  save: {
    position: 'absolute',
    right: 16,
    bottom: 104,
    backgroundColor: colors.primary,
    borderRadius: 24,
    paddingHorizontal: 20,
    paddingVertical: 12,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 4 },
    elevation: 4,
  },
  saveText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
