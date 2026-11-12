import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { Alert, KeyboardAvoidingView, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { store } from './core/expo';
import type { Detail, Organization } from './core/store';
import { Band, BottomSheet, Button, Toggle } from './design';
import { useFixture } from './fixture';
import { Icon, type IconName } from './icons';
import { pickPhotos } from './photos';
import { colors, radius, size, space, type } from './ui';

type Item = Organization['items'][number];
type Loaded = Exclude<Detail, { source: 'unavailable' }>;

/** 단서 더하기를 열 수 있는 항목: 아직 알아보지 못했거나 후보만 있는 항목 */
export const enrichable = (item: Item) => item.status === 'undeterminable' || item.status === 'candidate';

const itemName = (item: { name?: { value: string } | null }) => item.name?.value || '이 대상';

/** 시트의 고르기 줄(S1 108:961): 44 상자 속 22 아이콘, 제목·설명, 오른쪽 chev */
function Option({ icon, title, body, onPress }: { icon: IconName; title: string; body: string; onPress: () => void }) {
  return (
    <Pressable style={styles.option} onPress={onPress} accessibilityRole="button" accessibilityLabel={title}>
      <View style={styles.optionIcon}>
        <Icon name={icon} color={colors.actionPrimary} size={size.icon22} />
      </View>
      <View style={styles.grow}>
        <Text style={[type.bodyStrong, styles.text]}>{title}</Text>
        <Text style={[type.caption, styles.muted]}>{body}</Text>
      </View>
      <Icon name="chev" color={colors.textMuted} size={size.iconSmall} />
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
    <BottomSheet
      visible
      onClose={close}
      dense
      title={`‘${itemName(item)}’를 알아볼 단서 더하기`}
      subtitle={
        writing
          ? '이름·모델·지점처럼 아는 내용을 적어요. 단서로만 쓰고 바로 확정하지 않아요.'
          : '새 사진은 보관함에 별도 자료로 남고, 이 항목을 알아보는 데 써요. 원래 사진은 바뀌지 않아요.'
      }
    >
      <KeyboardAvoidingView style={styles.sheetBody} behavior="padding">
        {writing ? (
          <>
            <TextInput
              style={[type.body, styles.input]}
              value={text}
              onChangeText={setText}
              autoFocus
              multiline
              maxLength={500}
              placeholder="예: 샤토 벨몽 2015, 보르도 레드"
              accessibilityLabel="아는 내용"
            />
            {failed && (
              <Text style={[type.caption, styles.danger]}>
                더하지 못했어요. 적은 내용은 그대로예요. 연결을 확인하고 다시 시도해 주세요.
              </Text>
            )}
            <Button label="단서로 더하고 알아보기" disabled={busy || !text.trim()} onPress={add} />
          </>
        ) : (
          <>
            <Option
              icon="camera"
              title="라벨·포장 새로 찍기"
              body="찍어서 저장하면 바로 알아보기를 시작해요"
              onPress={() => {
                close();
                router.push({ pathname: '/camera', params });
              }}
            />
            <Option
              icon="image"
              title="사진 가져오기"
              body="이미 찍어 둔 사진·캡처에서 골라요"
              onPress={async () => {
                close();
                if (await pickPhotos()) router.push({ pathname: '/save-photos', params });
              }}
            />
            <Option
              icon="text"
              title="아는 내용 적기"
              body="이름·메모를 단서로 더해요 · 바로 확정하지 않아요"
              onPress={() => setWriting(true)}
            />
          </>
        )}
        <Button kind="secondary" label="취소" onPress={close} disabled={busy} />
      </KeyboardAvoidingView>
    </BottomSheet>
  );
}

/**
 * 단서 보완 상태 띠(Figma S3·S5·S6). 보완 사진을 보내는 중이거나 보완 작업이 진행 중이면 정보 톤,
 * 보완 처리 실패는 문제 톤(‘다시 시도’), 보완이 끝났는데도 정하지 못했으면 정보 톤(‘다른 단서 보완’)이다.
 * 띠가 있으면(null이 아니면) 화면은 일반 처리 상태 표시 대신 이 띠를 보인다.
 * action은 화면 아래 버튼 줄 오른쪽 절반에 놓는다(S5 109:979·S6 109:1019).
 */
export function enrichBand(
  detail: Loaded,
  { onRetry, onEnrich, retryFailed }: { onRetry: () => void; onEnrich: (item: Item) => void; retryFailed: boolean },
): { band: ReactNode; action?: { label: string; onPress: () => void } } | null {
  const items = detail.snapshot.organization?.items ?? [];
  const pending = detail.pendingSupplements ?? [];
  const item = items.find((i) => i.id === (detail.enrichItemId ?? pending[0]));
  if (!item) return null;
  const byPhoto = pending.includes(item.id) || (detail.supplements ?? []).some((s) => s.itemId === item.id);
  if (pending.length > 0 || detail.processing === 'processing' || detail.processing === 'waiting_budget') {
    return {
      band: (
        <Band
          tone="info"
          medium
          toneBody
          title={byPhoto ? '새 사진으로 알아보는 중이에요' : '더한 단서로 알아보는 중이에요'}
          body={
            pending.length > 0
              ? '새 사진을 보내는 중이에요. 보내면 바로 알아보기를 시작해요. 지금 내용은 그대로예요.'
              : `${byPhoto ? '새 사진은 보관함에 저장됐어요. ' : ''}끝날 때까지 지금 내용은 그대로이고, 다른 화면으로 이동해도 돼요.`
          }
        />
      ),
    };
  }
  if (detail.processing === 'problem') {
    return {
      band: (
        <Band
          tone="danger"
          medium
          toneBody
          title="이 항목을 알아보다 처리가 멈췄어요"
          body={`${byPhoto ? '새 사진은 보관함에 저장됐어요. ' : ''}지금 내용은 그대로예요. 홈 ‘확인할 내용’의 처리 문제에서도 찾을 수 있어요.`}
        >
          {retryFailed && (
            <Text style={[type.caption, styles.danger]}>다시 시도하지 못했어요. 연결을 확인해 주세요.</Text>
          )}
        </Band>
      ),
      action: { label: '다시 시도', onPress: onRetry },
    };
  }
  if (detail.processing === 'done' && enrichable(item)) {
    const kind = item.classifications.find((c) => c.key === 'kind')?.value;
    return {
      band: (
        // 보이는 글은 시안 문구, 읽어 주는 이름은 기존 문구다(Band는 라벨을 받지 않는다).
        <View
          accessible
          accessibilityLabel={`${byPhoto ? '새 사진으로도' : '더한 단서로도'} ‘${itemName(item)}’를 정하지 못했어요. 분석은 정상적으로 끝났어요. 더한 단서와 사진은 그대로 보관돼요.`}
        >
          <Band
            tone="info"
            medium
            toneBody
            title={`${byPhoto ? '새 사진으로도' : '더한 단서로도'} ${kind ? `어떤 ${kind}인지` : `‘${itemName(item)}’를`} 정하지 못했어요`}
            body={
              byPhoto
                ? '분석은 정상적으로 끝났어요. 두 사진 모두 보관돼요.'
                : '분석은 정상적으로 끝났어요. 더한 단서와 사진은 그대로 보관돼요.'
            }
          />
        </View>
      ),
      action: { label: '다른 단서 보완', onPress: () => onEnrich(item) },
    };
  }
  return null;
}

const openMaterial = (id: string) => router.push({ pathname: '/material/[id]', params: { id } });

/** 카드 속 다른 자료로 가는 줄(S3 108:1040): 제목·설명 + chev */
function MaterialRow({ title, body, id }: { title: string; body: string; id: string }) {
  return (
    <Pressable style={styles.row} onPress={() => openMaterial(id)} accessibilityRole="button">
      <View style={styles.grow}>
        <Text style={[type.bodyStrong, styles.text]}>{title}</Text>
        <Text style={[type.caption, styles.muted]}>{body}</Text>
      </View>
      <Icon name="chev" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

/**
 * 보완 사진과 원래 자료가 서로를 가리키는 카드(Figma S3·S7). 보완 사진은 묶음·공유에 자동으로 들어가지 않는다.
 */
export function SupplementCards({ detail }: { detail: Loaded }) {
  const supplements = detail.supplements ?? [];
  const of = detail.supplementFor;
  // 이 항목을 지금 보완 중이면 ‘방금 저장’, 보완이 멈췄으면 ‘저장됨’을 앞에 붙인다(S3·S5).
  const saved = (itemId: string) =>
    detail.enrichItemId !== itemId ? '' : detail.processing === 'processing' ? '방금 저장 · ' : detail.processing === 'problem' ? '저장됨 · ' : '';
  return (
    <>
      {of && (
        <>
          <View style={styles.card}>
            <Text style={[type.label, styles.muted]}>이 사진을 단서로 쓴 자료</Text>
            <MaterialRow
              id={of.materialId}
              title={of.title ?? '원래 자료'}
              body={`‘${of.itemName ?? '이름 없는 항목'}’ 항목을 알아보는 데 썼어요`}
            />
          </View>
          <Text style={[type.caption, styles.muted]}>묶음·공유에는 자동으로 들어가지 않아요. 원래 자료의 사진은 바뀌지 않아요.</Text>
        </>
      )}
      {supplements.length > 0 && (
        <View style={styles.card}>
          <Text style={[type.label, styles.muted]}>보완에 쓴 사진</Text>
          {supplements.map((s) => (
            <MaterialRow key={s.materialId} id={s.materialId} title={s.title ?? '보완 사진'} body={`${saved(s.itemId)}보관함의 별도 자료`} />
          ))}
        </View>
      )}
    </>
  );
}

/** 이전 분석이 사진 위치를 쓴 값(‘위치 근거’)이 있는지 */
const usedLocation = (org?: Organization | null) =>
  !!org &&
  [
    org.descriptiveTitle,
    org.summary,
    ...org.keywords,
    ...org.classifications,
    ...org.items.flatMap((i) => [i.name, i.identityUnit, ...i.attributes, ...i.classifications]),
  ].some((v) => v?.locationBased);

/**
 * 사진별 위치 사용(Figma S8·S9). 켜면 ‘위치 포함해 다시 분석’을 안내하고,
 * 끌 때는 ‘위치만 빼기 / 빼고 위치 없이 다시 분석 / 취소’를 고른다.
 */
export function PhotoLocation({
  id,
  enabled,
  organization,
  onChanged,
}: {
  id: string;
  enabled: boolean;
  organization?: Organization | null;
  onChanged: () => void;
}) {
  const fixture = useFixture();
  const [asking, setAsking] = useState(!!fixture?.locationAsk);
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
    <>
      <View style={styles.locationCard}>
        <View style={styles.row}>
          <View style={styles.grow}>
            <Text style={[type.body, styles.text]}>이 사진의 촬영 위치를 단서로 쓰기</Text>
            <Text style={[type.caption, styles.muted]}>
              {enabled
                ? '켜짐 · 이 사진에만 적용돼요'
                : usedLocation(organization)
                  ? '꺼짐 · 이전 분석에는 이 위치를 썼어요'
                  : '꺼짐 · 켜면 다음 분석부터 써요'}
            </Text>
          </View>
          <Toggle
            value={enabled}
            disabled={busy}
            onValueChange={(on) => (on ? void change(true, false) : setAsking(true))}
            label="이 사진의 촬영 위치를 단서로 쓰기"
          />
        </View>
      </View>
      {offered && enabled && <Button kind="text" label="위치 포함해 다시 분석" onPress={reanalyze} />}
      <BottomSheet
        visible={asking}
        onClose={() => setAsking(false)}
        dense
        title="이 사진의 위치를 단서에서 뺄까요?"
        subtitle="앞으로의 분석에서 이 위치를 쓰지 않아요. 이미 정리된 내용과 연결은 그대로예요. 적용 전인 위치 기반 제안은 위치 없이 다시 확인해요."
      >
        <Option icon="off" title="위치만 빼기" body="지금 내용은 그대로 두고 앞으로만 빼요" onPress={() => void change(false, false)} />
        <Option
          icon="redo"
          title="빼고 위치 없이 다시 분석"
          body="바뀌는 내용은 제안으로 보여줘요 · 바로 고치지 않아요"
          onPress={() => void change(false, true)}
        />
        <Button kind="secondary" label="취소" onPress={() => setAsking(false)} disabled={busy} />
      </BottomSheet>
    </>
  );
}

const card = {
  backgroundColor: colors.bgPage,
  borderColor: colors.borderSubtle,
  borderWidth: size.border,
  borderRadius: radius.card,
  padding: space.s14,
};

const styles = StyleSheet.create({
  grow: { flex: 1, gap: space.s2 },
  text: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  danger: { color: colors.statusDangerText },
  sheetBody: { gap: space.s8 },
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
  input: {
    borderColor: colors.borderSubtle,
    borderWidth: size.border,
    borderRadius: radius.input,
    padding: space.s10,
    color: colors.textPrimary,
    minHeight: 80,
    textAlignVertical: 'top',
  },
  // S3 108:1038
  card: { ...card, gap: space.s8 },
  // S8 109:1067
  locationCard: card,
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s10 },
});
