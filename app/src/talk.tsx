import { router, useFocusEffect } from 'expo-router';
import { type ComponentRef, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { Image, Keyboard, KeyboardAvoidingView, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { briefCounts } from './agentBrief';
import { AgentMark } from './agentMark';
import { useJustOrganized } from './agentReport';
import { suggestionRows } from './aiSuggestions';
import { useHideSave } from './app/(tabs)/_layout';
import { askItems } from './askFind';
import { closeFileReport, type FileReport, undoFileReport, useFileReports } from './autoFile';
import { findAsk, parseAsk } from './core/ask';
import { briefText } from './core/brief';
import { relativeDay } from './core/days';
import { store } from './core/expo';
import { noteToMaterial } from './core/quickNote';
import { SaveError } from './core/store';
import { REPLY, type ReplyState, threadOf } from './core/talk';
import { BottomSheet, Logo } from './design';
import { useFacets } from './facets';
import { Icon, type IconName } from './icons';
import { BudgetBanner, type Card, cardTitle, CompactRow, dayGroup, OfflineBanner, PROCESSING_BADGE, useMaterials, useReview } from './materials';
import { NoteAware } from './noteAware';
import { pickPhotos } from './photos';
import { PickDeck } from './picks';
import { useResurface } from './resurface';
import { ShareHowSheet } from './saveWays';
import { DeviceFullSheet } from './saving';
import { colors, disabledOpacity, radius, screenTop, size, space, type } from './ui';

/** 대화에 놓는 최근 자료 수. 그 전 것은 보관함에서 본다. */
const SHOWN = 12;
/** 찾은 답에 바로 보이는 자료 수 */
const ANSWER_ROWS = 3;

/** 물어본 것 한 번(찾기). 앱을 쓰는 동안만 대화에 남는다. */
type Ask = { key: string; at: number; text: string; ids: string[]; understood: string[] };

const nameOf = (card: Card) => card.targets || cardTitle(card.preview, card.kind);

function stateOf(card: Card): ReplyState {
  if (!card.badge) return 'done';
  if (card.badge === PROCESSING_BADGE.processing) return 'processing';
  if (card.badge === PROCESSING_BADGE.waiting_budget) return 'waiting';
  if (card.badge === PROCESSING_BADGE.problem) return 'problem';
  return card.badge === '보내는 중' ? 'sending' : 'device';
}

/**
 * 기능 ‘대화 홈’(features.talkHome): 홈을 에이전트와 주고받는 대화로 바꾼다.
 * - 화면은 대화 한 줄기다. 내가 맡긴 것은 오른쪽 말풍선, 에이전트가 한 일(맡았어요 → 정리해 두었어요, 찾은 답, 묶음에 넣어 둔 일)은
 *   왼쪽 종이로 시간순으로 쌓인다. 가장 최근 것이 맨 아래다.
 * - 적는 칸은 메신저처럼 화면 아래에 붙는다. 적고 ‘맡기기’를 누르면 맡기고, ‘찾기’를 누르면 에이전트가 그 자리에서 답한다
 *   (기기에 있는 정리 값에서 바로 찾는다. 원문까지는 답의 ‘모두 보기’로 다시 찾기 화면에서 찾는다).
 * - 에이전트가 먼저 꺼낼 것(확인할 내용·오래된 것)은 적는 칸 바로 위 한 줄로 알리고, 누르면 종이 묶음이 열린다.
 * 대화는 따로 저장하지 않는다. 맡긴 자료 목록에서 다시 만들고, 물어본 것만 앱을 쓰는 동안 기억한다.
 */
export function TalkHome() {
  const insets = useSafeAreaInsets();
  const cards = useMaterials();
  const facets = useFacets(true, cards.filter((c) => c.badge).length);
  const review = useReview();
  const reports = useFileReports();
  // 방금 정리가 끝난 자료가 있으면 자동 담기를 돌린다(useJustOrganized가 한다). 결과는 대화에 그대로 보인다.
  useJustOrganized(cards);
  const [asks, setAsks] = useState<Ask[]>([]);
  const [picksOpen, setPicksOpen] = useState(false);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const hideSave = useHideSave();
  useFocusEffect(
    useCallback(() => {
      hideSave(true);
      return () => hideSave(false);
    }, [hideSave]),
  );

  const turns = threadOf(cards, asks, SHOWN, (time) => dayGroup(new Date(time).toISOString()));
  const byId = new Map(cards.map((c) => [c.id, c]));
  const brief = briefText(briefCounts(cards));
  const bottom = () => scroll.current?.scrollToEnd({ animated: true });
  // 새 말이 생기면 맨 아래(가장 최근)로 내려간다.
  useEffect(() => {
    const timer = setTimeout(bottom, 50);
    return () => clearTimeout(timer);
  }, [turns.length, reports.length]);

  function ask(text: string) {
    const parsed = parseAsk(text, new Date(), facets?.kindGroups ?? []);
    const hits = findAsk(askItems(cards, facets), parsed, text);
    setAsks((list) => [...list, { key: `ask:${Date.now()}`, at: Date.now(), text, ids: hits.map((h) => h.id), understood: parsed.understood }]);
  }

  return (
    <KeyboardAvoidingView style={[styles.screen, { paddingTop: screenTop(insets.top) }]} behavior="padding">
      <View style={styles.header}>
        <Logo variant="home" />
        <View style={styles.flex} />
        <Pressable onPress={() => router.push('/search')} accessibilityRole="button" accessibilityLabel="다시 찾기 화면 열기" hitSlop={8}>
          <Icon name="search-alt" color={colors.textPrimary} size={size.icon} />
        </Pressable>
        <Pressable onPress={() => router.push('/settings')} accessibilityRole="button" accessibilityLabel="설정" hitSlop={8}>
          <Icon name="account" color={colors.textPrimary} size={size.icon} />
        </Pressable>
      </View>
      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.thread}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: false })}
      >
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        {cards.length > SHOWN && (
          <Pressable onPress={() => router.navigate('/library')} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.action, styles.center]}>이전에 맡긴 자료 {cards.length - SHOWN}개는 보관함에서 보기</Text>
          </Pressable>
        )}
        {/* 에이전트의 첫 말: 지금 맡고 있는 것과 하고 있는 일 */}
        <Said>
          <Text style={[type.bodyStrong, styles.primary]}>{brief.title}</Text>
          <Text style={[type.caption, styles.secondary]}>{brief.line}</Text>
          <Pressable onPress={() => router.navigate('/agent')} accessibilityRole="button" hitSlop={8}>
            <Text style={[type.label, styles.action]}>제가 일하는 방식 · 내 정리 기준 ›</Text>
          </Pressable>
        </Said>
        {turns.map((turn) =>
          turn.type === 'day' ? (
            <Text key={turn.key} style={[type.caption, styles.muted, styles.center]} accessibilityRole="header">
              {turn.label}
            </Text>
          ) : turn.type === 'material' ? (
            <View key={turn.key} style={styles.pair}>
              <Given card={turn.material} />
              <Organized card={turn.material} bundles={facets?.byId.get(turn.material.id)?.bundles.map((b) => b.name) ?? []} />
            </View>
          ) : (
            <View key={turn.key} style={styles.pair}>
              <View style={styles.mine}>
                <Text style={[type.body, styles.onAction]}>{turn.event.text}</Text>
              </View>
              <Answer ask={turn.event} cards={turn.event.ids.map((id) => byId.get(id)).filter((c): c is Card => !!c)} />
            </View>
          ),
        )}
        {reports.map((report) => (
          <Filed key={report.bundleId} report={report} />
        ))}
      </ScrollView>
      <Nudge cards={cards} review={review} onOpen={() => setPicksOpen(true)} />
      <Composer cards={cards} onAsk={ask} onSaved={bottom} />
      <BottomSheet visible={picksOpen} onClose={() => setPicksOpen(false)} dense>
        <PickDeck cards={cards} review={review} />
      </BottomSheet>
    </KeyboardAvoidingView>
  );
}

