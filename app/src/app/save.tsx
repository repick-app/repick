import { word } from '../words';
import { router } from 'expo-router';
import { StyleSheet, Text, View } from 'react-native';
import { Button } from '../design';
import { features } from '../features';
import type { IconName } from '../icons';
import { pickPhotos } from '../photos';
import { OptionRow } from '../saving';
import { SHARE_TIP } from '../saveWays';
import { colors, radius, size, space, type } from '../ui';

type Option = { title: string; name: string; body: string; icon: IconName; onPress: () => void };

const options: Option[] = [
  {
    title: '사진 가져오기',
    name: '사진 가져오기',
    body: '캡처·사진첩의 이미지',
    icon: 'image',
    onPress: async () => {
      if (await pickPhotos()) router.replace('/save-photos');
    },
  },
  { title: '촬영하기', name: '촬영', body: word('지금 보고 있는 것을 찍어 맡기기', '지금 보고 있는 것을 찍어 저장'), icon: 'camera', onPress: () => router.replace('/camera') },
  { title: '링크 붙여넣기', name: '링크', body: '웹 페이지·영상 주소', icon: 'link', onPress: () => router.replace('/save-link') },
  { title: '텍스트 메모', name: '텍스트', body: '직접 적거나 붙여넣은 글', icon: 'text', onPress: () => router.replace('/save-text') },
];

/** 저장 입력 선택(B 32:129). 시트 모양·배경 흐림은 네이티브 formSheet가 그린다. */
export default function SaveSheet() {
  return (
    <View style={styles.sheet}>
      <View style={styles.handle} />
      <View style={styles.header}>
        <Text style={[type.heading, styles.title]} accessibilityRole="header">
          {word('무엇을 맡기실래요?', '무엇을 저장할까요?')}
        </Text>
        <Text style={[type.caption, styles.muted]}>{word('맡기면 바로 보관함에 두고, 정리는 이어서 할게요.', '저장하면 바로 보관함에 남고, 정리는 이어서 진행돼요.')}</Text>
        {/* 목적과 저장 방법 보이기(features.homeGuide): 화면에 없던 ‘다른 앱에서 공유’를 한 줄로 알린다. */}
        {features.homeGuide && <Text style={[type.caption, styles.muted]}>{SHARE_TIP}</Text>}
      </View>
      {options.map((option) => (
        <OptionRow key={option.title} {...option} />
      ))}
      <Button kind="secondary" label="취소" onPress={() => router.back()} />
    </View>
  );
}

const styles = StyleSheet.create({
  sheet: {
    backgroundColor: colors.bgPage,
    paddingTop: space.s12,
    paddingBottom: space.s32,
    paddingHorizontal: space.s16,
    gap: space.s6,
  },
  handle: {
    alignSelf: 'center',
    width: size.handleWidthWide,
    height: size.handleHeight,
    borderRadius: radius.handle,
    backgroundColor: colors.borderSubtle,
  },
  header: { paddingVertical: space.s8, gap: space.s4 },
  title: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
});
