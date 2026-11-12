import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { pickPhotos } from '../photos';
import { colors } from '../ui';

type Option = { label: string; icon: ComponentProps<typeof Ionicons>['name']; onPress: () => void };

const options: Option[] = [
  {
    label: '사진 가져오기',
    icon: 'images-outline',
    onPress: async () => {
      if (await pickPhotos()) router.replace('/save-photos');
    },
  },
  { label: '촬영', icon: 'camera-outline', onPress: () => router.replace('/camera') },
  { label: '링크', icon: 'link-outline', onPress: () => router.replace('/save-link') },
  { label: '텍스트', icon: 'document-text-outline', onPress: () => router.replace('/save-text') },
];

export default function SaveSheet() {
  return (
    <View style={styles.sheet}>
      <Text style={styles.title}>무엇을 저장할까요?</Text>
      <View style={styles.grid}>
        {options.map(({ label, icon, onPress }) => (
          <Pressable key={label} style={styles.option} onPress={onPress} accessibilityRole="button">
            <Ionicons name={icon} size={26} color={colors.actionPrimary} />
            <Text style={styles.label}>{label}</Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: 20, gap: 16, backgroundColor: colors.bgGround },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: {
    width: '48%',
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: 'center',
    gap: 6,
  },
  label: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
});
