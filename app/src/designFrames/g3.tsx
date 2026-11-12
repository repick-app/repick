import { StyleSheet, View } from 'react-native';
import Camera from '../app/camera';
import MaterialDetail from '../app/material/[id]';
import SaveSheet from '../app/save';
import SaveLink from '../app/save-link';
import SavePhotos from '../app/save-photos';
import SaveText from '../app/save-text';
import type { Detail } from '../core/store';
import type { PickedPhoto } from '../photos';
import { colors } from '../ui';
import type { Frame } from './index';

// G3 저장 입력. 시안의 입력값·사진 자리(사진 파일은 없어 빈 칸)를 고정 데이터로 넣는다.
const photo = (n: number, location?: PickedPhoto['location']): PickedPhoto => ({
  uri: `file:///design/photo-${n}.jpg`,
  mimeType: 'image/jpeg',
  fileSize: 1000,
  ...(location ? { location } : {}),
});
const shot = photo(1, { lat: 37.5446, lng: 127.0559 });
const alley: Detail = {
  source: 'server',
  processing: 'done',
  problem: null,
  hasLocation: false,
  snapshot: { kind: 'image', title: '노란 우산을 든 골목 사진' },
};

// 저장 입력 선택은 네이티브 formSheet라 시트 모양·흐림은 OS가 그린다. 확인 화면은 시트 내용만 아래에 붙여 그린다.
function SheetAtBottom() {
  return (
    <View style={styles.sheetBack}>
      <SaveSheet />
    </View>
  );
}

export const g3: Record<string, Frame> = {
  // B 저장 입력 선택
  '32:127': { fixture: {}, render: () => <SheetAtBottom /> },
  // C 원본 저장 실패(링크)
  '32:176': {
    fixture: { saveInput: { url: 'https://jeju-bookshop.example.kr/stories/1027', failure: 'retry' } },
    render: () => <SaveLink />,
  },
  // I1 링크 붙여넣기
  '88:921': { fixture: { saveInput: {} }, render: () => <SaveLink /> },
  // I2 텍스트 메모
  '88:950': {
    fixture: {
      saveInput: {
        text: '성수동 ○○ 베이커리 소금빵 — 친구 말로는 오전 11시 전에 가야 남아 있대. https://blog.example.kr/salt-bread',
      },
    },
    render: () => <SaveText />,
  },
  // I3 사진 가져오기 — 3장
  '88:970': { fixture: { saveInput: { photos: [photo(1), photo(2), photo(3)] } }, render: () => <SavePhotos /> },
  // I4 촬영하기(미리보기 영상은 OS)
  '88:1002': { fixture: { camera: { granted: true } }, render: () => <Camera /> },
  // D11 촬영 후 미리보기(촬영 위치 있음, 기본 꺼짐)
  '131:1492': { fixture: { camera: { photo: shot } }, render: () => <Camera /> },
  // I6 카메라 권한 거부
  '88:1034': { fixture: { camera: { granted: false } }, render: () => <Camera /> },
  // I7 촬영 실패
  '89:931': { fixture: { camera: { granted: true, shotFailed: true } }, render: () => <Camera /> },
  // I8 ••• 메뉴 + 사진첩 저장 성공 알림 / 실패 알림(89:969b)
  '89:969': {
    fixture: { online: true, auth: 'signed_in', detail: alley, materialMenu: { open: true, toast: 'saved' } },
    render: () => <MaterialDetail />,
  },
  '89:969b': {
    fixture: { online: true, auth: 'signed_in', detail: alley, materialMenu: { open: true, toast: 'failed' } },
    render: () => <MaterialDetail />,
  },
  // B6 휴대폰 공간 부족(뒤는 D11 미리보기)
  '121:1061': { fixture: { camera: { photo: photo(1), failure: 'device_full' } }, render: () => <Camera /> },
};

const styles = StyleSheet.create({
  sheetBack: { flex: 1, justifyContent: 'flex-end', backgroundColor: colors.scrim },
});
