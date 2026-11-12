import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { type ComponentProps, useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { store } from './core/expo';
import type { Detail, Organization } from './core/store';
import { pickPhotos } from './photos';
import { colors } from './ui';

type Item = Organization['items'][number];
type Loaded = Exclude<Detail, { source: 'unavailable' }>;

/** 단서 더하기를 열 수 있는 항목: 아직 알아보지 못했거나 후보만 있는 항목 */
export const enrichable = (item: Item) => item.status === 'undeterminable' || item.status === 'candidate';

const itemName = (item: { name?: { value: string } | null }) => item.name?.value || '이 대상';

function Option({
  icon,
  title,
  body,
  onPress,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  body: string;
  onPress: () => void;
}) {
  return (
    <Pressable style={styles.option} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      <View style={styles.optionIcon}>
        <Ionicons name={icon} size={22} color={colors.actionPrimary} />
      </View>
      <View style={styles.grow}>
        <Text style={styles.optionTitle}>{title}</Text>
        <Text style={styles.optionBody}>{body}</Text>
      </View>
      <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
    </Pressable>
  );
}

/**
 * 단서 더하기(Figma S1): 새로 찍기·사진 가져오기는 보완 사진으로 저장하고(별도 자료), 아는 내용 적기는 그 항목의 사용자 단서가 된다.
 * 사진을 저장하면 이 자료 상세로 돌아와 ‘새 사진으로 알아보는 중’을 본다.
 */
export function EnrichSheet({
  materialId,
  item,
  onClose,
  onAdded,
}: {
  materialId: string;
  item: Item | null;
  onClose: () => void;
  onAdded: () => void;
}) {
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const close = () => {
    setWriting(false);
    setText('');
    setFailed(false);
    onClose();
  };
  if (!item) return null;
  const params = { supplementFor: item.id, label: itemName(item) };

  async function add() {
    setBusy(true);
    setFailed(false);
    try {
      await store.addClue(materialId, item!.id, text.trim());
      close();
      onAdded();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal visible transparent animationType="slide" onRequestClose={close}>
      <KeyboardAvoidingView style={styles.backdrop} behavior="padding">
        <View style={styles.sheet}>
          <View style={styles.handle} />
          <Text style={styles.title}>‘{itemName(item)}’를 알아볼 단서 더하기</Text>
          {writing ? (
            <>
              <Text style={styles.body}>이름·모델·지점처럼 아는 내용을 적어요. 단서로만 쓰고 바로 확정하지 않아요.</Text>
              <TextInput
                style={styles.input}
                value={text}
                onChangeText={setText}
                autoFocus
                multiline
                maxLength={500}
                placeholder="예: 샤토 벨몽 2015, 보르도 레드"
                accessibilityLabel="아는 내용"
              />
              {failed && <Text style={styles.failed}>더하지 못했어요. 적은 내용은 그대로예요. 연결을 확인하고 다시 시도해 주세요.</Text>}
              <Pressable
                style={[styles.primary, (busy || !text.trim()) && styles.disabled]}
                disabled={busy || !text.trim()}
                onPress={add}
                accessibilityRole="button"
              >
                <Text style={styles.primaryText}>단서로 더하고 알아보기</Text>
              </Pressable>
            </>
          ) : (
            <>
              <Text style={styles.body}>새 사진은 보관함에 별도 자료로 남고, 이 항목을 알아보는 데 써요. 원래 사진은 바뀌지 않아요.</Text>
              <Option
                icon="camera-outline"
                title="라벨·포장 새로 찍기"
                body="찍어서 저장하면 바로 알아보기를 시작해요"
                onPress={() => {
                  close();
                  router.push({ pathname: '/camera', params });
                }}
              />
              <Option
                icon="image-outline"
                title="사진 가져오기"
                body="이미 찍어 둔 사진·캡처에서 골라요"
                onPress={async () => {
                  close();
                  if (await pickPhotos()) router.push({ pathname: '/save-photos', params });
                }}
              />
              <Option
                icon="reorder-three-outline"
                title="아는 내용 적기"
                body="이름·메모를 단서로 더해요 · 바로 확정하지 않아요"
                onPress={() => setWriting(true)}
              />
            </>
          )}
          <Pressable style={styles.secondary} onPress={close} disabled={busy} accessibilityRole="button">
            <Text style={styles.secondaryText}>취소</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/**
 * 단서 보완 상태 띠(Figma S3·S5·S6). 보완 사진을 보내는 중이거나 보완 작업이 진행 중이면 정보 톤,
 * 보완 처리 실패는 문제 톤(‘다시 시도’), 보완이 끝났는데도 정하지 못했으면 정보 톤(‘다른 단서 보완’)이다.
 * 띠가 있으면(null이 아니면) 화면은 일반 처리 상태 표시 대신 이 띠를 보인다.
 */
export function enrichBand(
  detail: Loaded,
  { onRetry, onEnrich, retryFailed }: { onRetry: () => void; onEnrich: (item: Item) => void; retryFailed: boolean },
) {
  const items = detail.snapshot.organization?.items ?? [];
  const pending = detail.pendingSupplements ?? [];
  const item = items.find((i) => i.id === (detail.enrichItemId ?? pending[0]));
  if (!item) return null;
  const byPhoto = pending.includes(item.id) || (detail.supplements ?? []).some((s) => s.itemId === item.id);
  if (pending.length > 0 || detail.processing === 'processing' || detail.processing === 'waiting_budget') {
    return (
      <View style={styles.info} accessibilityLiveRegion="polite">
        <Text style={styles.infoTitle}>{byPhoto ? '새 사진으로 알아보는 중이에요' : '더한 단서로 알아보는 중이에요'}</Text>
        <Text style={styles.infoBody}>
          {pending.length > 0
            ? '새 사진을 보내는 중이에요. 보내면 바로 알아보기를 시작해요. 지금 내용은 그대로예요.'
            : `${byPhoto ? '새 사진은 보관함에 저장됐어요. ' : ''}끝날 때까지 지금 내용은 그대로이고, 다른 화면으로 이동해도 돼요.`}
        </Text>
      </View>
    );
  }
  if (detail.processing === 'problem') {
    return (
      <View style={styles.problem} accessibilityLiveRegion="polite">
        <Text style={styles.problemTitle}>이 항목을 알아보다 처리가 멈췄어요</Text>
        <Text style={styles.problemBody}>
          {byPhoto ? '새 사진은 보관함에 저장됐어요. ' : ''}지금 내용은 그대로예요. 홈 ‘확인할 내용’의 처리 문제에서도 찾을 수 있어요.
        </Text>
        <Pressable style={styles.inlinePrimary} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.primaryText}>다시 시도</Text>
        </Pressable>
        {retryFailed && <Text style={styles.problemBody}>다시 시도하지 못했어요. 연결을 확인해 주세요.</Text>}
      </View>
    );
  }
  if (detail.processing === 'done' && enrichable(item)) {
    return (
      <View style={styles.info} accessibilityLiveRegion="polite">
        <Text style={styles.infoTitle}>
          {byPhoto ? '새 사진으로도' : '더한 단서로도'} ‘{itemName(item)}’를 정하지 못했어요
        </Text>
        <Text style={styles.infoBody}>분석은 정상적으로 끝났어요. 더한 단서와 사진은 그대로 보관돼요.</Text>
        <Pressable style={styles.inlinePrimary} onPress={() => onEnrich(item)} accessibilityRole="button">
          <Text style={styles.primaryText}>다른 단서 보완</Text>
        </Pressable>
      </View>
    );
  }
  return null;
}

const openMaterial = (id: string) => router.push({ pathname: '/material/[id]', params: { id } });

/**
 * 보완 사진과 원래 자료가 서로를 가리키는 카드(Figma S3·S7). 보완 사진은 묶음·공유에 자동으로 들어가지 않는다.
 */
export function SupplementCards({ detail }: { detail: Loaded }) {
  const supplements = detail.supplements ?? [];
  const of = detail.supplementFor;
  return (
    <>
      {of && (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>이 사진을 단서로 쓴 자료</Text>
          <Pressable style={styles.cardRow} onPress={() => openMaterial(of.materialId)} accessibilityRole="button">
            <View style={styles.grow}>
              <Text style={styles.cardTitle}>{of.title ?? '원래 자료'}</Text>
              <Text style={styles.cardBody}>‘{of.itemName ?? '이름 없는 항목'}’ 항목을 알아보는 데 썼어요</Text>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
          </Pressable>
          <Text style={styles.cardBody}>묶음·공유에는 자동으로 들어가지 않아요. 원래 자료의 사진은 바뀌지 않아요.</Text>
        </View>
      )}
      {supplements.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.cardLabel}>보완에 쓴 사진</Text>
          {supplements.map((s) => (
            <Pressable key={s.materialId} style={styles.cardRow} onPress={() => openMaterial(s.materialId)} accessibilityRole="button">
              <View style={styles.grow}>
                <Text style={styles.cardTitle}>{s.title ?? '보완 사진'}</Text>
                <Text style={styles.cardBody}>‘{s.itemName ?? '이름 없는 항목'}’ 보완 · 보관함의 별도 자료</Text>
              </View>
              <Ionicons name="chevron-forward" size={20} color={colors.textMuted} />
            </Pressable>
          ))}
        </View>
      )}
    </>
  );
}

/**
 * 사진별 위치 사용(Figma S8·S9). 켜면 ‘위치 포함해 다시 분석’을 안내하고,
 * 끌 때는 ‘위치만 빼기 / 빼고 위치 없이 다시 분석 / 취소’를 고른다.
 */
export function PhotoLocation({ id, enabled, onChanged }: { id: string; enabled: boolean; onChanged: () => void }) {
  const [asking, setAsking] = useState(false);
  const [offered, setOffered] = useState(false);
  const [busy, setBusy] = useState(false);

  async function change(on: boolean, reanalyze: boolean) {
    setBusy(true);
    try {
      await store.setLocation(id, on, reanalyze);
      setAsking(false);
      setOffered(on);
      onChanged();
    } catch {
      Alert.alert('위치 사용을 바꾸지 못했어요', '지금 상태는 그대로예요. 연결을 확인하고 다시 시도해 주세요.');
    } finally {
      setBusy(false);
    }
  }

  async function reanalyze() {
    try {
      await store.reanalyze(id);
      setOffered(false);
      onChanged();
    } catch {
      Alert.alert('재분석을 시작하지 못했어요', '정리 중이면 끝난 뒤에 다시 시도해 주세요. 연결도 확인해 주세요.');
    }
  }

  return (
    <View style={styles.card}>
      <View style={styles.cardRow}>
        <View style={styles.grow}>
          <Text style={styles.cardTitle}>이 사진의 촬영 위치를 단서로 쓰기</Text>
          <Text style={styles.cardBody}>{enabled ? '켜짐 · 이 사진에만 적용돼요' : '꺼짐 · 켜면 다음 분석부터 써요'}</Text>
        </View>
        <Switch
          value={enabled}
          disabled={busy}
          onValueChange={(on) => (on ? void change(true, false) : setAsking(true))}
          accessibilityLabel="이 사진의 촬영 위치를 단서로 쓰기"
        />
      </View>
      {offered && enabled && (
        <Pressable onPress={reanalyze} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.link}>위치 포함해 다시 분석</Text>
        </Pressable>
      )}
      <Modal visible={asking} transparent animationType="slide" onRequestClose={() => setAsking(false)}>
        <View style={styles.backdrop}>
          <View style={styles.sheet}>
            <View style={styles.handle} />
            <Text style={styles.title}>이 사진의 위치를 단서에서 뺄까요?</Text>
            <Text style={styles.body}>
              앞으로의 분석에서 이 위치를 쓰지 않아요. 이미 정리된 내용과 연결은 그대로예요. 적용 전이던 위치 기반 제안은 거둬요.
            </Text>
            <Option icon="location-outline" title="위치만 빼기" body="지금 내용은 그대로 두고 앞으로만 빼요" onPress={() => void change(false, false)} />
            <Option
              icon="refresh"
              title="빼고 위치 없이 다시 분석"
              body="내가 고친 내용은 덮지 않고 바뀐 점을 제안으로 보여줘요"
              onPress={() => void change(false, true)}
            />
            <Pressable style={styles.secondary} onPress={() => setAsking(false)} disabled={busy} accessibilityRole="button">
              <Text style={styles.secondaryText}>취소</Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  grow: { flex: 1, gap: 2 },
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.bgPage,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 8,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary, marginTop: 8 },
  body: { fontSize: 12, color: colors.textMuted, lineHeight: 17, marginBottom: 4 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 4, paddingVertical: 12 },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  optionBody: { fontSize: 12, color: colors.textMuted },
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    fontSize: 15,
    color: colors.textPrimary,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  failed: { fontSize: 12, color: colors.statusDangerText },
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  inlinePrimary: {
    alignSelf: 'flex-start',
    backgroundColor: colors.actionPrimary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginTop: 4,
  },
  primaryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '500' },
  disabled: { opacity: 0.5 },
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  secondaryText: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
  info: { backgroundColor: colors.statusInfoBg, borderRadius: 14, padding: 14, gap: 6 },
  infoTitle: { fontSize: 15, fontWeight: '500', color: colors.actionPrimary },
  infoBody: { fontSize: 12, color: colors.actionPrimary, lineHeight: 17 },
  problem: { backgroundColor: colors.statusDangerBg, borderRadius: 14, padding: 14, gap: 6 },
  problemTitle: { fontSize: 15, fontWeight: '500', color: colors.statusDangerText },
  problemBody: { fontSize: 12, color: colors.statusDangerText, lineHeight: 17 },
  card: { backgroundColor: colors.bgPage, borderColor: colors.borderSubtle, borderWidth: 1, borderRadius: 14, padding: 14, gap: 8 },
  cardLabel: { fontSize: 13, color: colors.textMuted },
  cardRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  cardTitle: { fontSize: 15, fontWeight: '500', color: colors.textPrimary },
  cardBody: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  link: { fontSize: 14, fontWeight: '600', color: colors.actionPrimary },
});
