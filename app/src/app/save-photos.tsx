import { word } from '../words';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import { store } from '../core/expo';
import { SaveError } from '../core/store';
import { Band, Toggle } from '../design';
import { features } from '../features';
import { useFixture } from '../fixture';
import { MemoField, withMemo } from '../memoField';
import { type PickedPhoto, lastPicked, toNewMaterial } from '../photos';
import { DeviceFullSheet, type Failure, FailureBand, SaveButtons, SaveScreen, failureOf } from '../saving';
import { colors, radius, size, space, type } from '../ui';

type Item = PickedPhoto & { key: string; useLocation: boolean; refused?: string };

const refusal = (e: unknown) =>
  e instanceof SaveError && e.reason === 'unsupported'
    ? '사진만 저장할 수 있어요(동영상·파일 제외)'
    : e instanceof SaveError && e.reason === 'too_large'
      ? '사진이 너무 커서 저장할 수 없어요'
      : undefined;

/** supplementFor(항목 ID)가 있으면 단서 보완 사진이다: 장마다 별도 자료로 저장하고 원래 자료 상세로 돌아간다. */
export default function SavePhotos() {
  const { supplementFor, label } = useLocalSearchParams<{ supplementFor?: string; label?: string }>();
  const fixture = useFixture()?.saveInput;
  const [items, setItems] = useState<Item[]>(() =>
    (fixture?.photos ?? lastPicked()).map((photo, i) => ({ ...photo, key: `${i}:${photo.uri}`, useLocation: false })),
  );
  const [failure, setFailure] = useState<Failure>(fixture?.failure ?? null);
  const [busy, setBusy] = useState(false);
  // 고른 사진 모두에 붙는 한마디(보완 사진에는 붙이지 않는다)
  const [memo, setMemo] = useState('');
  const savable = items.filter((item) => !item.refused);

  // 장마다 따로 저장한다. 저장된 사진은 목록에서 빼서, 다시 저장할 때 남은 것만 저장한다.
  async function save() {
    setBusy(true);
    setFailure(null);
    let left = items;
    for (const item of savable) {
      try {
        await store.save(withMemo(toNewMaterial(item, 'photo_import', item.useLocation, supplementFor), supplementFor ? '' : memo));
        left = left.filter((x) => x.key !== item.key);
      } catch (e) {
        const reason = refusal(e);
        if (reason) {
          left = left.map((x) => (x.key === item.key ? { ...x, refused: reason } : x));
          continue;
        }
        setFailure(failureOf(e));
        break;
      }
    }
    setItems(left);
    setBusy(false);
    if (!left.length) router.back();
  }

  return (
    <SaveScreen
      title={supplementFor ? `‘${label}’ 보완 사진` : `사진 ${items.length}장`}
      footer={
        <SaveButtons
          label={
            failure === 'retry'
              ? word('다시 맡기기', '다시 저장')
              : `${savable.length}장 ${supplementFor ? word('맡기고 알아보기', '저장하고 알아보기') : word('맡기기', '저장')}`
          }
          onSave={save}
          disabled={busy || savable.length === 0}
        />
      }
    >
      <Text style={[type.caption, styles.muted]}>휴대폰 사진 선택 화면에서 고른 사진이에요.</Text>
      <ScrollView style={styles.list} contentContainerStyle={styles.tiles}>
        {items.length === 0 && <Text style={[type.body, styles.muted]}>고른 사진이 없어요.</Text>}
        {items.map((item) => (
          <View key={item.key} style={styles.tileColumn}>
            <Image source={{ uri: item.uri }} style={styles.tile} accessibilityIgnoresInvertColors />
            {item.refused ? (
              <Text style={[type.caption, styles.refused]}>{item.refused}</Text>
            ) : item.location ? (
              <View style={styles.location}>
                <Text style={[type.caption, styles.locationText]}>이 사진의 촬영 위치를 단서로 쓰기</Text>
                <Toggle
                  subtle
                  value={item.useLocation}
                  disabled={busy}
                  onValueChange={(value) =>
                    setItems((current) => current.map((x) => (x.key === item.key ? { ...x, useLocation: value } : x)))
                  }
                  label="이 사진의 촬영 위치를 단서로 쓰기"
                />
              </View>
            ) : null}
          </View>
        ))}
      </ScrollView>
      {features.memoAnywhere && !supplementFor && items.length > 0 && (
        <MemoField value={memo} onChange={setMemo} disabled={busy} />
      )}
      {failure === 'retry' ? (
        <FailureBand body="기기에 저장하지 못했어요." />
      ) : (
        <Band
          row
          tone="info"
          icon="image-20"
          title="사진마다 따로 저장해요"
          body={`${savable.length}장이 자료 ${savable.length}개로 남아요. 같은 대상이 찍혀 있으면 정리하면서 함께 볼 수 있게 연결돼요.`}
        />
      )}
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
    </SaveScreen>
  );
}

const styles = StyleSheet.create({
  muted: { color: colors.textMuted },
  list: { flexGrow: 0 },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s8 },
  tileColumn: { width: size.photoTileWidth, gap: space.s4 },
  tile: {
    width: size.photoTileWidth,
    height: size.photoTileHeight,
    borderRadius: radius.thumb,
    backgroundColor: colors.statusNeutralBg,
  },
  refused: { color: colors.statusDangerText },
  location: { gap: space.s4, alignItems: 'flex-start' },
  locationText: { color: colors.textPrimary },
});
