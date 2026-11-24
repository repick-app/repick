import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LogoutSheet, OtherAccountBand, otherPending, providerLabel, useAccount } from '../account';
import { store } from '../core/expo';
import { Toggle } from '../design';
import { features } from '../features';
import { useFixture } from '../fixture';
import { Icon, type IconName } from '../icons';
import { colors, radius, screenTop, size, space, type } from '../ui';
import { useAuthState } from './_layout';

export default function Settings() {
  const fixture = useFixture();
  const [cellular, setCellular] = useState(fixture?.cellular ?? true);
  const [logoutOpen, setLogoutOpen] = useState(fixture?.logoutOpen ?? false);
  const insets = useSafeAreaInsets();
  const account = useAccount();
  // 계정 삭제는 서버에 요청해야 해서 로그인 상태에서만 보인다(재인증 필요면 다시 로그인한 뒤).
  const signedIn = useAuthState() === 'signed_in';

  useFocusEffect(
    useCallback(() => {
      if (fixture?.cellular === undefined) void store.cellularUpload().then(setCellular);
    }, [fixture?.cellular]),
  );

  const info = account?.accountId ? account.accounts[account.accountId] : undefined;
  const pendingCount = account?.accountId ? (account.pending[account.accountId] ?? 0) : 0;

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        {/* 시안 헤더 줄은 빈 Frame(115:981, 높이 100) 때문에 높이가 100이다. */}
        <View style={styles.header}>
          <Pressable style={styles.back} onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
            <Text style={[type.heading, styles.title]}>설정</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <Text style={[type.label, styles.cardLabel]}>계정</Text>
          <Row
            icon="account"
            tone="info"
            title={info?.label ?? '내 계정'}
            hint={info ? `${providerLabel(info.provider)}로 로그인됨` : undefined}
          />
        </View>

        <View style={styles.card}>
          <Text style={[type.label, styles.cardLabel]}>전송</Text>
          <Row
            icon="wifi"
            tone="info"
            title="모바일 데이터로도 원본 보내기"
            hint="기본은 켜짐 · 끄면 Wi-Fi에 연결됐을 때만 보내요"
            right={
              <Toggle
                value={cellular}
                onValueChange={(value) => {
                  setCellular(value);
                  void store.setCellularUpload(value);
                }}
                label="모바일 데이터로도 원본 보내기"
              />
            }
          />
          {pendingCount > 0 ? (
            <Row
              icon="clock"
              tone="warn"
              title={`보내지 못한 자료 ${pendingCount}개`}
              hint="이 기기에 보관 중 · 앱이 열려 있을 때 연결되면 보내요"
              onPress={() => router.push('/pending')}
            />
          ) : (
            <Row icon="clock" tone="neutral" title="보내지 못한 자료 없음" hint="이 계정의 자료는 모두 보냈어요" />
          )}
        </View>

        {/* 에이전트 한마디(features.agentBrief): 내 정리 기준은 홈의 에이전트 화면에서 연다(같은 길을 두 곳에 두지 않는다). */}
        {features.myRules && !features.agentBrief && signedIn && (
          <View style={styles.card}>
            <Text style={[type.label, styles.cardLabel]}>정리</Text>
            <Row
              icon="spark"
              tone="info"
              title="내 정리 기준"
              hint="AI가 정리할 때 따를 기준을 내 말로 적어요"
              onPress={() => router.push('/agent-rules')}
            />
          </View>
        )}

        {account && <OtherAccountBand count={otherPending(account)} />}

        <View style={styles.card}>
          <Row
            icon="logout"
            tone="neutral"
            title="로그아웃"
            hint="이 기기에서만 로그아웃해요"
            onPress={() => setLogoutOpen(true)}
          />
          {signedIn && (
            <Row
              icon="trash"
              tone="danger"
              title="계정 삭제"
              hint="보관함과 서버 원본을 모두 지워요"
              onPress={() => router.push('/account-delete')}
            />
          )}
        </View>
      </ScrollView>
      <LogoutSheet visible={logoutOpen} pending={pendingCount} onClose={() => setLogoutOpen(false)} />
    </View>
  );
}

const TONES = {
  info: { backgroundColor: colors.statusInfoBg, color: colors.statusInfoText },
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
  icon: IconName;
  tone: keyof typeof TONES;
  title: string;
  hint?: string;
  right?: React.ReactNode;
  onPress?: () => void;
}) {
  const body = (
    <>
      <View style={[styles.icon, { backgroundColor: TONES[tone].backgroundColor }]}>
        <Icon name={icon} color={TONES[tone].color} size={size.iconSmall} />
      </View>
      <View style={styles.rowText}>
        <Text style={[type.bodyStrong, styles.rowTitle]}>{title}</Text>
        {hint && <Text style={[type.caption, styles.hint]}>{hint}</Text>}
      </View>
      {right ?? (onPress && <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />)}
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

// Figma A2 115:974, A3 115:1038, A7 116:1018
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s16, gap: space.s14 },
  header: { height: size.headerSpacer, flexDirection: 'row', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  title: { color: colors.textPrimary },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  cardLabel: { color: colors.textMuted },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s6 },
  icon: { width: size.rowIcon, height: size.rowIcon, borderRadius: radius.control, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, gap: space.s2 },
  rowTitle: { color: colors.textPrimary },
  hint: { color: colors.textMuted },
});
