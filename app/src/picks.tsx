import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { AgentMark } from './agentMark';
import { useJustOrganized } from './agentReport';
import { suggestionRows } from './aiSuggestions';
import { closeFileReport, undoFileReport, useFileReports } from './autoFile';
import { checkKey, doneLabel } from './core/bundlePlan';
import { relativeDay } from './core/days';
import type { ReviewList } from './core/store';
import { features } from './features';
import { type Card, cardTitle } from './materials';
import { useResurface } from './resurface';
import { colors, radius, space, type } from './ui';

/** 방금 정리한 자료를 몇 장까지 따로 보이는가 */
const ORGANIZED = 3;

type Action = { label: string; onPress: () => void; muted?: boolean };
/** 에이전트가 집어 든 종이 한 장: 왜 집었는지(reason) · 무엇인지 · 할 수 있는 일 */
type Sheet = { key: string; reason: string; warn?: boolean; title: string; detail?: string; onPress: () => void; actions: Action[] };

const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

/**
 * 기능 ‘다시 집어 드릴게요’(features.repickHome): 홈에 흩어져 있던 에이전트 알림 넷을 종이 묶음 하나로 모은다.
 * 로고(내려놓은 종이의 모서리를 들어 다시 집는 모습)의 컨셉대로, 홈은 ‘맡기기 → 다시 집기’ 두 가지 일로 읽힌다:
 * 위의 적는 칸에 맡기고, 여기서 에이전트가 지금 볼 만한 것을 한 장씩 집어 준다. 옆으로 넘겨 본다.
 * 집는 순서: 확인이 필요한 것 → 방금 정리한 것 → 묶음에 넣어 둔 것 → 맡긴 지 오래된 것.
 * 종이마다 왜 집었는지를 맨 위에 적고, 그 자리에서 할 수 있는 일(열기·되돌리기·가 봤어요)을 아래에 둔다.
 * 집을 것이 없으면 그렇다고 한 줄로 말한다.
 */
