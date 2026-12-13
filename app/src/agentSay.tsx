import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { AgentMark } from './agentMark';
import { splitSay } from './core/say';
import { colors, space, type } from './ui';

/**
 * 기능 ‘에이전트 말 통일’(features.agentSay): 에이전트가 화면 머리에서 하는 말을 어디서나 같은 모양으로 보인다.
 * 왼쪽에 에이전트 표시(로고의 종이), 오른쪽에 굵은 한 문장과 그 아래 덧붙이는 말. children에는 이어서 할 일(링크)이 온다.
 * 보관함·묶음 탭·카테고리 화면이 쓴다(홈은 제목 크기의 한마디를 그대로 둔다).
 */
export function AgentSay({ text, children }: { text: string; children?: ReactNode }) {
  const { main, rest } = splitSay(text);
  if (!main) return null;
  return (
    <View style={styles.say} accessibilityLiveRegion="polite">
      <AgentMark icon="spark" color={colors.statusInfoText} />
      <View style={styles.body}>
        <Text style={[type.bodyStrong, styles.primary]}>{main}</Text>
        {rest ? <Text style={[type.caption, styles.secondary]}>{rest}</Text> : null}
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // 표시는 첫 줄에 맞춘다(문장이 두 줄이 되어도 위에 머문다).
  say: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s8 },
  body: { flex: 1, gap: space.s4 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
});
