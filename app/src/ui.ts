import type { TextStyle } from 'react-native';
import { features } from './features';

// Figma(repick, QrCMwDaMt0TSoDjQaSBnRd) 변수·글자 스타일과 같은 값. 시안과 같게 구현한다(#112). 값을 바꾸려면 Figma를 먼저 바꾼다.
// 색 키 규칙: Figma 변수 이름의 '/'·'-'를 없애고 camelCase로 쓴다(bg/page → bgPage, status/info-bg → statusInfoBg).
// 부록 프레임 117개에 get_variable_defs를 돌려 합친 전체 목록이다(2026-11-12, 같은 이름에 다른 값 없음).
export const colors = {
  bgPage: '#FFFFFF',
  bgGround: '#F4F1EA',
  bgCard: '#F2F2F4',
  bgWallpaper: '#E6E2DA',
  borderSubtle: '#E3DFD6',
  textPrimary: '#141416',
  textSecondary: '#3C3C40',
  textMuted: '#6B6B67',
  textLogo: '#141416',
  textOnAction: '#FFFFFF',
  actionPrimary: '#1335C8',
  statusInfoBg: '#E6EBFB',
  statusInfoText: '#1335C8',
  statusWarnBg: '#FFF1D2',
  statusWarnText: '#7A4B00',
  statusDangerBg: '#FDE7E4',
  statusDangerText: '#A1260F',
  statusNeutralBg: '#ECEAE4',
  statusNeutralText: '#4A4A46',
  /** 바텀 시트 뒤 ‘배경 흐림’. Figma 변수가 아니라 레이어 채우기 값이다(D6 130:1518). */
  scrim: 'rgba(0,0,0,0.4)',
  /** 묶음 관리·묶음에 담기 시트 뒤 배경 흐림. 레이어 채우기 값(M3 52:668, M6 53:684). */
  scrimSheet: 'rgba(31,31,36,0.32)',
  /** 네이버 지도 열기 실패 시트 뒤 ‘dim’. 레이어 채우기 값(P3 77:1072). */
  scrimDim: 'rgba(26,26,26,0.4)',
  /** 외부 공유·카메라 권한·촬영 실패 시트 뒤 배경 흐림. 레이어 채우기 값(I9 89:1015, I6 88:1038, I7 89:940). */
  scrimShare: 'rgba(0,0,0,0.38)',
  /** 카메라 화면 바탕(88:1002·131:1492·89:931). Figma 변수가 아니라 레이어 채우기 값이다. */
  cameraBg: '#0F0F12',
  /** 카메라 미리보기 자리·사진 자리(88:1008·131:1495·89:938). 레이어 채우기 값. */
  cameraSurface: '#38383D',
  /** 셔터 테두리(88:1018). 레이어 테두리 값. */
  shutterRing: '#80808C',
  /** 자료 상세 ••• 메뉴 그림자(89:986, 오프셋 0·6, 흐림 20) */
  menuShadow: 'rgba(0,0,0,0.14)',
};

/** expo-font로 번들에 넣은 글꼴 이름(_layout.tsx의 useFonts 키와 같다). */
export const fonts = {
  regular: 'NotoSansKR_400Regular',
  medium: 'NotoSansKR_500Medium',
  bold: 'NotoSansKR_700Bold',
  /** 로고 글자(repick/로고 · 가로의 Inter Extra Bold) */
  logo: 'Inter_800ExtraBold',
} as const;

// Figma 자간 -1은 %다(get_design_context: 15px → -0.15px). 줄 높이는 배수 × 글자 크기의 절대값이다.
// 굵기(400·500·700)는 글꼴 이름에 들어 있다. fontWeight를 같이 주면 플랫폼이 굵기를 다시 고르므로 주지 않는다.
const style = (fontFamily: string, fontSize: number, lineHeight: number): TextStyle => ({
  fontFamily,
  fontSize,
  lineHeight: Math.round(fontSize * lineHeight * 100) / 100,
  letterSpacing: -fontSize / 100,
});

