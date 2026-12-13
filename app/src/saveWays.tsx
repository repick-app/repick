import { word } from './words';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from './design';
import { features } from './features';
import { Icon, type IconName } from './icons';
import { pickPhotos } from './photos';
import { colors, radius, size, space, type } from './ui';

/** 앱이 하는 일을 한 줄로(홈 제목 아래, 저장 시트) */
export const PURPOSE = '캡처·사진·링크·메모를 저장해 두면 AI가 정리해요.\n기억나는 단어로 다시 찾으세요.';

/** 다른 앱에서 공유로 저장하는 방법(저장 시트의 한 줄 안내) */
export const SHARE_TIP = word('다른 앱에서는 공유 버튼 → repick을 고르면 바로 맡길 수 있어요.', '다른 앱에서는 공유 버튼 → repick을 고르면 바로 저장돼요.');

type Way = { key: string; label: string; icon: IconName; onPress: () => void };

/**
 * 기능 ‘목적과 저장 방법 보이기’(features.homeGuide)의 홈 저장 줄: 저장하는 방법 다섯 가지를 한 줄로 보인다.
 * ‘＋ 저장’을 눌러 시트를 연 뒤 고르던 것을 한 번에 누르게 하고, 화면에 보이지 않던 ‘다른 앱에서 공유’도 알려 준다.
 * 저장 흐름은 저장 시트(save.tsx)의 것과 같은 화면으로 간다.
 */
export function SaveWays() {
  const [shareOpen, setShareOpen] = useState(false);
  const ways: Way[] = [
    { key: 'share', label: '다른 앱에서', icon: 'download', onPress: () => setShareOpen(true) },
    {
      key: 'photos',
      label: '사진·캡처',
      icon: 'image',
      onPress: async () => {
        if (await pickPhotos()) router.push('/save-photos');
      },
    },
    { key: 'camera', label: '촬영', icon: 'camera', onPress: () => router.push('/camera') },
    { key: 'link', label: '링크', icon: 'link', onPress: () => router.push('/save-link') },
    { key: 'text', label: '메모', icon: 'text', onPress: () => router.push('/save-text') },
  ];
  return (
    <View style={styles.ways}>
      <Text style={[type.label, styles.muted]}>저장하는 방법</Text>
      <View style={styles.row}>
        {ways.map((way) => (
          <Pressable
            key={way.key}
            style={styles.way}
            onPress={() => void way.onPress()}
            accessibilityRole="button"
            accessibilityLabel={`${way.label}${way.key === 'share' ? ' 공유로 저장하는 방법' : ' 저장'}`}
          >
            <Icon name={way.icon} color={colors.actionPrimary} size={size.icon22} />
            <Text style={[type.caption, styles.secondary]} numberOfLines={1}>
              {way.label}
            </Text>
          </Pressable>
        ))}
      </View>
      <ShareHowSheet visible={shareOpen} onClose={() => setShareOpen(false)} />
    </View>
  );
}

/** 다른 앱에서 공유로 저장하는 방법 세 단계(홈 저장 줄과 ‘바로 적기’가 함께 쓴다) */
export function ShareHowSheet({ visible, onClose }: { visible: boolean; onClose: () => void }) {
  return (
    <BottomSheet visible={visible} onClose={onClose} title={features.agentWords ? '다른 앱에서 맡기기' : '다른 앱에서 저장하기'} dense>
      <Step no="1" text="보고 있는 앱(인스타그램·지도·브라우저·사진첩 등)에서 공유 버튼을 눌러요." />
      <Step no="2" text="앱 목록에서 repick을 골라요." />
      <Step no="3" text="‘저장’을 누르면 끝이에요. 정리는 repick이 이어서 해요." />
      <Text style={[type.caption, styles.muted]}>캡처한 화면은 사진첩에서 공유하거나, 홈의 ‘사진·캡처’로 가져올 수 있어요.</Text>
    </BottomSheet>
  );
}

/**
 * 저장한 자료가 아직 없을 때 홈에 보이는 안내: 이 앱을 어떻게 쓰는지 세 단계로.
 * 저장 줄(SaveWays)이 바로 위에 있으므로 여기에는 버튼을 두지 않는다.
 */
export function FirstGuide() {
  return (
    <View style={styles.guide}>
      <Text style={[type.heading, styles.primary]}>이렇게 써요</Text>
      <Step
        no="1"
        title={features.agentWords ? '맡기기' : '저장'}
        text={
          features.quickNote
            ? '위 칸에 메모·링크를 적어 맡기거나, 사진·촬영·다른 앱의 공유 버튼으로 남겨요.'
            : '위의 ‘저장하는 방법’이나 다른 앱의 공유 버튼으로 사진·링크·메모를 남겨요.'
        }
      />
      <Step no="2" title="정리" text="무엇인지(이름·종류·지역) AI가 알아보고 정리해요. 따로 분류하지 않아도 돼요." />
      <Step no="3" title="다시 찾기" text="기억나는 단어로 찾거나, 종류·지역별로 모아서 봐요." />
    </View>
  );
}

function Step({ no, title, text }: { no: string; title?: string; text: string }) {
  return (
    <View style={styles.step}>
      <View style={styles.no}>
        <Text style={[type.label, styles.noText]}>{no}</Text>
      </View>
      <View style={styles.stepText}>
        {title && <Text style={[type.bodyStrong, styles.primary]}>{title}</Text>}
        <Text style={[type.body, title ? styles.secondary : styles.primary]}>{text}</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  ways: { gap: space.s8 },
  row: { flexDirection: 'row', gap: space.s6 },
  way: {
    flex: 1,
    alignItems: 'center',
    gap: space.s4,
    paddingVertical: space.s10,
    backgroundColor: colors.bgPage,
    borderRadius: radius.control,
  },
  guide: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s12 },
  step: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s10 },
  no: {
    width: size.icon22,
    height: size.icon22,
    borderRadius: radius.radio,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noText: { color: colors.statusInfoText },
  stepText: { flex: 1, gap: space.s2 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
});