/** 에이전트가 한 말: 왼쪽에 에이전트 표시, 흰 종이 */
function Said({ children, onPress, label, wide }: { children: ReactNode; onPress?: () => void; label?: string; wide?: boolean }) {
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

/** 내가 맡긴 것: 오른쪽 말풍선. 글은 맡긴 그대로(메모 앞부분·링크 주소), 사진은 작게 */
function Given({ card }: { card: Card }) {
  const open = () => router.push({ pathname: '/material/[id]', params: { id: card.id } });
  if (card.kind === 'image' && card.image) {
    return (
      <Pressable style={styles.photo} onPress={open} accessibilityRole="button" accessibilityLabel="맡긴 사진 열기">
        <Image source={card.image} style={StyleSheet.absoluteFill} accessibilityIgnoresInvertColors />
      </Pressable>
    );
  }
  const text = card.given || cardTitle(card.preview, card.kind);
  return (
    <Pressable style={styles.mine} onPress={open} accessibilityRole="button" accessibilityLabel={`맡긴 ${card.kind === 'link' ? '링크' : '메모'}: ${text}`}>
      <Text style={[type.body, styles.onAction]} numberOfLines={3}>
        {text}
      </Text>
    </Pressable>
  );
}

/** 에이전트의 답: 그 자료를 지금 어떻게 했는지. 정리했으면 무엇으로 정리했는지 */
function Organized({ card, bundles }: { card: Card; bundles: string[] }) {
  const state = stateOf(card);
  const detail = [card.targetKind, card.region].filter(Boolean).join(' · ');
  return (
    <Said
      onPress={() => router.push({ pathname: '/material/[id]', params: { id: card.id } })}
      label={[REPLY[state], state === 'done' ? nameOf(card) : '', detail].filter(Boolean).join(', ')}
    >
      <Text style={[type.label, state === 'problem' ? styles.danger : styles.info]}>{REPLY[state]}</Text>
      {state === 'done' && (
        <>
          <Text style={[type.bodyStrong, styles.primary]} numberOfLines={2}>
            {nameOf(card)}
          </Text>
          {detail ? <Text style={[type.caption, styles.secondary]}>{detail}</Text> : null}
          {bundles.length > 0 && <Text style={[type.caption, styles.info]}>묶음 · {bundles.join(' · ')}</Text>}
        </>
      )}
    </Said>
  );
}

/** 물어본 것에 대한 답: 몇 개를 집었는지, 어떻게 알아들었는지, 앞의 몇 개. 나머지와 원문 찾기는 다시 찾기 화면에서 */
function Answer({ ask, cards }: { ask: Ask; cards: Card[] }) {
  const more = () => router.push({ pathname: '/search', params: { q: ask.text } });
  return (
    <Said wide>
      <Text style={[type.label, styles.info]}>
        {cards.length ? `자료 ${cards.length}개를 집었어요` : '정리한 값에서는 찾지 못했어요'}
      </Text>
      {ask.understood.length > 0 && <Text style={[type.caption, styles.secondary]}>알아들은 말: {ask.understood.join(' · ')}</Text>}
      {cards.slice(0, ANSWER_ROWS).map((card) => (
        <CompactRow key={card.id} card={card} />
      ))}
      <Pressable onPress={more} accessibilityRole="button" hitSlop={8}>
        <Text style={[type.label, styles.action]}>
          {cards.length > ANSWER_ROWS ? `${cards.length}개 모두 보기 ›` : '원문·메모 속 글까지 찾아보기 ›'}
        </Text>
      </Pressable>
    </Said>
  );
}

/** 에이전트가 알아서 묶음에 담은 일(묶음에 자동으로 담기) */
function Filed({ report }: { report: FileReport }) {
  return (
    <Said wide>
      <Text style={[type.label, styles.info]}>묶음에 넣어 두었어요</Text>
      <Text style={[type.bodyStrong, styles.primary]}>
        ‘{report.bundleName}’에 {report.ids.length}개
      </Text>
      <Text style={[type.caption, styles.secondary]} numberOfLines={2}>
        {report.names.join(' · ')}
      </Text>
      <View style={styles.actions}>
        <Pressable
          onPress={() => {
            closeFileReport(report);
            router.push({ pathname: '/bundle/[id]', params: { id: report.bundleId } });
          }}
          accessibilityRole="button"
          hitSlop={8}
        >
          <Text style={[type.label, styles.action]}>묶음 보기</Text>
        </Pressable>
        <Pressable onPress={() => void undoFileReport(report)} accessibilityRole="button" hitSlop={8}>
          <Text style={[type.label, styles.action]}>되돌리기</Text>
        </Pressable>
        <Pressable onPress={() => closeFileReport(report)} accessibilityRole="button" accessibilityLabel="알림 닫기" hitSlop={8}>
          <Text style={[type.label, styles.muted]}>확인</Text>
        </Pressable>
      </View>
    </Said>
  );
}

/** 에이전트가 먼저 꺼낼 것이 있으면 적는 칸 위 한 줄로 알린다. 누르면 종이 묶음(다시 집어 드릴게요)이 열린다. */
function Nudge({ cards, review, onOpen }: { cards: Card[]; review: ReturnType<typeof useReview>; onOpen: () => void }) {
  const old = useResurface(cards);
  const asked = suggestionRows(review, null);
  const first = old.picked[0];
  const text = asked.length ? asked[0].title : first ? `${relativeDay(first.savedAt)} 맡긴 ‘${nameOf(first)}’, 다시 보실래요?` : '';
  if (!text) return null;
  const count = asked.length + old.picked.length;
  return (
    <Pressable style={styles.nudge} onPress={onOpen} accessibilityRole="button" accessibilityLabel={`${text}, 다시 집어 드릴 것 ${count}개 보기`}>
      <AgentMark small icon="spark-16" color={colors.actionPrimary} />
      <Text style={[type.label, styles.action, styles.shrink]} numberOfLines={1}>
        {text}
      </Text>
      <View style={styles.flex} />
      {count > 1 && <Text style={[type.label, styles.muted]}>외 {count - 1}</Text>}
      <Icon name="chev-alt" color={colors.actionPrimary} size={size.icon14} />
    </Pressable>
  );
}

type Failure = 'invalid' | 'failed' | 'device_full' | null;

/** 아래에 붙는 적는 칸: 왼쪽 ＋(사진·촬영·다른 앱), 가운데 글, 오른쪽 찾기·맡기기 */
function Composer({ cards, onAsk, onSaved }: { cards: Card[]; onAsk: (text: string) => void; onSaved: () => void }) {
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [waysOpen, setWaysOpen] = useState(false);
  const [shareOpen, setShareOpen] = useState(false);
  const note = noteToMaterial(text);
  const empty = !note || busy;

  async function save() {
    if (!note || busy) return;
    setBusy(true);
    try {
      await store.save(note);
      setText('');
      setFailure(null);
      onSaved();
    } catch (e) {
      // 적은 글은 지우지 않는다(다시 누르면 된다).
      setFailure(e instanceof SaveError && e.reason === 'device_full' ? 'device_full' : e instanceof SaveError && e.reason === 'invalid' ? 'invalid' : 'failed');
    } finally {
      setBusy(false);
    }
  }
  function find() {
    const asked = text.trim();
    if (!asked) return;
    onAsk(asked);
    setText('');
    Keyboard.dismiss();
  }

  return (
    <View style={styles.dock}>
      {failure === 'invalid' || failure === 'failed' ? (
        <Text style={[type.caption, styles.danger]} accessibilityLiveRegion="polite">
          {failure === 'invalid' ? '웹 주소(https://…)를 확인해 주세요.' : '맡지 못했어요. 적은 글은 그대로 두었어요.'}
        </Text>
      ) : (
        <NoteAware text={text} cards={cards} />
      )}
      <View style={styles.row}>
        <Pressable style={styles.round} onPress={() => setWaysOpen(true)} accessibilityRole="button" accessibilityLabel="사진·촬영·다른 앱에서 맡기기">
          <Icon name="plus" color={colors.textPrimary} size={size.iconSmall} />
        </Pressable>
        <View style={styles.field}>
          {/* 안내 글은 따로 겹쳐 놓는다(안드로이드의 여러 줄 입력은 한 줄짜리 안내 글을 위로 밀어 자른다). */}
          {!text && (
            <Text style={[type.body, styles.muted, styles.placeholder]} numberOfLines={1} importantForAccessibility="no" accessible={false}>
              맡기거나 물어보세요
            </Text>
          )}
          <TextInput
            style={[type.body, styles.input]}
            value={text}
            onChangeText={(value) => {
              setText(value);
              if (failure) setFailure(null);
            }}
            multiline
            autoCapitalize="none"
            accessibilityLabel="맡길 것 적기 또는 찾을 것 묻기"
            accessibilityHint="맡기거나 물어보세요"
          />
        </View>
        <Pressable
          style={[styles.round, !text.trim() && styles.disabled]}
          onPress={find}
          disabled={!text.trim()}
          accessibilityRole="button"
          accessibilityLabel="찾기"
          accessibilityState={{ disabled: !text.trim() }}
        >
          <Icon name="search-alt" color={colors.actionPrimary} size={size.iconSmall} />
        </Pressable>
        <Pressable
          style={[styles.send, empty && styles.disabled]}
          onPress={() => void save()}
          disabled={empty}
          accessibilityRole="button"
          accessibilityLabel="맡기기"
          accessibilityState={{ disabled: empty }}
        >
          <Text style={[type.label, styles.onAction]}>맡기기</Text>
        </Pressable>
      </View>
      <BottomSheet visible={waysOpen} onClose={() => setWaysOpen(false)} title="다른 것 맡기기" dense>
        <Way
          icon="image"
          label="사진·캡처"
          detail="사진첩의 캡처와 사진"
          onPress={async () => {
            setWaysOpen(false);
            if (await pickPhotos()) router.push('/save-photos');
          }}
        />
        <Way
          icon="camera"
          label="촬영"
          detail="지금 보고 있는 것을 찍어 맡기기"
          onPress={() => {
            setWaysOpen(false);
            router.push('/camera');
          }}
        />
        <Way
          icon="download"
          label="다른 앱에서"
          detail="보고 있는 앱의 공유 버튼으로 맡기는 방법"
          onPress={() => {
            setWaysOpen(false);
            setShareOpen(true);
          }}
        />
      </BottomSheet>
      <ShareHowSheet visible={shareOpen} onClose={() => setShareOpen(false)} />
      <DeviceFullSheet visible={failure === 'device_full'} onClose={() => setFailure(null)} />
    </View>
  );
}

function Way({ icon, label, detail, onPress }: { icon: IconName; label: string; detail: string; onPress: () => void | Promise<void> }) {
  return (
    <Pressable style={styles.way} onPress={() => void onPress()} accessibilityRole="button" accessibilityLabel={`${label}, ${detail}`}>
      <View style={styles.wayIcon}>
        <Icon name={icon} color={colors.actionPrimary} size={size.icon22} />
      </View>
      <View style={styles.flex}>
        <Text style={[type.bodyStrong, styles.primary]}>{label}</Text>
        <Text style={[type.caption, styles.muted]}>{detail}</Text>
      </View>
      <Icon name="chev-alt" color={colors.textMuted} size={size.iconSmall} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  shrink: { flexShrink: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  action: { color: colors.actionPrimary },
  info: { color: colors.statusInfoText },
  danger: { color: colors.statusDangerText },
  onAction: { color: colors.textOnAction },
  center: { textAlign: 'center' },
  screen: { flex: 1, backgroundColor: colors.bgGround },
  header: { flexDirection: 'row', alignItems: 'center', gap: space.s16, paddingHorizontal: space.s16, paddingBottom: space.s10 },
  thread: { paddingHorizontal: space.s16, paddingVertical: space.s12, gap: space.s14 },
  // 맡긴 것과 그에 대한 답을 한 쌍으로 가깝게 둔다.
  pair: { gap: space.s6 },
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
  photo: {
    alignSelf: 'flex-end',
    width: size.shareTileWidth,
    height: size.shareTileHeight,
    borderRadius: radius.targetCard,
    overflow: 'hidden',
    backgroundColor: colors.bgWallpaper,
  },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.s16, paddingTop: space.s2 },
  nudge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.s6,
    backgroundColor: colors.statusInfoBg,
    paddingHorizontal: space.s16,
    paddingVertical: space.s8,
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
  row: { flexDirection: 'row', alignItems: 'flex-end', gap: space.s8 },
  round: {
    width: size.rowIcon,
    height: size.rowIcon,
    borderRadius: radius.pill,
    backgroundColor: colors.statusNeutralBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  // 한 줄로 시작해 적는 만큼 늘어나고, 넉 줄을 넘으면 칸 안에서 넘겨 본다.
  field: { flex: 1, minHeight: size.rowIcon, backgroundColor: colors.bgGround, borderRadius: radius.sheet, justifyContent: 'center' },
  placeholder: { position: 'absolute', left: space.s14, right: space.s14 },
  input: {
    minHeight: size.rowIcon,
    maxHeight: 96,
    paddingHorizontal: space.s14,
    paddingVertical: space.s8,
    color: colors.textPrimary,
    // 한 줄일 때 글이 칸 가운데에 오게 한다(안드로이드의 여러 줄 입력은 위에 붙는다).
    textAlignVertical: 'center',
  },
  send: {
    height: size.rowIcon,
    borderRadius: radius.pill,
    backgroundColor: colors.actionPrimary,
    paddingHorizontal: space.s14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disabled: { opacity: disabledOpacity },
  way: { flexDirection: 'row', alignItems: 'center', gap: space.s12, paddingVertical: space.s10 },
  wayIcon: {
    width: size.optionIcon,
    height: size.optionIcon,
    borderRadius: radius.control,
    backgroundColor: colors.statusInfoBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
