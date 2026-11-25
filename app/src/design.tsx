// Figma 공통 컴포넌트(repick/*)와 화면 여러 곳에서 반복되는 요소. 값은 get_design_context에서 읽었다(#113).
// 화면은 색·글자·간격을 직접 적지 말고 이 컴포넌트와 ui.ts 토큰을 쓴다.
import type { ReactNode } from 'react';
import {
  Image,
  type ImageSourcePropType,
  Modal,
  Pressable,
  type PressableProps,
  type StyleProp,
  StyleSheet,
  Text,
  View,
  type ViewStyle,
} from 'react-native';
import { AgentMark } from './agentMark';
import { features } from './features';
import { useFixture } from './fixture';
import { Icon, type IconName } from './icons';
import { colors, disabledOpacity, fonts, radius, size, space, type } from './ui';

export type Tone = 'info' | 'warn' | 'danger' | 'neutral';

const TONE = {
  info: { bg: colors.statusInfoBg, text: colors.statusInfoText },
  warn: { bg: colors.statusWarnBg, text: colors.statusWarnText },
  danger: { bg: colors.statusDangerBg, text: colors.statusDangerText },
  neutral: { bg: colors.statusNeutralBg, text: colors.statusNeutralText },
} as const;

/** repick/로고 · 가로. header는 51:579(앱 헤더 28px), home은 홈 50:523(심벌 30px)이다. */
export function Logo({ variant = 'header' }: { variant?: 'header' | 'home' }) {
  const s = LOGO[variant];
  return (
    <View style={[styles.logo, { gap: s.gap }]} accessibilityRole="header" accessibilityLabel="repick">
      <Image source={require('../assets/figma/logo-symbol.png')} style={{ width: s.symbol, height: s.symbol }} />
      <Text style={[styles.logoText, { fontSize: s.text, letterSpacing: s.tracking }]}>repick</Text>
    </View>
  );
}
const LOGO = {
  header: { symbol: 28, text: 21.082, tracking: -0.9487, gap: 3.624 },
  home: { symbol: 30, text: 23, tracking: -1.035, gap: 4 },
} as const;