/** Figma 글자 스타일 repick/* (부록 프레임 전체에서 이 여섯 가지만 쓰인다) */
export const type = {
  /** repick/Title — Bold 22 / 1.4 */
  title: style(fonts.bold, 22, 1.4),
  /** repick/Heading — Bold 17 / 1.4 */
  heading: style(fonts.bold, 17, 1.4),
  /** repick/Body — Regular 15 / 1.5 */
  body: style(fonts.regular, 15, 1.5),
  /** repick/Body Strong — Medium 15 / 1.5 */
  bodyStrong: style(fonts.medium, 15, 1.5),
  /** repick/Label — Medium 13 / 1.4 */
  label: style(fonts.medium, 13, 1.4),
  /** repick/Caption — Regular 12 / 1.4 */
  caption: style(fonts.regular, 12, 1.4),
};

/** 프레임에서 쓰인 간격(px). Figma에 간격 변수는 없어 get_design_context 값에서 모았다. 키는 값이다. */
export const space = {
  s2: 2,
  s3: 3,
  s4: 4,
  s6: 6,
  s7: 7,
  s8: 8,
  s10: 10,
  s11: 11,
  s12: 12,
  s14: 14,
  s16: 16,
  s18: 18,
  s20: 20,
  s24: 24,
  s28: 28,
  s32: 32,
} as const;

/** 프레임에서 쓰인 모서리 둥글기 */
export const radius = {
  /** 상태 배지 */
  badge: 6,
  /** 자료 카드 썸네일 */
  thumb: 10,
  /** 입력 칸(M4 52:695, M8 53:760) */
  input: 10,
  /** 라디오(지름 22의 반) */
  radio: 11,
  /** 버튼·검색 칸·안내 띠·대상 카드 썸네일 */
  control: 12,
  /** 자료 카드·홈 대상/묶음 카드 */
  card: 14,
  /** 대상 카드 */
  targetCard: 16,
  /** 자료 상세 원본 미리보기·회색 패널(33:101, 57:723, 57:806) */
  panel: 16,
  /** 토글(48×28) */
  toggle: 14,
  /** 작은 토글(44×26) */
  toggleCompact: 13,
  /** 바텀 시트 위 모서리 */
  sheet: 20,
  /** 회색 바탕 바텀 시트 위 모서리(P3 77:1073) */
  sheetCard: 24,
  /** 바텀 시트 손잡이 */
  handle: 2,
  /** 보관함 빠른 검색어 칩(D1 130:1234) */
  chip: 16,
  /** 칩·알약 */
  pill: 999,
} as const;

