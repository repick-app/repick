import { word } from '../words';
import { router } from 'expo-router';
import { useShareIntentContext } from 'expo-share-intent';
import { useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Image, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { RECEIVED } from '../account';
import { store } from '../core/expo';
import { planShare } from '../core/share';
import { SaveError } from '../core/store';
import { Band, Button, StatusBadge } from '../design';
import { features } from '../features';
import { useFixture } from '../fixture';
import { MemoField, withMemo } from '../memoField';
import { Icon } from '../icons';
import { useOnline } from '../materials';
import { colors, radius, size, space, type } from '../ui';
import { useAuthState } from './_layout';

const CLOSE_AFTER_MS = 1500;

type ShareState = 'ready' | 'saving' | 'saved' | 'failed';

/**
 * 다른 앱의 공유로 받은 것을 아래 시트로 짧게 보여 주고 저장한다(I9~I12·B8).
 * Android는 저장 뒤 원래 앱으로 돌아가고, iOS는 앱 본체가 열린 채 완료를 보여 준다(#48 결정: 1안).
 */
export default function Share() {
  const fixture = useFixture();
  const { shareIntent, resetShareIntent } = useShareIntentContext();
  const shared = fixture?.shareIntent ?? shareIntent;
  const plan = useMemo(() => planShare(shared), [shared]);
  const online = useOnline();
  const auth = useAuthState();
  const [state, setState] = useState<ShareState>(fixture?.shareState ?? 'ready');
  const closeTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  // 다시 시도할 때 이미 처리한 자료를 또 저장하지 않도록 처리한 수를 기억한다.
  const doneCount = useRef(0);
  const [tooLarge, setTooLarge] = useState(0);
  // 받은 사진·링크에 붙는 한마디(글은 글 자체가 메모라 붙이지 않는다)
  const [memo, setMemo] = useState('');

  useEffect(() => () => clearTimeout(closeTimer.current), []);

  // 새 공유가 들어오면 처음부터 다시 받는다.
  useEffect(() => {
    if (fixture) return;
    doneCount.current = 0;
    setTooLarge(0);
    setState('ready');
  }, [plan, fixture]);

  // Android 뒤로 가기도 '닫기'와 같이 받은 공유를 비우고 원래 앱으로 돌아간다.
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    return () => sub.remove();
  });

  function close() {
    resetShareIntent();
    if (Platform.OS === 'android') BackHandler.exitApp();
    else router.replace('/');
  }

  function openApp() {
    clearTimeout(closeTimer.current);
    resetShareIntent();
    router.replace('/');
  }

  async function save() {
    setState('saving');
    try {
      for (const material of plan.materials.slice(doneCount.current)) {
        try {
          await store.save(withMemo(material, memo));
        } catch (e) {
          // 너무 큰 사진은 다시 시도해도 안 되니 빼고 다음 것을 저장한다.
          if (!(e instanceof SaveError && e.reason === 'too_large')) throw e;
          setTooLarge((n) => n + 1);
        }
        doneCount.current += 1;
      }
      setState('saved');
      // 저장이 끝나면 원래 앱으로 돌아간다(Android). iOS는 이전 앱으로 돌아갈 방법이 없어 완료를 보여 준다.
      if (Platform.OS === 'android') closeTimer.current = setTimeout(close, CLOSE_AFTER_MS);
    } catch {
      setState('failed');
    }
  }

  const images = plan.materials.filter((m) => m.kind === 'image');
  const other = plan.materials.find((m) => m.kind !== 'image');
  // 연결이 없거나 다시 로그인해야 하면 기기에만 두었다(B8). 연결되어 있으면 보관함에 저장했다(I10).
  const kept = auth === 'reauth_required' || !online;
  const saved = plan.materials.length - tooLarge;
  const allTooLarge = tooLarge > 0 && saved === 0;

  if (state === 'saved') {
    return (
      <View style={styles.screen}>
        <View style={[styles.scrim, { backgroundColor: kept ? colors.scrim : colors.scrimShare }]} />
        <View style={[styles.sheet, !kept && styles.doneSheetOnline]} accessibilityLiveRegion="polite">
          <View style={[styles.handle, !kept && styles.handleWide]} />
          {kept ? (
            <Icon name="done" color={colors.actionPrimary} size={size.icon40} />
          ) : (
            <Icon name="check-circle-44" color={colors.actionPrimary} size={size.icon44} />
          )}
          <Text style={[type.heading, styles.primaryText, kept && styles.fill]}>
            {allTooLarge ? '저장하지 못했어요' : kept ? 'repick에 저장했어요' : '보관함에 저장했어요'}
          </Text>
          {!allTooLarge && (
            <Text style={[type.caption, styles.muted, kept ? styles.fill : styles.center]}>
              {auth === 'reauth_required'
                ? '기기에 보관했어요. 다시 로그인하면 보내요.'
                : kept
                  ? '지금은 연결이 없어 이 기기에 두었어요. 다음에 repick을 열었을 때 연결되어 있으면 보내요.'
                  : `자료 ${saved}개 · 정리는 repick에서 이어서 진행돼요.${Platform.OS === 'android' ? '\n잠시 후 보던 화면으로 돌아가요.' : ''}`}
            </Text>
          )}
          {tooLarge > 0 && (
            <Text style={[type.caption, styles.muted, kept ? styles.fill : styles.center]}>
              너무 큰 사진 {tooLarge}장은 저장하지 않았어요.
            </Text>
          )}
          <Button kind="text" label="repick 열기" onPress={openApp} style={kept && styles.fill} />
        </View>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View style={[styles.scrim, { backgroundColor: colors.scrimShare }]} />
      <View style={styles.sheet}>
        <View style={[styles.handle, styles.handleWide]} />
        <View style={styles.header}>
          <Text style={[type.heading, styles.primaryText, styles.title]}>
            {word('repick에 맡기기', 'repick에 저장')}
          </Text>
          <Pressable onPress={close} accessibilityRole="button" accessibilityLabel="닫기" hitSlop={8}>
            <Icon name="x-22" color={colors.textSecondary} size={size.icon22} />
          </Pressable>
        </View>
        {plan.materials.length === 0 ? (
          <Text style={[type.body, styles.primaryText, styles.fill]}>
            저장할 수 있는 자료가 없어요. 사진·링크·글만 저장할 수 있어요.
          </Text>
        ) : (
          <>
            {images.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.fill} contentContainerStyle={styles.tiles}>
                {images.map((m) => (
                  <Image key={m.uri} source={{ uri: m.uri }} style={styles.tile} accessibilityLabel="받은 사진" />
                ))}
              </ScrollView>
            )}
            {images[0]?.sharedUrl && (
              <View style={styles.linkCard}>
                <Icon name="link-20" color={colors.textSecondary} size={size.iconSmall} />
                <View style={styles.linkText}>
                  <Text style={[type.label, styles.primaryText]}>함께 받은 링크</Text>
                  <Text style={[type.caption, styles.muted]} numberOfLines={1}>
                    {images[0].sharedUrl}
                  </Text>
                </View>
                <StatusBadge tone="neutral" label="받은 그대로" />
              </View>
            )}
            {other?.kind === 'link' && <Text style={[type.body, styles.primaryText, styles.fill]}>{other.url}</Text>}
            {other?.kind === 'text' && (
              <Text style={[type.body, styles.primaryText, styles.fill]} numberOfLines={6}>
                {other.text}
              </Text>
            )}
            {state === 'failed' ? (
              <View style={styles.fill}>
                <Band
                  row
                  tone="danger"
                  icon="alert"
                  title="저장하지 못했어요"
                  body={`보관함에 추가되지 않았어요. ${RECEIVED[plan.materials[0].kind]} 이 화면에 그대로 있어요.`}
                />
              </View>
            ) : (
              plan.refused > 0 && (
                <View style={styles.fill}>
                  <Band
                    row
                    tone="warn"
                    icon="alert"
                    title={`저장할 수 없는 형식 ${plan.refused}개는 빼고 저장해요(동영상·파일).`}
                  />
                </View>
              )
            )}
            {state !== 'failed' && plan.refused === 0 && images.length > 0 && (
              <Text style={[type.caption, styles.muted, styles.fill]}>
                사진마다 따로 저장돼요. 저장하면 보던 화면으로 돌아가고, 정리는 repick에서 이어서 해요.
              </Text>
            )}
            {features.memoAnywhere && plan.materials.some((m) => m.kind !== 'text') && (
              <View style={styles.fill}>
                <MemoField value={memo} onChange={setMemo} disabled={state === 'saving'} />
              </View>
            )}
          </>
        )}
        {state === 'failed' ? (
          <View style={styles.buttons}>
            <Button kind="secondary" label="취소" onPress={close} style={styles.half} />
            <Button label="다시 저장" accessibilityLabel="다시 시도" onPress={save} style={styles.half} />
          </View>
        ) : (
          plan.materials.length > 0 && (
            <Button
              label={
                images.length > 1 ? `${plan.refused > 0 ? '사진 ' : ''}${images.length}장 ${word('맡기기', '저장')}` : word('맡기기', '저장')
              }
              accessibilityLabel={images.length > 1 ? `${images.length}장 ${word('맡기기', '저장')}` : word('맡기기', '저장')}
              disabled={state === 'saving'}
              onPress={save}
              style={styles.fill}
            />
          )
        )}
      </View>
    </View>
  );
}

