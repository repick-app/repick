import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable } from 'react-native';
import { fileNow } from './autoFile';
import { Band } from './design';
import { features } from './features';
import { type Card, cardTitle, PROCESSING_BADGE } from './materials';

/** 알림에 보일 자료 수 */
const SHOWN = 3;

/** 이 화면을 보는 동안 정리가 끝난 자료(최근에 끝난 것부터). 화면을 다시 열면 비어 있다. */
export function useJustOrganized(cards: Card[]) {
  const previous = useRef(new Map<string, string | undefined>());
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => {
    const finished = cards
      .filter((c) => previous.current.get(c.id) === PROCESSING_BADGE.processing && !c.badge)
      .map((c) => c.id);
    previous.current = new Map(cards.map((c) => [c.id, c.badge]));
    if (finished.length) setDone((ids) => [...finished, ...ids.filter((id) => !finished.includes(id))]);
    // 묶음에 자동으로 담기(features.autoFile): 방금 정리된 자료가 켜 둔 묶음의 추가 후보가 됐으면 바로 담는다.
    if (finished.length && features.autoFile) void fileNow();
  }, [cards]);
  const byId = new Map(cards.map((c) => [c.id, c]));
  return {
    cards: done.map((id) => byId.get(id)).filter((c): c is Card => !!c),
    clear: () => setDone([]),
  };
}

/** 한 줄 보고: ‘라멘 단보 — 음식점 · 일본 후쿠오카 텐진 · 이 대상의 2번째 자료’ */
export function reportLine(card: Card, all: Card[]) {
  const name = card.targets || cardTitle(card.preview, card.kind);
  const same = card.targetId ? all.filter((c) => c.targetId === card.targetId).length : 0;
  const detail = [card.targetKind, card.region, same > 1 ? `이 대상의 ${same}번째 자료` : undefined].filter(Boolean);
  return detail.length ? `${name} — ${detail.join(' · ')}` : name;
}

/**
 * 기능 ‘방금 정리 알림’(features.agentReport): 화면을 보는 동안 정리가 끝난 자료를 무엇으로 정리했는지 한 줄씩 알린다.
 * 누르면 그 자료(여러 건이면 가장 최근 것)로 가고 알림은 사라진다. 푸시가 아니라 앱 안 표시다.
 */
export function AgentReport({ cards }: { cards: Card[] }) {
  const report = useJustOrganized(cards);
  if (!features.agentReport || !report.cards.length) return null;
  const lines = report.cards.slice(0, SHOWN).map((c) => reportLine(c, cards));
  if (report.cards.length > SHOWN) lines.push(`외 ${report.cards.length - SHOWN}건`);
  return (
    <Pressable
      onPress={() => {
        const first = report.cards[0];
        report.clear();
        router.push({ pathname: '/material/[id]', params: { id: first.id } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`방금 정리했어요. ${lines.join(', ')}`}
    >
      <Band row tone="info" icon="spark" title="방금 정리했어요" body={lines.join('\n')} />
    </Pressable>
  );
}
