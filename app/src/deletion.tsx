import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import { type DeletePreview, SendingError } from './core/store';
import { useOnline } from './materials';
import { colors } from './ui';

type Line = { title: string; body: string };
type Sheet =
  | { step: 'loading' }
  | { step: 'confirm'; preview: DeletePreview }
  | { step: 'deleting'; preview: DeletePreview }
  | { step: 'failed'; reason: 'sending' | 'error' };

const named = (name?: string | null) => `‘${name ?? '이름 없는 대상'}’`;

/** 영향 줄(Figma C2·C3·C5b). 한 건은 영향마다 한 줄, 여러 건은 종류별 개수로 줄인다. */
function lines(preview: DeletePreview, total: number): Line[] {
  const info = preview.impacts.filter((i) => i.kind === 'target_info');
  const last = preview.impacts.filter((i) => i.kind === 'last_material');
  const bundles = preview.impacts.filter((i) => i.kind === 'bundle');
  // 묶음은 남고 자료만 빠진다. 여러 묶음이어도 한 줄로 줄인다.
  const bundleLine: Line[] = bundles.length
    ? [
        {
          title:
            total > 1 || bundles.length > 1
              ? `포함된 묶음 ${bundles.length}개`
              : `묶음 ‘${bundles[0].name ?? ''}’에 들어 있어요`,
          body: `${total === 1 ? '이' : '지우는'} 자료는 모든 묶음에서 빠져요. 묶음과 다른 자료는 그대로예요.`,
        },
      ]
    : [];
  const clue = preview.impacts.filter((i) => i.kind === 'supplement_clue');
  const photo = preview.impacts.filter((i) => i.kind === 'supplement_photo');
  const supplementBody = '원래 자료와 보완 사진은 각각 남은 쪽 그대로예요.';
  const shared = preview.impacts.filter((i) => i.kind === 'share');
  const ended = preview.impacts.filter((i) => i.kind === 'share_end');
  const sharedBody = '받는 사람 화면에서 바로 빠지고, 갱신해도 다시 넣을 수 없어요.';
  const endedBody = '공개할 자료가 남지 않아 링크에는 ‘공유가 종료되었습니다’만 보여요.';
  const unsent: Line[] = preview.unsent
    ? [
        {
          title: total === 1 ? '보내지 못한 자료예요' : `보내지 못한 자료 ${preview.unsent}개 포함`,
          body: '아직 서버에 없어서 되찾을 수 없어요.',
        },
      ]
    : [];
  const lastBody = `대상과 직접 적은 메모는 ‘연결된 자료 없음’으로 남아요. ${total === 1 ? '이' : '지우는'} 자료에서 나온 정보는 빠져요.`;
  if (total > 1) {
    return [
      ...(info.length
        ? [{ title: `대표 정보가 바뀌는 대상 ${info.length}개`, body: '지우는 자료에서만 나온 정보가 대상 정보에서 빠져요.' }]
        : []),
      ...(last.length ? [{ title: `마지막 자료가 되는 대상 ${last.length}개`, body: lastBody }] : []),
      ...bundleLine,
      ...(clue.length ? [{ title: `보완 단서에서 빠지는 항목 ${clue.length}개`, body: supplementBody }] : []),
      ...(photo.length ? [{ title: `별도 자료로 남는 보완 사진 ${photo.length}장`, body: supplementBody }] : []),
      ...(shared.length ? [{ title: `자료가 빠지는 공유 페이지 ${shared.length}개`, body: sharedBody }] : []),
      ...(ended.length ? [{ title: `종료되는 공유 페이지 ${ended.length}개`, body: endedBody }] : []),
      ...unsent,
    ];
  }
  return [
    ...info.map((i) => ({
      title: `대상 ${named(i.name)}`,
      body: `이 자료에서만 나온 ‘${i.fields.join('·')}’ 정보가 대상 정보에서 빠져요. 다른 자료의 정보는 남아요.`,
    })),
    ...last.map((i) => ({ title: `${named(i.name)}의 마지막 자료예요`, body: lastBody })),
    ...bundleLine,
    ...clue.map((i) => ({
      title: `${named(i.name)} 항목의 보완 단서예요`,
      body: '이 사진만 지워지고 원래 자료와 지금 알아낸 내용은 그대로예요. 다음 분석부터 이 사진은 쓰지 않아요.',
    })),
    ...photo.map((i) => ({
      title: i.name ? `보완 사진 ‘${i.name}’은 남아요` : '보완 사진은 남아요',
      body: '이 자료의 항목을 알아보는 데 쓴 사진은 별도 자료로 보관함에 남아요.',
    })),
    ...shared.map((i) => ({ title: `${named(i.name)} 공유 페이지에 있는 자료예요`, body: sharedBody })),
    ...ended.map((i) => ({ title: `${named(i.name)} 공유가 종료돼요`, body: endedBody })),
    ...unsent,
  ];
}

/**
 * 자료 삭제 흐름: 미리보기 → 확인 시트 → 삭제. 실패하면 아무것도 지우지 않았다고 알리고 다시 시도할 수 있다.
 * 성공하면 onDeleted를 부른다(완료 알림은 앱 전체에서 띄운다).
 */
