import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { SaveError } from './core/store';
import { BottomSheet, Button } from './design';
import { Icon, type IconName } from './icons';
import { colors, radius, screenTop, size, space, type } from './ui';

/** 저장 실패를 화면 상태로 바꾼다. 휴대폰 공간 부족은 시트로, 나머지는 같은 화면의 실패 띠와 ‘다시 저장’으로 알린다. */
export type Failure = 'device_full' | 'retry' | null;
export const failureOf = (e: unknown): Failure =>
  e instanceof SaveError && e.reason === 'device_full' ? 'device_full' : 'retry';

/** 저장 입력 화면 틀(I1·I2·I3, 32:176): 위 56·아래 24·좌우 16, 간격 12. 헤더는 back 24 + 제목(Heading). */
export function SaveScreen({ title, children, footer }: { title: string; children: ReactNode; footer: ReactNode }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[styles.screen, { paddingTop: screenTop(insets.top) }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="취소" hitSlop={8}>
          <Icon name="back" color={colors.textPrimary} />
        </Pressable>
        <Text style={[type.heading, styles.headerTitle]} accessibilityRole="header">
          {title}
        </Text>
      </View>
      {children}
      <View style={styles.grow} />
      {footer}
    </View>
  );
}

/** 아래 버튼 줄(88:945): Secondary + Primary, 간격 8, 둘 다 늘어난다. */
export function SaveButtons({
  label,
  onSave,
  disabled,
  cancelLabel = '취소',
  onCancel = () => router.back(),
}: {
  label: string;
  onSave: () => void;
  disabled?: boolean;
  cancelLabel?: string;
  onCancel?: () => void;
}) {
  return (
    <View style={styles.buttons}>
      <Button kind="secondary" label={cancelLabel} onPress={onCancel} style={styles.grow} />
      <Button label={label} onPress={onSave} disabled={disabled} accessibilityState={{ disabled }} style={styles.grow} />
    </View>
  );
}

/** 원본 저장 실패 띠(C 32:176): status/danger-bg p14 r12, alert 20 + 제목·설명(간격 4, danger-text). */
export function FailureBand({ body }: { body: string }) {
  return (
    <View style={styles.failure} accessibilityLiveRegion="polite">
      <Icon name="alert" color={colors.statusDangerText} size={size.iconSmall} />
      <View style={styles.failureText}>
        <Text style={[type.bodyStrong, styles.danger]}>저장하지 못했어요</Text>
        <Text style={[type.caption, styles.danger]}>{body}</Text>
      </View>
    </View>
  );
}

/** 보완 사진 저장 실패(시안 없음, G6 보완 사진 화면이 쓴다): ‘기기에 저장하지 못했어요.’ + 취소 / 다시 저장 */
export function RetryBar({ onRetry, onCancel }: { onRetry: () => void; onCancel: () => void }) {
  return (
    <View style={styles.retry} accessibilityLiveRegion="polite">
      <Text style={[type.body, styles.primary]}>기기에 저장하지 못했어요.</Text>
      <SaveButtons label="다시 저장" onSave={onRetry} onCancel={onCancel} />
    </View>
  );
}

/** 시트의 선택 줄(32:134·88:1044·89:946): 44 상자 + 22 아이콘, 제목·설명, chev 20 */
/** name: 접근성 이름(시안 문구 이전 이름). 없으면 제목 */
export function OptionRow(props: { icon: IconName; title: string; name?: string; body: string; onPress: () => void }) {
  const { icon, title, name, body, onPress } = props;
  return (
    <Pressable style={styles.option} onPress={onPress} accessibilityRole="button" accessibilityLabel={name ?? title}>
      <View style={styles.optionIcon}>
        <Icon name={icon} color={colors.actionPrimary} size={size.icon22} />
      </View>
      <View style={styles.optionText}>
        <Text style={[type.bodyStrong, styles.primary]}>{title}</Text>
        <Text style={[type.caption, styles.muted]}>{body}</Text>
      </View>
      <Icon name="chev" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

/** 휴대폰 공간 부족(B6 121:1061). 시안의 ‘다시 저장’은 새 동작이라 두지 않고 ‘확인’(닫기)을 둔다. */
export function DeviceFullSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose}>
      <Text style={[type.heading, styles.danger]} accessibilityRole="header">
        저장하지 못했어요
      </Text>
      <Text style={[type.caption, styles.muted]}>휴대폰 저장 공간이 부족해요. 공간을 비운 뒤 다시 저장해 주세요.</Text>
      <Button label="확인" onPress={onClose} />
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.bgGround,
    paddingHorizontal: space.s16,
    paddingBottom: space.s24,
    gap: space.s12,
  },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  headerTitle: { flex: 1, color: colors.textPrimary },
  grow: { flex: 1 },
  buttons: { flexDirection: 'row', gap: space.s8 },
  failure: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s8,
    padding: space.s14,
    borderRadius: radius.control,
    backgroundColor: colors.statusDangerBg,
  },
  failureText: { flex: 1, gap: space.s4 },
  retry: { backgroundColor: colors.statusWarnBg, borderRadius: radius.control, padding: space.s14, gap: space.s10 },
  danger: { color: colors.statusDangerText },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s14,
    paddingHorizontal: space.s4,
    paddingVertical: space.s12,
  },
  optionIcon: {
    width: size.optionIcon,
    height: size.optionIcon,
    borderRadius: radius.control,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionText: { flex: 1, gap: space.s2 },
});
