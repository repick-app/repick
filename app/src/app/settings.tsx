import Ionicons from '@expo/vector-icons/Ionicons';
import { router, useFocusEffect } from 'expo-router';
import { type ComponentProps, useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LogoutSheet, OtherAccountBand, otherPending, providerLabel, useAccount } from '../account';
import { store } from '../core/expo';
import { colors } from '../ui';
import { useAuthState } from './_layout';

export default function Settings() {
  const [cellular, setCellular] = useState(true);
  const [logoutOpen, setLogoutOpen] = useState(false);
  const account = useAccount();
  // 계정 삭제는 서버에 요청해야 해서 로그인 상태에서만 보인다(재인증 필요면 다시 로그인한 뒤).
  const signedIn = useAuthState() === 'signed_in';

  useFocusEffect(
    useCallback(() => {
      void store.cellularUpload().then(setCellular);
    }, []),
  );

  const info = account?.accountId ? account.accounts[account.accountId] : undefined;
  const pendingCount = account?.accountId ? (account.pending[account.accountId] ?? 0) : 0;

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Pressable style={styles.header} onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
          <Ionicons name="chevron-back" size={24} color={colors.textPrimary} />
          <Text style={styles.title}>설정</Text>
        </Pressable>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>계정</Text>
          <Row
            icon="person-outline"
            tone="info"
            title={info?.label ?? '내 계정'}
            hint={info ? `${providerLabel(info.provider)}로 로그인됨` : undefined}
          />
        </View>

        <View style={styles.card}>
          <Text style={styles.cardLabel}>전송</Text>
          <Row
            icon="wifi"
            tone="info"
            title="모바일 데이터로도 원본 보내기"
            hint="기본은 켜짐 · 끄면 Wi-Fi에 연결됐을 때만 보내요"
            right={
              <Switch
                value={cellular}
                onValueChange={(value) => {
                  setCellular(value);
                  void store.setCellularUpload(value);
                }}
                accessibilityLabel="모바일 데이터로도 원본 보내기"
              />
            }
          />
          {pendingCount > 0 ? (
            <Row
              icon="time-outline"
              tone="warn"
              title={`보내지 못한 자료 ${pendingCount}개`}
              hint="이 기기에 보관 중 · 앱이 열려 있을 때 연결되면 보내요"
              onPress={() => router.push('/pending')}
            />
          ) : (
            <Row icon="time-outline" tone="neutral" title="보내지 못한 자료 없음" hint="이 계정의 자료는 모두 보냈어요" />
          )}
        </View>

        {account && <OtherAccountBand count={otherPending(account)} />}

        <View style={styles.card}>
          <Row
            icon="log-out-outline"
            tone="neutral"
            title="로그아웃"
            hint="이 기기에서만 로그아웃해요"
            onPress={() => setLogoutOpen(true)}
          />
          {signedIn && (
            <Row
              icon="trash-outline"
              tone="danger"
              title="계정 삭제"
              hint="보관함과 서버 원본을 모두 지워요"
              onPress={() => router.push('/account-delete')}
            />
          )}
        </View>
      </ScrollView>
      <LogoutSheet visible={logoutOpen} pending={pendingCount} onClose={() => setLogoutOpen(false)} />
    </SafeAreaView>
  );
}

const TONES = {
  info: { backgroundColor: colors.statusInfoBg, color: colors.actionPrimary },
  warn: { backgroundColor: colors.statusWarnBg, color: colors.statusWarnText },
  neutral: { backgroundColor: colors.statusNeutralBg, color: colors.statusNeutralText },
  danger: { backgroundColor: colors.statusDangerBg, color: colors.statusDangerText },
};

function Row({
  icon,
  tone,
  title,
  hint,
  right,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  tone: keyof typeof TONES;
  title: string;
  hint?: string;
  right?: React.ReactNode;
  onPress?: () => void;
}) {
  const body = (
    <>
      <View style={[styles.icon, { backgroundColor: TONES[tone].backgroundColor }]}>
        <Ionicons name={icon} size={20} color={TONES[tone].color} />
      </View>
      <View style={styles.rowText}>
        <Text style={styles.rowTitle}>{title}</Text>
        {hint && <Text style={styles.hint}>{hint}</Text>}
      </View>
      {right ?? (onPress && <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />)}
    </>
  );
  return onPress ? (
    <Pressable style={styles.row} onPress={onPress} accessibilityRole="button">
      {body}
    </Pressable>
  ) : (
    <View style={styles.row}>{body}</View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { padding: 16, gap: 14 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 20 },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: 14, padding: 14, gap: 8 },
  cardLabel: { fontSize: 13, fontWeight: '500', color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 6 },
  icon: { width: 40, height: 40, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  hint: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
});
