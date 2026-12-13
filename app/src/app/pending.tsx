import { features } from '../features';
import { AgentEmpty } from '../agentWay';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { relativeDay } from '../core/days';
import { store } from '../core/expo';
import type { LocalMaterial } from '../core/store';
import { josa } from '../core/korean';
import { DeleteConfirm } from '../deletion';
import { Band, BottomSheet, Button, StatusBadge, type Tone } from '../design';
import { useFixture } from '../fixture';
import { Icon } from '../icons';
import { badgeFor } from '../materials';
import { colors, radius, screenTop, size, space, type } from '../ui';

const title = (item: LocalMaterial) => item.preview.split('\n')[0] || (item.kind === 'image' ? '사진' : '텍스트 메모');

/** 이 목록의 배지(B3 120:1104·B5 120:1211). 카드 배지와 달리 재시도 실패는 사유를 따로 보여 준다. */
function badge(item: LocalMaterial): { tone: Tone; label: string } {
  if (item.originalLost) return { tone: 'danger', label: badgeFor(item) };
  if (item.transferState === 'sending') return { tone: 'info', label: '보내는 중' };
  switch (item.waitReason) {
    case 'waiting_network':
      return { tone: 'neutral', label: '연결되면 보내요' };
    case 'waiting_wifi':
    case 'waiting_server_space':
      return { tone: 'warn', label: badgeFor(item) };
    case 'failed_retryable':
      return { tone: 'danger', label: '보내지 못했어요 · 다시 보내 주세요' };
    default:
      return { tone: 'neutral', label: badgeFor(item) };
  }
}

export default function Pending() {
  const insets = useSafeAreaInsets();
  const fixture = useFixture();
  const [items, setItems] = useState<LocalMaterial[]>(fixture?.pending ?? []);
  const [deleting, setDeleting] = useState<LocalMaterial | null>(
    fixture?.pending?.find((m) => m.id === fixture.pendingDelete) ?? null,
  );

  useFocusEffect(
    useCallback(() => {
      if (fixture) return;
      const load = () => void store.pending().then(setItems);
      load();
      return store.subscribe(load);
    }, [fixture]),
  );

  const noSpace = items.some((m) => m.waitReason === 'waiting_server_space');
  const wifi = items.some((m) => m.waitReason === 'waiting_wifi');
  const name = deleting ? title(deleting) : '';
  const remove = () => {
    if (deleting) void store.deletePending(deleting.id);
    setDeleting(null);
  };

  return (
    <View style={styles.screen}>
      <ScrollView contentContainerStyle={[styles.content, { paddingTop: screenTop(insets.top) }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} accessibilityRole="button" accessibilityLabel="뒤로" hitSlop={8} style={styles.back}>
            <Icon name="back" color={colors.textPrimary} />
            <Text style={[type.heading, styles.primary]} accessibilityRole="header">
              보내지 못한 자료
            </Text>
          </Pressable>
        </View>
        {noSpace ? (
          <Band
            tone="warn"
            title="서버 저장 공간이 부족해 지금은 보내지 못해요"
            body="새 자료는 이 기기에 보관해 두고, 공간이 생기면 이어서 보내요. 이미 보관함에 있는 자료는 그대로예요."
          />
        ) : (
          <Text style={[type.caption, styles.muted]}>앱을 열어 두면 연결됐을 때 이어서 보내요. 서버에 보낼 때까지 이 기기에만 있어요.</Text>
        )}
        {items.length === 0 ? (
          features.agentWay ? (
            <AgentEmpty text="보내지 못한 자료가 없어요. 맡기신 것은 모두 서버에 보내 두었어요." />
          ) : (
            <Text style={[type.body, styles.empty]}>모든 자료를 보냈어요.</Text>
          )
        ) : (
          <View style={styles.card}>
            {items.map((item) => {
              const b = badge(item);
              return (
                <View key={item.id} style={styles.row}>
                  <View style={styles.thumb} />
                  <View style={styles.body}>
                    <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
                      {title(item)}
                    </Text>
                    <Text style={[type.caption, styles.muted]}>{relativeDay(item.savedAt)}</Text>
                    <StatusBadge tone={b.tone} label={b.label} />
                  </View>
                  {item.transferState === 'device_saved' && (
                    <Pressable onPress={() => setDeleting(item)} accessibilityRole="button" accessibilityLabel="지우기" hitSlop={12}>
                      <Icon name="more-20" color={colors.textMuted} />
                    </Pressable>
                  )}
                </View>
              );
            })}
          </View>
        )}
        {wifi && <Text style={[type.caption, styles.muted]}>‘Wi-Fi 연결을 기다려요’는 설정에서 모바일 데이터 보내기를 끈 경우예요.</Text>}
      </ScrollView>
      {items.length > 0 && (
        <View style={[styles.bottom, { bottom: insets.bottom }]}>
          <Button label="지금 다시 보내기" onPress={() => void store.sendPending()} />
        </View>
      )}
      {/* B4 120:1209 */}
      <BottomSheet visible={deleting !== null} onClose={() => setDeleting(null)}>
        <DeleteConfirm
          title="이 자료를 지울까요?"
          body={`‘${name}’${josa(name, '은', '는')} 아직 서버에 보내지 않아서, 지우면 되찾을 수 없어요. 휴대폰 사진첩에 있는 사진은 그대로예요.`}
          label="지우기"
          onConfirm={remove}
          onCancel={() => setDeleting(null)}
        />
      </BottomSheet>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.bgGround },
  // 아래 고정 버튼에 가리지 않게 버튼 높이만큼 더 띄운다.
  content: { paddingHorizontal: space.s16, paddingBottom: size.button * 3, gap: space.s14 },
  header: { height: size.headerSpacer, flexDirection: 'row', alignItems: 'center' },
  back: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  empty: { color: colors.textMuted, textAlign: 'center', marginTop: size.emptyTop },
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s8 },
  thumb: { width: size.pendingThumb, height: size.pendingThumb, borderRadius: radius.thumb, backgroundColor: colors.bgWallpaper },
  body: { flex: 1, gap: space.s4 },
  bottom: { position: 'absolute', left: space.s16, right: space.s16 },
});
