import { useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { store } from './core/expo';
import { josa } from './core/korean';
import { type DeletePreview, SendingError } from './core/store';
import { BottomSheet, Button } from './design';
import { useFixture } from './fixture';
import { useOnline } from './materials';
import { colors, radius, space, type } from './ui';

export type Line = { title: string; body: string };
type Sheet =
  | { step: 'loading' }
  | { step: 'confirm'; preview: DeletePreview }
  | { step: 'deleting'; preview: DeletePreview }
  | { step: 'failed'; reason: 'sending' | 'error' };

const named = (name?: string | null) => `‘${name ?? '이름 없는 대상'}’`;

/** 영향 줄(Figma C2·C3·C5b). 한 건은 영향마다 한 줄, 여러 건은 종류별 개수로 줄인다. 순서는 C2(대상·묶음·공유·보완 단서)를 따른다. */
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
              : `묶음 ‘${bundles[0].name ?? ''}’`,
          body:
            total > 1 || bundles.length > 1
              ? `${total === 1 ? '이' : '지우는'} 자료는 모든 묶음에서 빠져요. 묶음과 다른 자료는 그대로예요.`
              : '이 묶음에서 빠져요. 묶음과 다른 자료는 그대로예요.',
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
  // 직접 적은 지도 정보도 남는다(서버 MapDeletion은 이 자료에서 나온 자동 지도 정보만 거둔다).
  const lastBody = `대상과 직접 적은 메모·지도 정보는 ‘연결된 자료 없음’으로 남아요. ${total === 1 ? '이' : '지우는'} 자료에서 나온 정보는 빠져요.`;
  if (total > 1) {
    return [
      ...(info.length
        ? [{ title: `대표 정보가 바뀌는 대상 ${info.length}개`, body: '지우는 자료에서만 나온 정보가 대상 정보에서 빠져요.' }]
        : []),
      ...(last.length ? [{ title: `마지막 자료가 되는 대상 ${last.length}개`, body: lastBody }] : []),
      ...bundleLine,
      ...(shared.length ? [{ title: `자료가 빠지는 공유 페이지 ${shared.length}개`, body: sharedBody }] : []),
      ...(ended.length ? [{ title: `종료되는 공유 페이지 ${ended.length}개`, body: endedBody }] : []),
      ...(clue.length ? [{ title: `보완 단서에서 빠지는 항목 ${clue.length}개`, body: supplementBody }] : []),
      ...(photo.length ? [{ title: `별도 자료로 남는 보완 사진 ${photo.length}장`, body: supplementBody }] : []),
      ...unsent,
    ];
  }
  return [
    ...info.map((i) => ({
      title: `대상 ${named(i.name)}`,
      body: `이 자료에서만 나온 ‘${i.fields.join('·')}’${josa(i.fields.join('·'), '이', '가')} 대상 정보에서 빠져요. 다른 자료의 정보는 남아요.`,
    })),
    ...last.map((i) => ({ title: `${named(i.name)}의 마지막 자료예요`, body: lastBody })),
    ...bundleLine,
    ...(shared.length ? [{ title: `공유 중인 링크 ${shared.length}개`, body: '받는 사람 화면에서 이 자료가 바로 빠져요.' }] : []),
    ...(ended.length
      ? [{ title: `공유 중인 링크 ${ended.length}개가 종료돼요`, body: '받는 사람에게 공유가 끝났다고 보여요. 다시 공유하려면 새 링크를 만들어야 해요.' }]
      : []),
    ...clue.map((i) => ({
      title: `${named(i.name)} 항목의 보완 단서예요`,
      body: '이 사진만 지워지고 원래 자료와 지금 알아낸 내용은 그대로예요. 다음 분석부터 이 사진은 쓰지 않아요.',
    })),
    ...photo.map((i) => ({
      title: i.name ? `보완 사진 ‘${i.name}’은 남아요` : '보완 사진은 남아요',
      body: '이 자료의 항목을 알아보는 데 쓴 사진은 별도 자료로 보관함에 남아요.',
    })),
    ...unsent,
  ];
}

/**
 * 자료 삭제 흐름: 미리보기 → 확인 시트 → 삭제. 실패하면 아무것도 지우지 않았다고 알리고 다시 시도할 수 있다.
 * 성공하면 onDeleted를 부른다(완료 알림은 앱 전체에서 띄운다).
 */