export function PickDeck({ cards, review }: { cards: Card[]; review: ReviewList | 'unavailable' | null | undefined }) {
  const organized = useJustOrganized(cards);
  const reports = useFileReports();
  const old = useResurface(cards);
  const open = (id: string) => router.push({ pathname: '/material/[id]', params: { id } });

  const sheets: Sheet[] = [];
  for (const row of suggestionRows(review, null)) {
    sheets.push({
      key: row.key,
      reason: '확인이 필요해요',
      warn: true,
      title: row.title,
      detail: row.detail,
      onPress: row.onPress,
      actions: [{ label: '확인하기', onPress: row.onPress }],
    });
  }
  if (features.agentReport) {
    for (const card of organized.cards.slice(0, ORGANIZED)) {
      const same = card.targetId ? cards.filter((c) => c.targetId === card.targetId).length : 0;
      const view = () => {
        organized.clear();
        open(card.id);
      };
      sheets.push({
        key: `organized:${card.id}`,
        reason: '방금 정리했어요',
        title: nameOf(card),
        detail: [card.targetKind, card.region, same > 1 ? `이 대상의 ${same}번째 자료` : undefined].filter(Boolean).join(' · '),
        onPress: view,
        actions: [
          { label: '열어 보기', onPress: view },
          { label: '확인', onPress: organized.clear, muted: true },
        ],
      });
    }
  }
  for (const report of reports) {
    const view = () => {
      closeFileReport(report);
      router.push({ pathname: '/bundle/[id]', params: { id: report.bundleId } });
    };
    sheets.push({
      key: `filed:${report.bundleId}`,
      reason: '묶음에 넣어 두었어요',
      title: `‘${report.bundleName}’에 ${report.ids.length}개`,
      detail: report.names.join(' · '),
      onPress: view,
      actions: [
        { label: '묶음 보기', onPress: view },
        { label: '되돌리기', onPress: () => void undoFileReport(report) },
        { label: '확인', onPress: () => closeFileReport(report), muted: true },
      ],
    });
  }
  if (features.resurface) {
    for (const card of old.picked) {
      sheets.push({
        key: `old:${card.id}`,
        reason: `${relativeDay(card.savedAt)} 맡긴 것이에요`,
        title: nameOf(card),
        detail: [card.targetKind, card.region].filter(Boolean).join(' · '),
        onPress: () => open(card.id),
        actions: [
          { label: '열어 보기', onPress: () => open(card.id) },
          { label: doneLabel(card.targetType), onPress: () => old.checks.toggle(checkKey(card)) },
        ],
      });
    }
  }

  return (
    <View style={styles.block}>
      <View style={styles.head}>
        <AgentMark icon="spark" color={colors.statusInfoText} />
        <Text style={[type.heading, styles.primary, styles.flex]} accessibilityRole="header">
          다시 집어 드릴게요{sheets.length ? ` · ${sheets.length}` : ''}
        </Text>
        {features.resurface && old.more && (
          <Pressable onPress={old.next} accessibilityRole="button" accessibilityLabel="오래된 것 중 다른 것 보기" hitSlop={8}>
            <Text style={[type.label, styles.action]}>다른 것 보기</Text>
          </Pressable>
        )}
      </View>
      {sheets.length === 0 ? (
        <Text style={[type.caption, styles.muted]}>
          지금은 집어 드릴 것이 없어요. 맡겨 두시면 정리해 두었다가 때맞춰 다시 꺼내 드릴게요.
        </Text>
      ) : (
        // 한 장뿐이면 넘길 것이 없으니 화면 너비를 채운다.
        <ScrollView
          horizontal={sheets.length > 1}
          scrollEnabled={sheets.length > 1}
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.deck}
          keyboardShouldPersistTaps="handled"
        >
          {sheets.map((sheet) => (
            <View key={sheet.key} style={[styles.sheet, sheets.length === 1 && styles.single]} accessibilityLiveRegion="polite">
              <Pressable
                style={styles.body}
                onPress={sheet.onPress}
                accessibilityRole="button"
                accessibilityLabel={[sheet.reason, sheet.title, sheet.detail].filter(Boolean).join(', ')}
              >
                <Text style={[type.label, sheet.warn ? styles.warn : styles.info]}>{sheet.reason}</Text>
                <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
                  {sheet.title}
                </Text>
                {sheet.detail ? (
                  <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
                    {sheet.detail}
                  </Text>
                ) : null}
              </Pressable>
              <View style={styles.actions}>
                {sheet.actions.map((action) => (
                  <Pressable key={action.label} onPress={action.onPress} accessibilityRole="button" hitSlop={8}>
                    <Text style={[type.label, action.muted ? styles.muted : styles.action]}>{action.label}</Text>
                  </Pressable>
                ))}
              </View>
              {/* 로고처럼 들린 모서리(오른쪽 아래) */}
              <View style={styles.corner} pointerEvents="none" />
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

/** 종이 한 장의 너비(다음 장이 조금 보이게)와 들린 모서리의 크기 */
const SHEET_WIDTH = 264;
const CORNER = 22;

const styles = StyleSheet.create({
  flex: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  warn: { color: colors.statusWarnText },
  block: { gap: space.s8 },
  head: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  deck: { gap: space.s10 },
  sheet: {
    width: SHEET_WIDTH,
    backgroundColor: colors.bgPage,
    borderRadius: radius.targetCard,
    padding: space.s14,
    gap: space.s10,
    overflow: 'hidden',
    justifyContent: 'space-between',
  },
  single: { width: undefined, alignSelf: 'stretch' },
  body: { gap: space.s4 },
  // 들린 모서리와 겹치지 않게 오른쪽을 비운다.
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s16, paddingRight: CORNER },
  corner: {
    position: 'absolute',
    right: 0,
    bottom: 0,
    width: CORNER,
    height: CORNER,
    backgroundColor: colors.actionPrimary,
    borderTopLeftRadius: radius.control,
  },
});