export function useDeleteMaterials(onDeleted: () => void) {
  const [ids, setIds] = useState<string[]>([]);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const online = useOnline();

  async function start(next: string[]) {
    setIds(next);
    setSheet({ step: 'loading' });
    const preview = await store.deletePreview(next).catch(() => 'unavailable' as const);
    if (preview === 'unavailable' || preview === 'sending') {
      setSheet({ step: 'failed', reason: preview === 'sending' ? 'sending' : 'error' });
    } else setSheet({ step: 'confirm', preview });
  }

  async function confirm(preview: DeletePreview) {
    setSheet({ step: 'deleting', preview });
    try {
      await store.deleteMaterials(ids);
    } catch (e) {
      // 미리본 뒤에 보내기가 시작됐을 수 있다. 그때는 연결 문제가 아니라고 알린다.
      setSheet({ step: 'failed', reason: e instanceof SendingError ? 'sending' : 'error' });
      return;
    }
    setSheet(null);
    onDeleted();
  }

  const close = () => setSheet(null);
  const element = (
    <Modal visible={sheet !== null} transparent animationType="slide" onRequestClose={close}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.handle} />
          {sheet?.step === 'loading' && <ActivityIndicator color={colors.textMuted} style={styles.loading} />}
          {sheet?.step === 'failed' && (
            <>
              <Text style={[styles.title, styles.failed]} accessibilityLiveRegion="polite">
                지금은 삭제하지 못했어요
              </Text>
              <Text style={styles.body}>
                {sheet.reason === 'sending'
                  ? '보내는 중인 자료가 있어요. 아무것도 지우지 않았어요. 보내기가 끝나면 다시 시도해 주세요.'
                  : online
                    ? '아무것도 지우지 않았어요. 잠시 뒤에 다시 시도해 주세요.'
                    : '인터넷에 연결되어 있어야 보관함에서 지울 수 있어요. 아무것도 지우지 않았어요. 아직 보내지 못한 자료는 연결 없이도 지울 수 있어요.'}
              </Text>
              <Pressable style={styles.primary} onPress={() => void start(ids)} accessibilityRole="button">
                <Text style={styles.primaryText}>다시 시도</Text>
              </Pressable>
              <Pressable style={styles.secondary} onPress={close} accessibilityRole="button">
                <Text style={styles.secondaryText}>닫기</Text>
              </Pressable>
            </>
          )}
          {(sheet?.step === 'confirm' || sheet?.step === 'deleting') && (
            <Confirm
              preview={sheet.preview}
              total={ids.length}
              busy={sheet.step === 'deleting'}
              onConfirm={() => void confirm(sheet.preview)}
              onCancel={close}
            />
          )}
        </View>
      </View>
    </Modal>
  );
  return { start, element };
}

function Confirm({
  preview,
  total,
  busy,
  onConfirm,
  onCancel,
}: {
  preview: DeletePreview;
  total: number;
  busy: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const impact = lines(preview, total);
  return (
    <>
      <Text style={styles.title}>{total === 1 ? '이 자료를 삭제할까요?' : `자료 ${total}개를 삭제할까요?`}</Text>
      <Text style={styles.body}>
        {total > 1
          ? '되돌릴 수 없어요. 휴대폰 사진첩의 사진은 그대로예요.'
          : impact.length
            ? '되돌릴 수 없어요. 삭제하면 다음이 함께 바뀌어요.'
            : '원본과 정리 내용이 보관함에서 지워져요. 되돌릴 수 없어요. 휴대폰 사진첩의 사진은 그대로예요.'}
      </Text>
      {impact.length > 0 && (
        <View style={styles.impacts}>
          {impact.map((line) => (
            <View key={line.title} style={styles.impact}>
              <Text style={styles.impactTitle}>{line.title}</Text>
              <Text style={styles.impactBody}>{line.body}</Text>
            </View>
          ))}
        </View>
      )}
      <Pressable
        style={[styles.danger, busy && styles.busy]}
        onPress={onConfirm}
        disabled={busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: busy, busy }}
      >
        <Text style={styles.primaryText}>{total === 1 ? '삭제' : `${total}개 삭제`}</Text>
      </Pressable>
      <Pressable style={styles.secondary} onPress={onCancel} disabled={busy} accessibilityRole="button">
        <Text style={styles.secondaryText}>취소</Text>
      </Pressable>
    </>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    backgroundColor: colors.bgPage,
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 32,
    gap: 10,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: colors.borderSubtle },
  loading: { marginVertical: 40 },
  title: { fontSize: 17, fontWeight: '700', color: colors.textPrimary },
  failed: { color: colors.statusDangerText },
  body: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  impacts: { backgroundColor: colors.statusWarnBg, borderRadius: 14, padding: 14, gap: 8 },
  impact: { gap: 2 },
  impactTitle: { fontSize: 15, fontWeight: '500', color: colors.statusWarnText },
  impactBody: { fontSize: 12, color: colors.textPrimary, lineHeight: 17 },
  danger: { backgroundColor: colors.statusDangerText, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  busy: { opacity: 0.6 },
  primary: { backgroundColor: colors.actionPrimary, borderRadius: 12, height: 48, alignItems: 'center', justifyContent: 'center' },
  primaryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '500' },
  secondary: {
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryText: { color: colors.textPrimary, fontSize: 15, fontWeight: '500' },
});
