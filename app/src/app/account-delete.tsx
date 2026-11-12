import { getNetworkStateAsync } from 'expo-network';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { markAccountDeleted, useAccount } from '../account';
import { isOnline, session, store } from '../core/expo';
import type { LocalMaterial } from '../core/store';
import { Band, BottomSheet, Button } from '../design';
import { useFixture } from '../fixture';
import { Icon } from '../icons';
import { cardTitle } from '../materials';
import { colors, radius, screenTop, size, space, type } from '../ui';

type Sheet = 'confirm' | 'offline' | null;

/** A8 계정 삭제 안내 → A9 최종 확인 시트(오프라인이면 A11). 최종 확인 전에는 아무것도 지우지 않는다. */
export default function AccountDelete() {
  const account = useAccount();
  const pending = account?.accountId ? (account.pending[account.accountId] ?? 0) : 0;
  const fixture = useFixture();
  const [unsent, setUnsent] = useState<LocalMaterial[]>([]);
  const [sheet, setSheet] = useState<Sheet>(fixture?.deleteSheet ?? null);
  const insets = useSafeAreaInsets();

  useFocusEffect(
    useCallback(() => {
      const load = () => void store.pending().then(setUnsent);
      load();
      return store.subscribe(load);
    }, []),
  );

  async function next() {
    setSheet(isOnline(await getNetworkStateAsync()) ? 'confirm' : 'offline');
  }

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        {/* 시안 헤더 줄은 빈 Frame(116:1070, 높이 100) 때문에 높이가 100이다. */}
        <View style={styles.header}>
          <Pressable style={styles.back} onPress={() => router.back()} accessibilityRole="button" hitSlop={8}>
            <Icon name="back" color={colors.textPrimary} size={size.icon} />
            <Text style={[type.heading, styles.text]}>계정 삭제</Text>
          </Pressable>
        </View>

        <Text style={[type.heading, styles.text]}>삭제하면 지워지는 것</Text>
        <View style={styles.card}>
          <Text style={[type.body, styles.text]}>· 보관함의 자료·정리 내용·묶음</Text>
          <Text style={[type.body, styles.text]}>· 서버에 보관한 원본 사진</Text>
          <Text style={[type.body, styles.text]}>· 공유 중인 링크 · 바로 닫혀요</Text>
          {pending > 0 && <Text style={[type.body, styles.text]}>· 이 기기의 보내지 못한 자료 {pending}개</Text>}
        </View>

        <Text style={[type.heading, styles.text]}>그대로 남는 것</Text>
        <View style={styles.card}>
          <Text style={[type.body, styles.text]}>· 휴대폰 사진첩에 따로 저장한 사진</Text>
          <Text style={[type.body, styles.text]}>· 이 기기에 있는 다른 계정의 자료</Text>
        </View>

        {pending > 0 && (
          <>
            <Band
              tone="warn"
              title={`보내지 못한 자료 ${pending}개는 서버에 없어요`}
              body="삭제하면 되찾을 수 없어요. 필요하면 먼저 자료 상세의 ‘사진첩에 저장’으로 남겨 두세요."
            />
            {/* 지울 자료 제목(dev 그대로). 시안 프레임이 없어 다른 카드와 같은 모양으로 둔다. */}
            {unsent.length > 0 && (
              <View style={styles.card}>
                {unsent.map((item) => (
                  <Text key={item.id} style={[type.body, styles.text]} numberOfLines={1}>
                    · {cardTitle(item.preview, item.kind)}
                  </Text>
                ))}
              </View>
            )}
            <Button kind="text" label="보내지 못한 자료 보기" style={styles.textButton} onPress={() => router.push('/pending')} />
          </>
        )}
      </ScrollView>

      <View style={[styles.bottom, { paddingBottom: insets.bottom }]}>
        <Button kind="secondary" label="취소" style={styles.flex} onPress={() => router.back()} />
        <Button kind="danger" label="계속" style={styles.flex} onPress={() => void next()} />
      </View>

      <ConfirmSheet
        visible={sheet === 'confirm'}
        pending={pending}
        initialChecked={fixture?.deleteChecked ?? false}
        onClose={() => setSheet(null)}
      />
      <OfflineSheet visible={sheet === 'offline'} onClose={() => setSheet(null)} />
    </View>
  );
}