// Figma I9 89:1016, I10 89:1051, I11 89:1066, I12 89:1096, B8 121:1119. 시트 뒤 다른 앱 화면은 그리지 않는다.
const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.bgGround },
  scrim: { ...StyleSheet.absoluteFill },
  sheet: {
    backgroundColor: colors.bgPage,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space.s12,
    paddingBottom: space.s32,
    paddingHorizontal: space.s16,
    gap: space.s10,
    alignItems: 'center',
  },
  doneSheetOnline: { paddingTop: space.s24 },
  handle: { width: size.handleWidth, height: size.handleHeight, borderRadius: radius.handle, backgroundColor: colors.borderSubtle },
  handleWide: { width: size.handleWidthWide },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s8, alignSelf: 'stretch' },
  title: { flex: 1 },
  fill: { alignSelf: 'stretch' },
  center: { textAlign: 'center' },
  primaryText: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  tiles: { gap: space.s8 },
  tile: {
    width: size.shareTileWidth,
    height: size.shareTileHeight,
    borderRadius: radius.thumb,
    backgroundColor: colors.statusNeutralBg,
  },
  linkCard: {
    alignSelf: 'stretch',
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s10,
    paddingHorizontal: space.s16,
    paddingVertical: space.s12,
    borderRadius: radius.card,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.bgPage,
  },
  linkText: { flex: 1, gap: space.s2 },
  buttons: { flexDirection: 'row', gap: space.s8, alignSelf: 'stretch' },
  half: { flex: 1 },
});
