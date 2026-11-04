import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import type { ComponentProps } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { colors } from '../ui';

type Option = { label: string; icon: ComponentProps<typeof Ionicons>['name']; onPress?: () => void };

// 사진 가져오기·촬영·링크는 자리만 둔다(#47).
const options: Option[] = [
  { label: '사진 가져오기', icon: 'images-outline' },
  { label: '촬영', icon: 'camera-outline' },
  { label: '링크', icon: 'link-outline' },
  { label: '텍스트', icon: 'document-text-outline', onPress: () => router.replace('/save-text') },
];

export default function SaveSheet() {
  return (
    <View style={styles.sheet}>
      <Text style={styles.title}>무엇을 저장할까요?</Text>
      <View style={styles.grid}>
        {options.map(({ label, icon, onPress }) => (
          <Pressable
            key={label}
            style={[styles.option, !onPress && styles.disabled]}
            disabled={!onPress}
            onPress={onPress}
            accessibilityRole="button"
            accessibilityState={{ disabled: !onPress }}
          >
            <Ionicons name={icon} size={26} color={colors.primary} />
            <Text style={styles.label}>{label}</Text>
            {!onPress && <Text style={styles.soon}>준비 중</Text>}
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: { padding: 20, gap: 16, backgroundColor: colors.background },
  title: { fontSize: 18, fontWeight: '700', color: colors.text },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  option: {
    width: '48%',
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 18,
    alignItems: 'center',
    gap: 6,
  },
  disabled: { opacity: 0.45 },
  label: { fontSize: 15, fontWeight: '600', color: colors.text },
  soon: { fontSize: 12, color: colors.muted },
});