/** repick/Status Badge (정보·주의·문제·중립) */
export function StatusBadge({ tone = 'info', label }: { tone?: Tone; label: string }) {
  return (
    <View style={[styles.badge, { backgroundColor: TONE[tone].bg }]}>
      <Text style={[type.label, { color: TONE[tone].text }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'text' | 'danger';
/** repick/Button (Primary·Secondary·Text, 위험 124:1305). icon은 글 앞 18 아이콘(간격 8, Figma ‘아이콘 보이기’). pill은 홈 ‘＋ 저장’처럼 모서리를 999로 둥글린 경우다. */
export function Button({
  kind = 'primary',
  label,
  pill,
  icon,
  style,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  kind?: ButtonKind;
  label: string;
  pill?: boolean;
  icon?: IconName;
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      {...props}
      // 둥근 버튼(features.softButtons): 모든 버튼을 알약 모양으로 맞춘다.
      style={[styles.button, BUTTON[kind], (pill || features.softButtons) && styles.pill, props.disabled && styles.disabled, style]}
    >
      {icon && <Icon name={icon} color={BUTTON_TEXT[kind]} size={size.icon18} />}
      <Text style={[type.bodyStrong, { color: BUTTON_TEXT[kind] }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}
const BUTTON = StyleSheet.create({
  primary: { backgroundColor: colors.actionPrimary },
  secondary: { backgroundColor: colors.bgPage, borderWidth: size.border, borderColor: colors.borderSubtle },
  text: {},
  danger: { backgroundColor: colors.statusDangerText },
});
const BUTTON_TEXT = {
  primary: colors.textOnAction,
  secondary: colors.textPrimary,
  text: colors.actionPrimary,
  danger: colors.textOnAction,
};

type ChipVariant = 'page' | 'card' | 'selected' | 'quick' | 'quickSelected' | 'info' | 'neutral' | 'add' | 'map';
/**
 * 칩. page: 홈 빠른 검색어(흰 바탕·테두리), card: 대상 탭 종류 칩(회색 바탕), selected: 고른 칩,
 * quick·quickSelected: 보관함 빠른 검색어(테두리 없음·모서리 16, D1 130:1234·130:1312), info: 고른 조건(43:228).
 * neutral(57:732), add(테두리만, 57:823), map(지도 칩, 모서리 14, 131:1476).
 * compact는 px10·py6(정리 정보 수정 57:800·57:802·58:737). icon은 앞에 붙는 16 아이콘(131:1476).
 * removable이면 뒤에 ‘✕’ 글자(43:240), removable='icon'이면 icon/x 14(57:819)를 붙인다.
 * onRemove를 주면 칩 몸통은 누를 수 없고 뒤의 ✕만 누를 수 있다(removeLabel이 그 버튼의 접근성 이름).
 */
export function Chip({
  label,
  variant = 'page',
  removable,
  compact,
  icon,
  ...props
}: Omit<PressableProps, 'style' | 'children'> & {
  label: string;
  variant?: ChipVariant;
  removable?: boolean | 'icon';
  compact?: boolean;
  icon?: IconName;
  onRemove?: () => void;
  removeLabel?: string;
}) {
  const color = CHIP_TEXT[variant];
  const { onRemove, removeLabel, ...rest } = props;
  const remove =
    removable === true ? (
      <Text style={[type.caption, { color }]}>✕</Text>
    ) : removable === 'icon' ? (
      <Icon name="x" color={color} size={size.icon14} />
    ) : null;
  const style = [
    styles.chip,
    CHIP[variant],
    compact && styles.chipCompact,
    (removable || icon) && styles.chipWithIcon,
    removable === true && styles.chipRemovable,
  ];
  if (onRemove) {
    return (
      <View style={style}>
        {icon && <Icon name={icon} color={color} size={16} />}
        <Text style={[type.label, { color }]}>{label}</Text>
        <Pressable onPress={onRemove} accessibilityRole="button" accessibilityLabel={removeLabel} hitSlop={8}>
          {remove}
        </Pressable>
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      {...rest}
      style={style}
    >
      {icon && <Icon name={icon} color={color} size={16} />}
      <Text style={[type.label, { color }]}>{label}</Text>
      {remove}
    </Pressable>
  );
}
const CHIP_TEXT: Record<ChipVariant, string> = {
  page: colors.textPrimary,
  card: colors.textPrimary,
  selected: colors.textOnAction,
  quick: colors.textPrimary,
  quickSelected: colors.textOnAction,
  info: colors.statusInfoText,
  neutral: colors.textPrimary,
  add: colors.actionPrimary,
  map: colors.statusInfoText,
};
const CHIP = StyleSheet.create({
  page: { backgroundColor: colors.bgPage, borderWidth: size.border, borderColor: colors.borderSubtle },
  card: { backgroundColor: colors.bgCard, borderWidth: size.border, borderColor: colors.borderSubtle },
  // 고른 칩은 테두리가 없다. 크기가 같도록 같은 색 테두리를 둔다.
  selected: { backgroundColor: colors.actionPrimary, borderWidth: size.border, borderColor: colors.actionPrimary },
  quick: { backgroundColor: colors.bgPage, borderRadius: radius.chip, paddingVertical: space.s6 },
  quickSelected: { backgroundColor: colors.actionPrimary, borderRadius: radius.chip, paddingVertical: space.s6 },
  info: { backgroundColor: colors.statusInfoBg, paddingVertical: space.s7 },
  neutral: { backgroundColor: colors.statusNeutralBg, paddingVertical: space.s7 },
  add: { borderWidth: size.border, borderColor: colors.borderSubtle },
  map: { backgroundColor: colors.statusInfoBg, borderRadius: radius.card, paddingHorizontal: space.s10, paddingVertical: space.s6 },
});

/** 섹션 헤더: 제목(Heading) + 오른쪽 링크(Label, action/primary). 홈 50:473 */
export function SectionHeader({ title, link, onLink }: { title: string; link?: string; onLink?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <Text style={[type.heading, styles.sectionTitle]} accessibilityRole="header">
        {title}
      </Text>
      {link && (
        <Pressable onPress={onLink} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, { color: colors.actionPrimary }]}>{link}</Text>
        </Pressable>
      )}
    </View>
  );
}

/**
 * 안내 띠(정보·주의·문제·중립): 제목(Body Strong, 상태 글자색) + 설명(Caption, text/secondary). A6 116:987
 * icon: 제목 앞 18 아이콘(간격 6, 33:144·33:201·58:797). toneBody: 설명도 상태 글자색(33:206·58:802).
 * loose: 제목과 설명 간격 8(33:143·58:796). medium: 간격 6(108:952·109:958).
 * row: 왼쪽 20 아이콘 + 간격 10 + 제목·설명(간격 2, 둘 다 상태 글자색), 여백 14/12·모서리 12(89:1078·89:1113).
 */
export function Band({
  tone,
  title,
  body,
  icon,
  toneBody,
  loose,
  medium,
  row,
  bodyLabel,
  titleLabel,
  children,
}: {
  tone: Tone;
  title: string;
  body?: string;
  icon?: IconName;
  toneBody?: boolean;
  loose?: boolean;
  medium?: boolean;
  row?: boolean;
  /** 설명을 읽어 줄 때 쓸 이름(보이는 글과 다를 때) */
  bodyLabel?: string;
  /** 제목을 읽어 줄 때 쓸 이름(보이는 글과 다를 때) */
  titleLabel?: string;
  children?: ReactNode;
}) {
  if (row) {
    return (
      <View style={[styles.bandRow, { backgroundColor: TONE[tone].bg }]} accessibilityLiveRegion="polite">
        {icon === 'spark' ? (
          // 에이전트 표시(features.agentMark): 반짝이 아이콘은 에이전트가 하는 말이라 로고의 종이로 보인다.
          <AgentMark icon="spark" color={TONE[tone].text} />
        ) : (
          icon && <Icon name={icon} color={TONE[tone].text} size={size.iconSmall} />
        )}
        <View style={styles.bandRowText}>
          <Text style={[type.bodyStrong, { color: TONE[tone].text }]} accessibilityLabel={titleLabel}>
            {title}
          </Text>
          {body ? (
            <Text style={[type.caption, { color: TONE[tone].text }]} accessibilityLabel={bodyLabel}>
              {body}
            </Text>
          ) : null}
          {children}
        </View>
      </View>
    );
  }
  const heading = (
    <Text style={[type.bodyStrong, styles.bandTitle, { color: TONE[tone].text }]} accessibilityLabel={titleLabel}>
      {title}
    </Text>
  );
  return (
    <View style={[styles.band, loose && styles.bandLoose, medium && styles.bandMedium, { backgroundColor: TONE[tone].bg }]} accessibilityLiveRegion="polite">
      {icon ? (
        <View style={styles.bandHead}>
          {icon === 'spark' ? (
            <AgentMark small icon="spark-16" color={TONE[tone].text} />
          ) : (
            <Icon name={icon} color={TONE[tone].text} size={size.icon18} />
          )}
          {heading}
        </View>
      ) : (
        heading
      )}
      {body ? (
        <Text
          style={[type.caption, { color: toneBody ? TONE[tone].text : colors.textSecondary }]}
          accessibilityLabel={bodyLabel}
        >
          {body}
        </Text>
      ) : null}
      {children}
    </View>
  );
}

/**
 * 토글(33:256). 꺼짐은 status/neutral-bg, 켜짐은 action/primary, 손잡이 bg/page.
 * compact(S1 69:928·P6 78:951): 44×26, 꺼짐 border/subtle, 손잡이 bg/card.
 * subtle(D11 131:1504): 48×28 그대로 꺼짐만 border/subtle.
 */
export function Toggle({
  value,
  onValueChange,
  label,
  disabled,
  compact,
  subtle,
}: {
  value: boolean;
  onValueChange: (v: boolean) => void;
  label: string;
  disabled?: boolean;
  compact?: boolean;
  subtle?: boolean;
}) {
  const off = compact || subtle ? colors.borderSubtle : colors.statusNeutralBg;
  return (
    <Pressable
      onPress={() => onValueChange(!value)}
      accessibilityRole="switch"
      accessibilityLabel={label}
      disabled={disabled}
      accessibilityState={{ checked: value, disabled }}
      style={[styles.toggle, compact && styles.toggleCompact, { backgroundColor: value ? colors.actionPrimary : off }]}
    >
      <View style={[styles.knob, value && styles.knobOn, compact && styles.knobCompact]} />
    </Pressable>
  );
}

/** 화면 안에 놓이는 어두운 완료 알림(N3 58:723): 체크 18 + Label */
export function InlineToast({ text }: { text: string }) {
  return (
    <View style={styles.inlineToast} accessibilityLiveRegion="polite">
      <Icon name="check" color={colors.textOnAction} size={size.icon18} />
      <Text style={[type.label, styles.inlineToastText]}>{text}</Text>
    </View>
  );
}

/** repick/자료 카드 (31:63). kindLabel은 썸네일이 없을 때 썸네일 자리에 쓰는 종류 이름이다. */
export function MaterialCardView({
  title,
  meta,
  kindLabel,
  image,
  badge,
  footer,
}: {
  title: string;
  meta: string;
  kindLabel: string;
  image?: ImageSourcePropType;
  badge?: { tone: Tone; label: string };
  /** 카드 아래 덧붙이는 내용(검색 근거 등) */
  footer?: ReactNode;
}) {
  const sheet = features.sheetSurface && !useFixture();
  return (
    <View style={[styles.materialCard, sheet && styles.materialSheet]}>
      <View style={styles.materialRow}>
        <View style={styles.materialThumb}>
          {image ? (
            <Image source={image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
          ) : (
            <Text style={[type.caption, { color: colors.textMuted }]}>{kindLabel}</Text>
          )}
        </View>
        <View style={styles.materialBody}>
          <Text style={[type.bodyStrong, { color: colors.textPrimary }]} numberOfLines={2}>
            {title}
          </Text>
          <Text style={[type.caption, { color: colors.textMuted }]} numberOfLines={1}>
            {meta}
          </Text>
          {badge && <StatusBadge tone={badge.tone} label={badge.label} />}
        </View>
      </View>
      {footer}
    </View>
  );
}

/** repick/대상 카드 (65:737, 기본·빈 대상) */
export function TargetCard({
  name,
  meta,
  badge,
  empty,
  image,
}: {
  name: string;
  meta: string;
  badge?: { tone: Tone; label: string };
  /** 연결된 자료가 없는 대상: 점선 썸네일 ‘자료 없음’ */
  empty?: boolean;
  image?: ImageSourcePropType;
}) {
  return (
    <View style={styles.targetCard}>
      <View style={[styles.targetThumb, empty ? styles.targetThumbEmpty : styles.targetThumbFilled]}>
        {image && !empty ? (
          <Image source={image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
        ) : (
          <Text style={[type.caption, { color: colors.textMuted }]}>{empty ? '자료 없음' : '대표'}</Text>
        )}
      </View>
      <View style={styles.materialBody}>
        <Text style={[type.bodyStrong, { color: colors.textPrimary }]} numberOfLines={1}>
          {name}
        </Text>
        <Text style={[type.caption, { color: colors.textSecondary }]} numberOfLines={1}>
          {meta}
        </Text>
        {badge && <StatusBadge tone={badge.tone} label={badge.label} />}
      </View>
    </View>
  );
}

/** 바텀 시트(D6 130:1519): 배경 흐림 + 위 모서리 20, 손잡이, 제목(Heading) */
export function BottomSheet({
  visible,
  onClose,
  title,
  children,
  scrim = colors.scrim,
  handle = true,
  handleWide,
  variant = 'page',
  headerLink,
  subtitle,
  dense,
  dismissOnScrim = true,
  subtitleLabel,
}: {
  visible: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  /** 배경 흐림 색. D6는 colors.scrim, M3·M6는 colors.scrimSheet */
  scrim?: string;
  /** 손잡이. M6처럼 손잡이가 없는 시트는 false */
  handle?: boolean;
  /** 너비 40 손잡이(88:1040·89:942·32:130) */
  handleWide?: boolean;
  /** page: 흰 바탕 모서리 20(D6). card: 회색 바탕 모서리 24·위 10·간격 12(P3 77:1073) */
  variant?: 'page' | 'card' | 'filter';
  /** 제목 줄 오른쪽 링크(43:211 ‘모두 지우기’) */
  headerLink?: { label: string; onPress: () => void };
  /** 제목 아래 설명(Caption, text/muted). 제목과 묶어 위아래 8·간격 4(108:958·109:1077) */
  subtitle?: string;
  /** 내용 사이 간격 8(108:956·109:1075) */
  dense?: boolean;
  /** false면 배경 흐림을 눌러도 닫지 않는다(뒤로 가기는 onClose 그대로). */
  dismissOnScrim?: boolean;
  /** 설명을 읽어 줄 때 쓸 이름(보이는 글과 다를 때) */
  subtitleLabel?: string;
}) {
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.sheetRoot}>
        <Pressable
          style={[styles.scrim, { backgroundColor: scrim }]}
          onPress={dismissOnScrim ? onClose : undefined}
          accessible={dismissOnScrim}
          accessibilityRole="button"
          accessibilityLabel="닫기"
        />
        <View style={[styles.sheet, variant === 'card' && styles.sheetCard, variant === 'filter' && styles.sheetFilter, dense && styles.sheetDense]}>
          {handle && <View style={[styles.handle, handleWide && styles.handleWide]} />}
          {title ? (
            <View style={subtitle ? styles.sheetHeader : undefined}>
              <View style={styles.sectionHeader}>
                <Text style={[type.heading, styles.sectionTitle]} accessibilityRole="header">
                  {title}
                </Text>
                {headerLink && (
                  <Pressable onPress={headerLink.onPress} accessibilityRole="button" hitSlop={8}>
                    <Text style={[type.label, { color: colors.actionPrimary }]}>{headerLink.label}</Text>
                  </Pressable>
                )}
              </View>
              {subtitle ? (
                <Text style={[type.caption, { color: colors.textMuted }]} accessibilityLabel={subtitleLabel}>
                  {subtitle}
                </Text>
              ) : null}
            </View>
          ) : null}
          {children}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  logo: { flexDirection: 'row', alignItems: 'center' },
  logoText: { fontFamily: fonts.logo, color: colors.textLogo, includeFontPadding: false },
  badge: {
    alignSelf: 'flex-start',
    paddingHorizontal: space.s8,
    paddingVertical: space.s3,
    borderRadius: radius.badge,
  },
  button: {
    height: size.button,
    flexDirection: 'row',
    gap: space.s8,
    paddingHorizontal: space.s18,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pill: { borderRadius: radius.pill },
  disabled: { opacity: disabledOpacity },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    paddingHorizontal: space.s12,
    paddingVertical: space.s7,
    borderRadius: radius.pill,
  },
  chipRemovable: { paddingRight: space.s8 },
  chipWithIcon: { gap: space.s4 },
  chipCompact: { paddingHorizontal: space.s10, paddingVertical: space.s6 },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  sectionTitle: { flex: 1, color: colors.textPrimary },
  band: { padding: space.s14, borderRadius: radius.card, gap: space.s4 },
  bandLoose: { gap: space.s8 },
  bandMedium: { gap: space.s6 },
  bandRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: space.s10,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
    borderRadius: radius.control,
  },
  bandRowText: { flex: 1, gap: space.s2 },
  bandHead: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  bandTitle: { flexShrink: 1 },
  toggle: {
    width: size.toggleWidth,
    height: size.toggleHeight,
    borderRadius: radius.toggle,
    padding: (size.toggleHeight - size.toggleKnob) / 2,
  },
  knob: { width: size.toggleKnob, height: size.toggleKnob, borderRadius: size.toggleKnob / 2, backgroundColor: colors.bgPage },
  knobOn: { alignSelf: 'flex-end' },
  toggleCompact: {
    width: size.toggleCompactWidth,
    height: size.toggleCompactHeight,
    borderRadius: radius.toggleCompact,
    padding: (size.toggleCompactHeight - size.toggleKnob) / 2,
  },
  knobCompact: { backgroundColor: colors.bgCard },
  inlineToast: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s8,
    backgroundColor: colors.textPrimary,
    borderRadius: radius.control,
    paddingHorizontal: space.s14,
    paddingVertical: space.s12,
  },
  inlineToastText: { flex: 1, color: colors.textOnAction },
  materialCard: {
    backgroundColor: colors.bgPage,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    borderRadius: radius.card,
    padding: space.s12,
    gap: space.s12,
  },
  // 종이 표면 통일(features.sheetSurface): 테두리 없는 흰 종이, 모서리 16. 디자인 확인 화면은 원래 모양이다.
  materialSheet: { borderWidth: 0, borderRadius: radius.targetCard },
  materialRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  materialThumb: {
    width: size.materialThumb,
    height: size.materialThumb,
    borderRadius: radius.thumb,
    backgroundColor: colors.bgWallpaper,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  materialBody: { flex: 1, gap: space.s4 },
  targetCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s12,
    height: 80,
    padding: space.s12,
    backgroundColor: colors.bgCard,
    borderWidth: size.border,
    borderColor: colors.borderSubtle,
    borderRadius: radius.targetCard,
  },
  targetThumb: {
    width: size.targetThumb,
    height: size.targetThumb,
    borderRadius: radius.control,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  targetThumbFilled: { backgroundColor: colors.bgWallpaper },
  targetThumbEmpty: { borderWidth: size.border, borderColor: colors.borderSubtle, borderStyle: 'dashed' },
  sheetRoot: { flex: 1, justifyContent: 'flex-end' },
  scrim: { ...StyleSheet.absoluteFill },
  sheet: {
    backgroundColor: colors.bgPage,
    borderTopLeftRadius: radius.sheet,
    borderTopRightRadius: radius.sheet,
    paddingTop: space.s12,
    paddingBottom: space.s32,
    paddingHorizontal: space.s16,
    gap: space.s10,
  },
  sheetCard: {
    backgroundColor: colors.bgCard,
    borderTopLeftRadius: radius.sheetCard,
    borderTopRightRadius: radius.sheetCard,
    paddingTop: space.s10,
    gap: space.s12,
  },
  sheetDense: { gap: space.s8 },
  handleWide: { width: size.handleWidthWide },
  sheetHeader: { paddingVertical: space.s8, gap: space.s4 },
  /** 좁혀 찾기 시트(43:209) */
  sheetFilter: { paddingTop: space.s10, paddingBottom: space.s28, gap: space.s18 },
  handle: {
    alignSelf: 'center',
    width: size.handleWidth,
    height: size.handleHeight,
    borderRadius: radius.handle,
    backgroundColor: colors.borderSubtle,
  },
});