/** A9 최종 확인. 보내지 못한 자료가 있으면 함께 지워진다는 확인을 체크해야 삭제할 수 있다. */
function ConfirmSheet({
  visible,
  pending,
  initialChecked,
  onClose,
}: {
  visible: boolean;
  pending: number;
  initialChecked: boolean;
  onClose: () => void;
}) {
  const [checked, setChecked] = useState(initialChecked);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  const ready = (pending === 0 || checked) && !busy;

  const close = () => {
    setChecked(false);
    setFailed(null);
    onClose();
  };

  async function remove() {
    setBusy(true);
    setFailed(null);
    // 성공하면 세션 코어가 이 계정의 기기 자료를 지우고 로그아웃 상태로 바꿔 첫 화면(로그인)이 열린다.
    // 그 화면이 완료 띠를 보이도록 먼저 표시해 두고, 실패하면 거둔다.
    markAccountDeleted(true);
    const result = await session.deleteAccount();
    if (result === 'deleted') return;
    markAccountDeleted(false);
    setBusy(false);
    // 요청이 서버에 닿았는지 모른다. 다시 보내면 이미 삭제된 경우에도 삭제 완료로 끝난다.
    setFailed(
      result === 'offline'
        ? '연결이 끊겨 삭제됐는지 확인하지 못했어요. 연결을 확인하고 다시 시도해 주세요.'
        : '삭제하지 못했어요. 아무것도 지우지 않았어요. 잠시 후 다시 시도해 주세요.',
    );
  }

  return (
    <BottomSheet visible={visible} onClose={busy ? () => {} : close} title="계정을 삭제할까요?">
      <Text style={[type.caption, styles.muted]}>되돌릴 수 없어요. 로그인과 공유 링크를 바로 닫고, 끝나면 첫 화면으로 돌아가요.</Text>
      {pending > 0 && (
        <Pressable
          style={styles.check}
          onPress={() => setChecked((v) => !v)}
          disabled={busy}
          accessibilityRole="checkbox"
          accessibilityState={{ checked }}
        >
          <View style={[styles.box, checked ? styles.boxOn : styles.boxOff]}>
            {checked && <Icon name="check-16" color={colors.textOnAction} />}
          </View>
          <Text style={[type.body, styles.text, styles.flex]}>보내지 못한 자료 {pending}개도 함께 지워지는 것을 확인했어요</Text>
        </Pressable>
      )}
      {failed && (
        <Text style={[type.caption, styles.failed]} accessibilityLiveRegion="polite">
          {failed}
        </Text>
      )}
      <Button
        kind="danger"
        label={busy ? '삭제하는 중…' : '계정 삭제'}
        disabled={!ready}
        onPress={() => void remove()}
        accessibilityState={{ disabled: !ready }}
      />
      <Button kind="secondary" label="취소" disabled={busy} onPress={close} />
    </BottomSheet>
  );
}

/** A11 인터넷 연결이 없을 때: 시작하지 않는다. */
function OfflineSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title="인터넷에 연결되면 삭제할 수 있어요">
      <Text style={[type.caption, styles.muted]}>계정 삭제는 서버에서 처리해야 해요. 지금은 아무것도 지우지 않았어요.</Text>
      <Button kind="secondary" label="확인" onPress={onClose} />
    </BottomSheet>
  );
}

// Figma A8 116:1063, A9 116:1095, A11 116:1155
const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  content: { paddingHorizontal: space.s16, paddingBottom: space.s16, gap: space.s14 },
  header: { height: size.headerSpacer, flexDirection: 'row', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  textButton: { alignSelf: 'flex-start' },
  bottom: { flexDirection: 'row', gap: space.s10, paddingHorizontal: space.s16 },
  flex: { flex: 1 },
  check: { flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingVertical: space.s6 },
  box: { width: size.check, height: size.check, borderRadius: radius.badge, alignItems: 'center', justifyContent: 'center' },
  boxOn: { backgroundColor: colors.actionPrimary },
  boxOff: { backgroundColor: colors.bgPage, borderWidth: size.checkBorder, borderColor: colors.borderSubtle },
  failed: { color: colors.statusDangerText },
});
