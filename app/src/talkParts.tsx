import { type ReactNode, useState } from 'react';
import { Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { AgentMark } from './agentMark';
import { colors, disabledOpacity, radius, size, space, type } from './ui';

/**
 * 대화 화면들이 함께 쓰는 부품(대화 홈·보관함 대화·묶음 방).
 * 에이전트의 말은 왼쪽 흰 종이, 내가 한 말·고른 것은 오른쪽 파란 말풍선, 적는 칸은 화면 아래에 붙는다.
 */

/** 에이전트가 한 말: 왼쪽에 에이전트 표시, 흰 종이 */
export function Said({ children, onPress, label, wide }: { children: ReactNode; onPress?: () => void; label?: string; wide?: boolean }) {
  const sheet = <View style={styles.said}>{children}</View>;
  return (
    <View style={styles.agent}>
      <AgentMark small icon="spark-16" color={colors.actionPrimary} />
      {onPress ? (
        <Pressable style={styles.shrink} onPress={onPress} accessibilityRole="button" accessibilityLabel={label}>
          {sheet}
        </Pressable>
      ) : (
        // wide: 목록을 담은 답은 줄 너비를 다 쓴다(자료 이름이 잘리지 않게).
        <View style={wide ? styles.flex : styles.shrink}>{sheet}</View>
      )}
    </View>
  );
}

/** 내가 한 말·고른 것: 오른쪽 말풍선. onPress가 있으면 누를 수 있다(그때로 돌아가기 등) */
export function Mine({ text, onPress, label }: { text: string; onPress?: () => void; label?: string }) {
  const body = (
    <Text style={[type.body, styles.onAction]} numberOfLines={3}>
      {text}
    </Text>
  );
  if (!onPress) return <View style={styles.mine}>{body}</View>;
  return (
    <Pressable style={styles.mine} onPress={onPress} accessibilityRole="button" accessibilityLabel={label ?? text}>
      {body}
    </Pressable>
  );
}

/** 에이전트의 말 아래에 붙는 고를 것 하나(누르면 내 말풍선이 된다) */
export function Reply({ label, count, onPress }: { label: string; count?: number; onPress: () => void }) {
  return (
    <Pressable
      style={styles.reply}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={count === undefined ? label : `${label}, ${count}개`}
    >
      <Text style={[type.label, styles.info]} numberOfLines={1}>
        {label}
      </Text>
      {count !== undefined && <Text style={[type.label, styles.muted]}>{count}</Text>}
    </Pressable>
  );
}

/** 고를 것들을 여러 줄로 놓는다. */
export function Replies({ children }: { children: ReactNode }) {
  return <View style={styles.replies}>{children}</View>;
}

/**
 * 화면 아래에 붙는 적는 칸: 글 한 칸과 버튼 하나. onSubmit이 false를 돌려주면(실패) 적은 글을 그대로 둔다.
 * above에는 칸 위에 놓을 한 줄(알림·실패 안내·바로 고를 것)이 온다.
 */
export function TalkDock({
  placeholder,
  action,
  label,
  onSubmit,
  above,
}: {
  placeholder: string;
  /** 버튼 글(찾기·만들기) */
  action: string;
  /** 적는 칸을 읽어 줄 이름 */
  label: string;
  onSubmit: (text: string) => void | boolean | Promise<void | boolean>;
  above?: ReactNode;
}) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const empty = !text.trim() || busy;

  async function submit() {
    if (empty) return;
    setBusy(true);
    try {
      if ((await onSubmit(text.trim())) !== false) {
        setText('');
        Keyboard.dismiss();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={styles.dock}>
      {above}
      <View style={styles.row}>
        <View style={styles.field}>
          {/* 안내 글은 따로 겹쳐 놓는다(안드로이드의 여러 줄 입력은 한 줄짜리 안내 글을 위로 밀어 자른다). */}
          {!text && (
            <Text style={[type.body, styles.muted, styles.placeholder]} numberOfLines={1} importantForAccessibility="no" accessible={false}>
              {placeholder}
            </Text>
          )}
          <TextInput
            style={[type.body, styles.input]}
            value={text}
            onChangeText={setText}
            onSubmitEditing={() => void submit()}
            returnKeyType="send"
            autoCapitalize="none"
            accessibilityLabel={label}
            accessibilityHint={placeholder}
          />
        </View>
        <Pressable
          style={[styles.send, empty && styles.disabled]}
          onPress={() => void submit()}
          disabled={empty}
          accessibilityRole="button"
          accessibilityLabel={action}
          accessibilityState={{ disabled: empty, busy }}
        >
          <Text style={[type.label, styles.onAction]}>{action}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  muted: { color: colors.textMuted },
  info: { color: colors.statusInfoText },
  onAction: { color: colors.textOnAction },
  agent: { flexDirection: 'row', alignItems: 'flex-start', gap: space.s6, paddingRight: space.s32 },
  said: { backgroundColor: colors.bgPage, borderRadius: radius.targetCard, paddingHorizontal: space.s14, paddingVertical: space.s10, gap: space.s4 },
  mine: {
    alignSelf: 'flex-end',
    maxWidth: '82%',
    backgroundColor: colors.actionPrimary,
    borderRadius: radius.targetCard,
    paddingHorizontal: space.s14,
    paddingVertical: space.s10,
  },
  replies: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s6, paddingTop: space.s4 },
  reply: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s6,
    maxWidth: '100%',
    backgroundColor: colors.statusInfoBg,
    borderRadius: radius.pill,
    paddingHorizontal: space.s12,
    paddingVertical: space.s7,
  },
  dock: {
    backgroundColor: colors.bgPage,
    borderTopColor: colors.borderSubtle,
    borderTopWidth: size.border,
    paddingHorizontal: space.s12,
    paddingTop: space.s8,
    paddingBottom: space.s10,
    gap: space.s6,
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  field: { flex: 1, height: size.rowIcon, backgroundColor: colors.bgGround, borderRadius: radius.sheet, justifyContent: 'center' },
  placeholder: { position: 'absolute', left: space.s14, right: space.s14 },
  input: { height: size.rowIcon, paddingHorizontal: space.s14, paddingVertical: 0, color: colors.textPrimary },
  send: {
    height: size.rowIcon,
    borderRadius: radius.pill,
    backgroundColor: colors.actionPrimary,
    paddingHorizontal: space.s14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: disabledOpacity },
});
