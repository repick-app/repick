import { useState } from 'react';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import type { NewMaterial } from './core/store';
import { Icon } from './icons';
import { colors, radius, size, space, type } from './ui';

/**
 * 기능 ‘어디서나 한마디 메모’(features.memoAnywhere): 저장하면서 왜 저장하는지 한마디를 덧붙이는 칸.
 * 링크 저장 화면(save-link.tsx)의 ‘메모 덧붙이기’와 같은 모양이다: 접힌 한 줄을 누르면 입력 칸이 열린다.
 */
export function MemoField({ value, onChange, disabled }: { value: string; onChange: (memo: string) => void; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.field}>
      <Pressable
        style={[styles.box, styles.row]}
        onPress={() => setOpen((o) => !o)}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
      >
        <Icon name="plus" color={colors.textSecondary} size={size.icon18} />
        <Text style={[type.body, styles.label]}>메모 덧붙이기 (선택)</Text>
      </Pressable>
      {open && (
        <TextInput
          style={[type.body, styles.box, styles.memo]}
          value={value}
          onChangeText={onChange}
          editable={!disabled}
          placeholder="왜 저장했는지 적어 두면 나중에 찾기 쉬워요"
          placeholderTextColor={colors.textMuted}
          multiline
          textAlignVertical="top"
          accessibilityLabel="메모"
        />
      )}
    </View>
  );
}

/** 메모를 붙인 저장 입력. 글 자료는 글 자체가 메모라 붙이지 않는다. */
export function withMemo(material: NewMaterial, memo: string): NewMaterial {
  const text = memo.trim();
  return text && material.kind !== 'text' ? { ...material, memo: text } : material;
}

const styles = StyleSheet.create({
  field: { gap: space.s8 },
  box: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.card,
    paddingHorizontal: space.s16,
    paddingVertical: space.s14,
    gap: space.s8,
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: space.s12 },
  label: { flex: 1, color: colors.textSecondary },
  memo: { minHeight: 80, color: colors.textPrimary },
});
