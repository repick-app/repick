import { type ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type StyleProp, StyleSheet, type ViewStyle } from 'react-native';

/**
 * 에이전트 자리(features.agentDesk)의 움직임. 움직임은 뜻이 있을 때만 쓴다:
 * 일하는 중이라는 것(표시가 종이를 집듯 들썩인다), 방금 바뀌었다는 것(글이 아래에서 떠오르고 표시가 한 번 커진다),
 * 새로 놓였다는 것(보관함에서 에이전트가 새로 넣어 둔 줄의 바탕이 두 번 반짝인다).
 * 기기의 ‘동작 줄이기’가 켜져 있으면 모두 움직이지 않는다.
 */

/** 기기에서 ‘동작 줄이기(애니메이션 삭제)’를 켰는가 */
export function useStill() {
  const [still, setStill] = useState(false);
  useEffect(() => {
    let current = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((on) => current && setStill(on))
      .catch(() => {});
    const watch = AccessibilityInfo.addEventListener('reduceMotionChanged', setStill);
    return () => {
      current = false;
      watch.remove();
    };
  }, []);
  return still;
}

/** 떠오르는 시간(ms)과 떠오르기 전에 내려가 있는 높이 */
const RISE_MS = 260;
const RISE_FROM = 8;

/** 나타날 때 아래에서 떠오른다. 내용이 바뀔 때 다시 떠오르게 하려면 key를 바꿔 새로 놓는다. */
export function Rise({ children, style, delay = 0 }: { children: ReactNode; style?: StyleProp<ViewStyle>; delay?: number }) {
  const still = useStill();
  const shown = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const rise = Animated.timing(shown, { toValue: 1, duration: RISE_MS, delay, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    rise.start();
    return () => rise.stop();
  }, [shown, delay]);
  if (still) return <Animated.View style={style}>{children}</Animated.View>;
  return (
    <Animated.View style={[style, { opacity: shown, transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [RISE_FROM, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}

/** 들썩이는 한 번의 시간(ms)·높이·기울기, 바뀔 때 커지는 크기 */
const LIFT_MS = 520;
const LIFT_UP = -5;
const LIFT_TILT = '-10deg';
const POP = 1.25;

/**
 * 에이전트 표시의 움직임.
 * working: 일하는 동안 종이를 집어 드는 것처럼 계속 들썩인다. beat: 이 값이 바뀌면(한 일이 바뀌면) 한 번 커졌다 돌아온다.
 */
export function Lively({ working, beat, children }: { working: boolean; beat: string; children: ReactNode }) {
  const still = useStill();
  const lift = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const first = useRef(true);

  useEffect(() => {
    if (!working || still) return;
    const step = (toValue: number) => Animated.timing(lift, { toValue, duration: LIFT_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const loop = Animated.loop(Animated.sequence([step(1), step(0)]));
    loop.start();
    return () => {
      loop.stop();
      // 하던 자리에서 제자리로 내려놓는다.
      Animated.timing(lift, { toValue: 0, duration: LIFT_MS / 2, useNativeDriver: true }).start();
    };
  }, [working, still, lift]);

  useEffect(() => {
    // 처음 놓일 때는 커지지 않는다(바뀐 것이 아니다).
    if (first.current) {
      first.current = false;
      return;
    }
    if (still) return;
    Animated.sequence([
      Animated.timing(pop, { toValue: POP, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: true }),
      Animated.spring(pop, { toValue: 1, friction: 4, useNativeDriver: true }),
    ]).start();
  }, [beat, still, pop]);

  return (
    <Animated.View
      style={{
        transform: [
          { translateY: lift.interpolate({ inputRange: [0, 1], outputRange: [0, LIFT_UP] }) },
          { rotate: lift.interpolate({ inputRange: [0, 1], outputRange: ['0deg', LIFT_TILT] }) },
          { scale: pop },
        ],
      }}
    >
      {children}
    </Animated.View>
  );
}

/** 반짝임: 기다렸다가 두 번 밝아지고 꺼진다(ms) */
const GLOW_WAIT = 300;
const GLOW_ON = 320;
const GLOW_OFF = 560;

/**
 * 새로 놓인 줄의 바탕. 줄의 맨 처음 자식으로 넣으면 글 뒤에서 두 번 반짝이고 사라진다(누르는 것을 가리지 않는다).
 * ‘동작 줄이기’가 켜져 있으면 그리지 않는다(줄에 적힌 ‘새로 넣음’이 같은 것을 말한다).
 */
export function Glow({ style }: { style: StyleProp<ViewStyle> }) {
  const still = useStill();
  const lit = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (still) return;
    const to = (toValue: number, duration: number) => Animated.timing(lit, { toValue, duration, easing: Easing.inOut(Easing.quad), useNativeDriver: true });
    const blink = Animated.sequence([Animated.delay(GLOW_WAIT), to(1, GLOW_ON), to(0.2, GLOW_OFF), to(1, GLOW_ON), to(0, GLOW_OFF)]);
    blink.start();
    return () => blink.stop();
  }, [still, lit]);
  if (still) return null;
  return <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, style, { opacity: lit }]} />;
}
