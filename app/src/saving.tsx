import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { SaveError } from './core/store';
import { colors } from './ui';

/** 저장 실패를 화면 상태로 바꾼다. 휴대폰 공간 부족은 시트로, 나머지는 같은 화면의 ‘다시 저장 / 취소’로 알린다. */
export type Failure = 'device_full' | 'retry' | null;
export const failureOf = (e: unknown): Failure =>
  e instanceof SaveError && e.reason === 'device_full' ? 'device_full' : 'retry';

export function RetryBar({ onRetry, onCancel }: { onRetry: () => void; onCancel: () => void }) {
  return (
    <View style={styles.retry} accessibilityLiveRegion="polite">
      <Text style={styles.retryText}>기기에 저장하지 못했어요.</Text>
      <View style={styles.row}>
        <Pressable style={styles.secondary} onPress={onCancel} accessibilityRole="button">
          <Text style={styles.secondaryText}>취소</Text>
        </Pressable>
        <Pressable style={styles.primary} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.primaryText}>다시 저장</Text>
        </Pressable>
      </View>
    </View>
  );
}

export function DeviceFullSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <Text style={styles.title}>저장하지 못했어요</Text>
          <Text style={styles.body}>휴대폰 저장 공간이 부족해요. 공간을 비운 뒤 다시 저장해 주세요.</Text>
          <Pressable style={styles.primary} onPress={onClose} accessibilityRole="button">
            <Text style={styles.primaryText}>확인</Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  retry: { backgroundColor: colors.statusWarnBg, borderRadius: 12, padding: 14, gap: 10 },
  retryText: { fontSize: 14, color: colors.textPrimary },
  row: { flexDirection: 'row', gap: 10 },
  primary: { flex: 1, backgroundColor: colors.actionPrimary, borderRadius: 12, paddingVertical: 13, alignItems: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '600' },
  secondary: {
    flex: 1,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryText: { color: colors.textPrimary, fontSize: 15, fontWeight: '600' },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.35)' },
  sheet: { backgroundColor: colors.bgGround, padding: 20, gap: 12, borderTopLeftRadius: 16, borderTopRightRadius: 16 },
  title: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  body: { fontSize: 15, color: colors.textMuted, lineHeight: 22 },
});