/** 프레임에서 쓰인 크기 */
export const size = {
  /** 버튼 높이 */
  button: 48,
  /** 좁혀 찾기 적용 뒤 테두리 있는 검색 칸 높이(43:257, 43:313) */
  searchCompact: 48,
  /** 검색 칸 높이 */
  search: 52,
  /** 좁혀 찾기 버튼 너비 */
  searchTool: 60,
  /** 하단 탭 높이 */
  tabBar: 84,
  /** 자료 카드 썸네일 */
  materialThumb: 72,
  /** 대상 카드 썸네일 */
  targetThumb: 56,
  /** 홈 최근 본 대상 카드 너비 */
  homeTarget: 132,
  icon: 24,
  iconSmall: 20,
  icon14: 14,
  icon18: 18,
  icon22: 22,
  icon26: 26,
  icon36: 36,
  icon40: 40,
  icon44: 44,
  /** 대표 정보 표의 이름 칸(K 34:274) */
  labelColumn: 36,
  /** 대표 정보·위치 카드의 이름 칸(P1 77:935, L 34:341) */
  labelColumnWide: 44,
  /** 자료 상세 대상 미확인 표의 이름 칸(G 33:245) */
  labelColumnXL: 60,
  /** ‘알아낸 내용’ 줄의 이름 칸(108:1036) */
  labelColumn64: 64,
  /** 시트 선택지의 아이콘 상자(108:962, 모서리 radius.control) */
  optionIcon: 44,
  /** 라디오(34:190·34:197): 지름 20, 꺼짐 테두리 2, 켜짐 테두리 6 */
  radio: 20,
  radioBorder: 2,
  radioBorderOn: 6,
  /** 보완 사진 촬영 후 미리보기 높이(S2 108:1002, 모서리 radius.panel) */
  capturePreview: 380,
  /** 헤더 줄 안의 빈 Frame 높이(131:1419·108:945 등). 같은 화면의 다른 프레임과 다르면 오케스트레이터 결정을 따른다. */
  // 화면 머리 통일(features.unifiedHeads): 다른 화면의 머리 줄과 같은 높이로 맞춘다(시안 값은 100).
  headerSpacer: features.unifiedHeads ? 28 : 100,
  /** 설정 줄의 아이콘 상자(115:991) */
  rowIcon: 40,
  /** 첫 실행 화면 위 여백(115:959) */
  firstRunTop: 150,
  /** 로그아웃·계정 삭제 뒤 화면 위 여백(115:1116·116:1140) */
  signedOutTop: 90,
  /** 사진이 없을 때 원본 미리보기 높이(자료 상세 33:237·131:1474·121:1096) */
  preview: 170,
  /** 토글(33:256) */
  toggleWidth: 48,
  toggleHeight: 28,
  toggleKnob: 22,
  /** 공유 만들기의 작은 토글(S1 69:928, P6 78:951): 44×26, 손잡이 22 */
  toggleCompactWidth: 44,
  toggleCompactHeight: 26,
  /** 공유 미리보기의 사진 높이(S2 69:958) */
  sharePreviewImage: 110,
  /** 보내지 못한 자료 줄의 썸네일(B3 120:1118, 모서리 radius.thumb) */
  pendingThumb: 52,
  /** 보관함 정리함의 카테고리 줄 너비(features.libraryPanes, 시안 없음) */
  categoryRail: 84,
  /** 에이전트 추천에 보이는 메모 이름표의 가장 큰 너비(features.clearAsk, 시안 없음) */
  askMemo: 150,
  /** 카메라 미리보기 높이(88:1008·131:1495·89:938) */
  cameraFrame: 520,
  /** 셔터 지름·테두리(88:1018) */
  shutter: 72,
  shutterBorder: 4,
  /** 자료 상세 ••• 메뉴 너비(89:986) */
  menuWidth: 220,
  /** 메뉴 그림자 흐림(89:986) */
  menuShadowBlur: 20,
  menuShadowOffset: 6,
  /** 텍스트 메모 입력 높이(88:955) */
  textNoteHeight: 240,
  /** 사진 가져오기 칸(88:977, 모서리 radius.thumb) */
  photoTileWidth: 114,
  photoTileHeight: 150,
  /** 빈 화면 위 여백(T4 66:986) */
  emptyTop: 140,
  /** 바텀 시트 손잡이 */
  handleWidth: 36,
  /** 외부 공유 시트 손잡이(I9 89:1017) */
  handleWidthWide: 40,
  /** 외부 공유 사진 칸(89:1024, 모서리 radius.thumb) */
  shareTileWidth: 96,
  shareTileHeight: 124,
  handleHeight: 4,
  border: 1,
  /** 체크 상자·라디오(M5 53:636, M6 53:689). 체크 상자 모서리는 radius.badge */
  check: 22,
  /** 고르지 않은 체크 상자·라디오 테두리(M5 53:658, M6 53:695) */
  checkBorder: 1.5,
  /** 내용 조건 고르기 체크 상자(43:266) */
  checkSmall: 20,
} as const;

/**
 * 시안 프레임(390×844)의 콘텐츠는 위에서 56부터 시작한다. 시안의 상태 표시줄 자리는 iPhone 17e의 위 안전 영역(47)과 같으므로,
 * 화면은 안전 영역 + 9에서 시작해 다른 기기에서도 상태 표시줄 아래 같은 간격을 둔다.
 */
/** 꺼진 버튼(M9 53:854 opacity-40) */
export const disabledOpacity = 0.4;
/** 오프라인이라 쓸 수 없는 버튼(B2 120:1078 opacity-50) */
export const offlineOpacity = 0.5;
/** 저장할 수 없는 형식의 칸(I12 89:1108 opacity-45) */
export const unsupportedOpacity = 0.45;
/** 공개 보류 중인 자료 카드(S4 70:921 opacity-55) */
export const heldOpacity = 0.55;

export const screenTop = (insetTop: number) => insetTop + 56 - 47;

/**
 * 종이 표면 통일(features.sheetSurface): 내용을 담는 카드 스타일 끝에 펼쳐 넣는다(`...sheet`).
 * 켜져 있으면 테두리 없는 흰 종이가 되고, 꺼져 있으면 아무것도 바꾸지 않는다. 적는 칸에는 쓰지 않는다.
 * 바탕이 흰 화면(정리 정보 수정·지도 정보·공유 페이지 만들기 같은 입력 화면)의 카드에도 쓰지 않는다(흰 종이가 바탕에 묻힌다).
 */
export const sheet = features.sheetSurface ? ({ borderWidth: 0, backgroundColor: colors.bgPage } as const) : {};