export function useDeleteMaterials(onDeleted: () => void) {
  const fixture = useFixture()?.deletion;
  const [ids, setIds] = useState<string[]>(fixture?.ids ?? []);
  const [sheet, setSheet] = useState<Sheet | null>(
    fixture
      ? fixture.preview
        ? { step: 'confirm', preview: fixture.preview }
        : { step: 'failed', reason: fixture.failed ?? 'error' }
      : null,
  );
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
  const total = ids.length;
  const element = (
    <BottomSheet visible={sheet !== null} onClose={close}>
      {sheet?.step === 'loading' && <ActivityIndicator color={colors.textMuted} style={styles.loading} />}
      {/* C6 124:1375 */}
      {sheet?.step === 'failed' && (
        <>
          <Text style={[type.heading, styles.failed]} accessibilityLiveRegion="polite">
            지금은 삭제하지 못했어요
          </Text>
          <Text style={[type.caption, styles.body]}>
            {sheet.reason === 'sending'
              ? '보내는 중인 자료가 있어요. 아무것도 지우지 않았어요. 보내기가 끝나면 다시 시도해 주세요.'
              : online
                ? '아무것도 지우지 않았어요. 잠시 뒤에 다시 시도해 주세요.'
                : '인터넷에 연결되어 있어야 보관함에서 지울 수 있어요. 아무것도 지우지 않았어요. 아직 보내지 못한 자료는 연결 없이도 지울 수 있어요.'}
          </Text>
          <Button label="다시 시도" onPress={() => void start(ids)} />
          <Button kind="secondary" label="닫기" onPress={close} />
        </>
      )}
      {(sheet?.step === 'confirm' || sheet?.step === 'deleting') &&
        (() => {
          const impact = lines(sheet.preview, total);
          const last = sheet.preview.impacts.some((i) => i.kind === 'last_material');
          return (
            <DeleteConfirm
              title={total === 1 ? '이 자료를 삭제할까요?' : `자료 ${total}개를 삭제할까요?`}
              body={
                total > 1
                  ? '되돌릴 수 없어요. 휴대폰 사진첩의 사진은 그대로예요.'
                  : last
                    ? '되돌릴 수 없어요.'
                    : impact.length
                      ? '되돌릴 수 없어요. 삭제하면 다음이 함께 바뀌어요.'
                      : '원본과 정리 내용이 보관함에서 지워져요. 되돌릴 수 없어요. 휴대폰 사진첩의 사진은 그대로예요.'
              }
              impact={impact}
              label={total === 1 ? '삭제' : `${total}개 삭제`}
              busy={sheet.step === 'deleting'}
              onConfirm={() => void confirm(sheet.preview)}
              onCancel={close}
            />
          );
        })()}
    </BottomSheet>
  );
  return { start, element };
}

/** 삭제 확인 시트의 내용(C1~C5b 124:1136, B4 120:1209): 제목·설명·영향 띠·위험 버튼·취소. BottomSheet 안에 둔다. */
export function DeleteConfirm({
  title,
  body,
  impact = [],
  label,
  busy = false,
  onConfirm,
  onCancel,
}: {
  title: string;
  body: string;
  impact?: Line[];
  label: string;
  busy?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <>
      <Text style={[type.heading, styles.title]} accessibilityRole="header">
        {title}
      </Text>
      <Text style={[type.caption, styles.body]}>{body}</Text>
      {impact.length > 0 && (
        <View style={styles.impacts}>
          {impact.map((line) => (
            <View key={line.title} style={styles.impact}>
              <Text style={[type.bodyStrong, styles.impactTitle]}>{line.title}</Text>
              <Text style={[type.caption, styles.impactBody]}>{line.body}</Text>
            </View>
          ))}
        </View>
      )}
      <Button kind="danger" label={label} onPress={onConfirm} disabled={busy} accessibilityState={{ disabled: busy, busy }} />
      <Button kind="secondary" label="취소" onPress={onCancel} disabled={busy} />
    </>
  );
}

const styles = StyleSheet.create({
  loading: { marginVertical: space.s32 },
  title: { color: colors.textPrimary },
  failed: { color: colors.statusDangerText },
  body: { color: colors.textMuted },
  // 영향 띠(124:1158): 주의 바탕, 항목 사이 8, 제목과 설명 사이 2
  impacts: { alignSelf: 'stretch', backgroundColor: colors.statusWarnBg, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  impact: { gap: space.s2 },
  impactTitle: { color: colors.statusWarnText },
  impactBody: { color: colors.textSecondary },
});
