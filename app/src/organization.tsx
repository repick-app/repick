import { router } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Band, Button, Chip, StatusBadge } from './design';
import { features } from './features';
import { Icon } from './icons';
import { openPlaceMap } from './placeMap';
import type { LinkWork, Organization, Proposal } from './core/store';
import { enrichable } from './enrich';
import { SimpleInfoCard } from './simpleInfo';
import { colors, radius, size, space, type } from './ui';

type Value = NonNullable<Organization['descriptiveTitle']>;
type Item = Organization['items'][number];

/** 근거 종류. 사용자 값은 ‘내가 수정함’으로 따로 보인다. */
export const BASIS: Record<Value['basis'], string> = {
  original: '원본에서 읽음',
  inferred: 'AI 추정',
  searched: '검색 근거',
  user: '내가 수정함',
};

export const AXIS: Record<string, string> = { kind: '종류', topic: '주제', region: '지역' };

const FIELD: Record<Proposal['field'], string> = {
  descriptive_title: '제목',
  summary: '요약',
  page_kind: '페이지 종류',
  source_title: '출처 제목',
  source_author: '출처 작성자',
  source_url: '출처 주소',
  target_name: '이름',
  identity_unit: '구분',
  target_type: '대상 종류',
  keyword: '키워드',
  classification: '분류',
  attribute: '속성',
};

/** 제안이 바꾸려는 칸 이름(‘지역’, ‘분위기’, ‘제목’) */
export const fieldLabel = (p: Proposal) =>
  p.field === 'classification' ? (AXIS[p.key] ?? p.key) : p.field === 'attribute' ? p.key : FIELD[p.field];

/**
 * 확인할 내용 한 줄: ‘가방 연결 확인 · 후보 2개’ / ‘오름결 카페 지역 변경 제안’ / ‘자료 제목 변경 제안’.
 * 연결 할 일은 linkItemId가 있어 그 항목의 연결 비교로 갈 수 있다.
 */
export function reviewSummaries(org: Organization): { key: string; text: string; linkItemId?: string }[] {
  const links = org.items
    .filter((i) => i.link?.state === 'candidates' || i.link?.state === 'held' || i.link?.needsConfirmation)
    .map((i) => {
      const name = i.name?.value || '이름 없는 대상';
      return {
        key: `link:${i.id}`,
        linkItemId: i.id,
        text: i.link?.needsConfirmation
          ? `${name} 연결 확인 필요 · 지금 연결과 다른 근거`
          : i.link?.state === 'candidates'
            ? `${name} 연결 확인 · 후보 ${i.link.candidateCount}개`
            : `${name} 연결 보류 · 구분 단서 부족`,
      };
    });
  return [...links, ...proposalSummaries(org).map((p) => ({ key: `value:${p.itemId ?? 'material'}`, text: p.text }))];
}

function proposalSummaries(org: Organization): { itemId: string | null; text: string }[] {
  const line = (scope: string, proposals: Proposal[]) =>
    `${scope} ${[...new Set(proposals.map(fieldLabel))].join('·')} ${
      proposals.some((p) => p.state === 'proposed') ? '변경 제안' : '충돌'
    }`;
  return [
    ...(org.proposals.length ? [{ itemId: null, text: line('자료', org.proposals) }] : []),
    ...org.items
      .filter((i) => i.proposals.length)
      .map((i) => ({ itemId: i.id, text: line(i.name?.value || '이름 없는 대상', i.proposals) })),
  ];
}

/** 분석 B 결과 구분. 서로 다르게 보이게 한다. */
const SEARCH: Record<NonNullable<Item['searchOutcome']>, string> = {
  search_resolved: '검색으로 확인함',
  search_ambiguous: '검색 결과가 여러 후보',
  search_no_candidates: '검색해도 찾지 못함',
  search_failed: '검색하지 못함',
};

/** 검색 근거 값의 근거 링크 */
function EvidenceLinks({ value }: { value?: Pick<Value, 'basis' | 'evidence'> | null }) {
  if (!value || value.basis !== 'searched' || value.evidence.length === 0) return null;
  return (
    <View style={styles.links}>
      {value.evidence.map((e) => (
        <Pressable key={e.refNo} onPress={() => Linking.openURL(e.url).catch(() => {})} accessibilityRole="link">
          <Text style={[type.caption, { color: colors.actionPrimary }]} numberOfLines={1}>
            근거 {e.refNo} · {e.title || e.url}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

/** 제안이 바꾸려는 칸의 지금 값 */
function currentOf(p: Proposal, scope: { values: Value[]; single: Record<string, Value | null | undefined> }) {
  if (p.field in scope.single) {
    const v = scope.single[p.field];
    return v ? [v] : [];
  }
  return scope.values.filter((v) => v.key === p.key);
}

/** 같은 칸(field·key)의 제안끼리 묶는다. 제안은 칸 전체의 새 결과라 적용하면 칸이 이 값들로 바뀐다. */
function slots(proposals: Proposal[]) {
  const bySlot = new Map<string, Proposal[]>();
  for (const p of proposals) bySlot.set(`${p.field}|${p.key}`, [...(bySlot.get(`${p.field}|${p.key}`) ?? []), p]);
  return [...bySlot.values()];
}

export type Decide = (itemId: string | null, decision: 'keep' | 'apply') => void;

const itemName = (item: Item) => item.name?.value || '이름 없는 대상';

/**
 * 한 범위(자료 전체 / 항목 하나)의 변경 제안·충돌 값 카드(E 33:176, N4 58:776). 적용하기 전까지 지금 값은 그대로다.
 * ‘지금 값 유지’를 고르면 같은 근거로 다시 묻지 않는다. ‘내가 수정함’은 자료 값이면 중립(E), 항목 값이면 정보(N4).
 */
function ProposalCard({
  item,
  proposals,
  scope,
  onDecide,
  pending,
}: {
  item?: Item;
  proposals: Proposal[];
  scope: { values: Value[]; single: Record<string, Value | null | undefined> };
  onDecide?: Decide;
  pending?: { itemId: string | null; failed: boolean } | null;
}) {
  if (proposals.length === 0) return null;
  const itemId = item?.id ?? null;
  // 한 번에 한 범위만 처리한다(다른 범위의 응답이 실패 표시를 덮지 않게).
  const busy = !!pending && !pending.failed;
  const fields = [...new Set(proposals.map(fieldLabel))].join('·');
  return (
    <View style={styles.card} accessibilityLiveRegion="polite">
      <Text style={[type.label, styles.muted]}>{item ? `${itemName(item)} · ${fields}` : fields}</Text>
      {slots(proposals).map((group) => {
        const p = group[0];
        const now = currentOf(p, scope);
        return (
          <View key={p.id} style={styles.proposalSlot}>
            <View style={styles.between}>
              <Text style={[type.body, styles.grow, styles.primary]}>{now.length ? now.map((v) => v.value).join(', ') : '없음'}</Text>
              {now.some((v) => v.basis === 'user') && <StatusBadge tone={item ? 'info' : 'neutral'} label={BASIS.user} />}
            </View>
            <View style={styles.proposalBox}>
              <Text style={[type.body, styles.primary]}>
                {p.state === 'conflict' ? '충돌하는 값' : '새 제안'} · {group.map((v) => v.value).join(', ')}
              </Text>
              <Text style={[type.caption, styles.muted]}>
                다시 분석한 결과예요 · {[...new Set(group.map((v) => BASIS[v.basis]))].join(', ')}. 적용하기 전까지 지금 값은 그대로예요.
              </Text>
              {group.map((v) => (
                <EvidenceLinks key={v.id} value={v} />
              ))}
              {onDecide && (
                <View style={styles.actions}>
                  <Button kind="secondary" label="지금 값 유지" style={styles.grow} disabled={busy} onPress={() => onDecide(itemId, 'keep')} />
                  {/* 추천과 승인(features.agentApprove): 에이전트의 추천을 받아들이는 버튼은 어디서나 ‘승인’이다. */}
                  <Button label={features.agentApprove ? '승인' : '제안 적용'} style={styles.grow} disabled={busy} onPress={() => onDecide(itemId, 'apply')} />
                </View>
              )}
            </View>
          </View>
        );
      })}
      {pending?.itemId === itemId && pending.failed && (
        <Text style={[type.caption, { color: colors.statusDangerText }]}>반영하지 못했어요. 지금 값은 그대로예요. 다시 눌러 주세요.</Text>
      )}
    </View>
  );
}

/** 항목 줄 아래의 연결 설명(Caption)과 확인이 필요한 연결 배지 */
function linkText(link: Item['link'], name: string) {
  if (!link || link.state !== 'linked' || !link.targetId) return '아직 연결하지 않았어요';
  const target = link.targetName && link.targetName !== name ? `${link.targetName} · ` : '';
  const count = `같은 대상의 자료 ${link.materialCount ?? 1}개`;
  return `${target}${link.reason ? `${count} · ${link.reason}` : `${count} 보기`}`;
}

/** 연결 설명 줄의 접근성 이름(예전 ‘… 같은 대상의 자료 n개 보기 ›’ 링크 이름) */
function linkName(link: Item['link']) {
  if (!link) return undefined;
  const line = `${link.targetName ? `${link.targetName} · ` : ''}같은 대상의 자료 ${link.materialCount ?? 1}개 보기 ›`;
  return link.reason ? `${line}, ${link.reason}` : line;
}

function linkBadge(link: Item['link']) {
  if (!link) return null;
  if (link.state === 'linked') return link.needsConfirmation ? '연결 확인 필요 · 지금 연결과 다른 근거가 나왔어요' : null;
  if (link.state === 'candidates') return `연결 확인 필요 · 후보 ${link.candidateCount}개`;
  if (link.state === 'held') return '연결 보류 · 구분 단서가 부족해요';
  return null;
}

/** 항목 행동 줄의 글자 단추(N1 57:738): 앞 단추는 연필 + action/primary, 뒤는 text/secondary */
export function ActionText({ label, onPress, pencil, edit }: { label: string; onPress: () => void; pencil?: boolean; edit?: boolean }) {
  return (
    // edit: 예전 ‘✎ …’ 수정 링크였던 단추라 접근성 이름을 그대로 둔다.
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={edit ? `✎ ${label}` : undefined} hitSlop={8} style={styles.action}>
      {pencil && <Icon name="pencil" color={colors.actionPrimary} size={size.icon14} />}
      <Text style={[type.label, { color: pencil ? colors.actionPrimary : colors.textSecondary }]}>{label}</Text>
    </Pressable>
  );
}

// [로컬 시연 전용 — 커밋 금지] 대상 요약 카드: 핵심 정보 최대 3줄(이름표 + 값), 나머지는 ‘자세한 정보’로 접는다.
const KEY_FACTS: [string[], string][] = [
  [['주소'], '주소'],
  [['영업시간'], '영업'],
  [['전화번호', '전화'], '전화'],
  [['할인가', '가격'], '가격'],
  [['배송'], '배송'],
  [['평'], '평'],
  [['특징'], '특징'],
  [['판매처'], '판매처'],
  [['색상'], '색상'],
];

function summarize(item: Item, kind?: string) {
  const name = item.name?.value ?? '';
  const region = item.classifications.find((c) => c.key === 'region')?.value;
  const seller = item.attributes.find((a) => a.key === '판매처')?.value;
  const unit = item.identityUnit?.value;
  // 구분 단위가 이름에 들어 있거나 주소처럼 다른 값과 겹치면 이름 줄에 다시 쓰지 않는다.
  const unitShown = unit && !name.includes(unit) && !item.attributes.some((a) => a.value.includes(unit)) ? unit : undefined;
  const title = [name || '이름을 확인하지 못한 대상', unitShown].filter(Boolean).join(' · ');
  const sub = [kind, region ?? seller].filter(Boolean).join(' · ');
  const used = new Set<string>();
  const facts: { label: string; value: string }[] = [];
  for (const [keys, label] of KEY_FACTS) {
    if (facts.length >= 3) break;
    const a = item.attributes.find((x) => keys.includes(x.key) && !used.has(`${x.key}:${x.value}`));
    if (!a || a.value === name || (label === '판매처' && sub.includes(a.value))) continue;
    used.add(`${a.key}:${a.value}`);
    facts.push({ label, value: a.value });
  }
  const more = [
    ...item.attributes.filter((a) => !used.has(`${a.key}:${a.value}`) && !(a.key === '판매처' && sub.includes(a.value))),
    ...item.classifications.filter((c) => c.key !== 'kind' && c.key !== 'region'),
  ].map((v) => ({ label: AXIS[v.key] ?? v.key, value: v.value }));
  return { title, sub, facts, more };
}

/**
 * 대상 항목 한 줄(D 33:106, D10 131:1482). 이름(종류 · 이름) + 연결 설명, 누르면 대상 상세(연결됨) 또는 연결 비교로 간다.
 * 이름을 알아내지 못한 항목은 알아낸 값을 표로 보인다(G 33:242).
 */
function ItemRow({
  item,
  readOnly,
  onEdit,
  onLink,
  onEnrich,
  work,
}: {
  item: Item;
  readOnly: boolean;
  onEdit?: () => void;
  onLink?: () => void;
  onEnrich?: () => void;
  work?: LinkWork['state'];
}) {
  const kind = item.classifications.find((c) => c.key === 'kind')?.value;
  const [open2, setOpen2] = useState(false);
  const sum = summarize(item, kind);
  const titleOld = [kind, item.name?.value || '이름을 확인하지 못한 대상', item.identityUnit?.value].filter(Boolean).join(' · ');
  const link = item.link;
  const linked = link?.state === 'linked' && link.targetId ? link.targetId : null;
  const open = work
    ? undefined
    : linked
      ? () => router.push({ pathname: '/target/[id]', params: { id: linked } })
      : link && link.state !== 'no_match'
        ? onLink
        : undefined;
  const badge = work ? null : linkBadge(link);
  // ‘지도’ 칩: 지도 정보가 있는 연결된 장소는 대상 상세의 위치 카드로 간다(D10 131:1482).
  // features.placeMap이면 이름이 있는 장소 항목 모두에 보이고, 누르면 네이버 지도를 바로 연다.
  const placeName = item.targetType === 'place' ? item.name?.value : undefined;
  const openMap =
    features.placeMap && placeName
      ? () => void openPlaceMap({ name: placeName, region: item.classifications.find((c) => c.key === 'region')?.value, targetId: linked })
      : linked && link?.mapKind
        ? () => router.push({ pathname: '/target/[id]', params: { id: linked } })
        : undefined;
  const facts = !item.name && item.status === 'undeterminable';
  const summary = !facts && !readOnly;
  const title = summary ? sum.title : titleOld;
  const values = [...item.classifications, ...item.attributes];
  // 이름 앞에 쓴 종류는 값 칩에서 뺀다(D 33:108 기준. N1은 칩에도 종류가 있다).
  const chips = values.filter((v) => !(v.key === 'kind' && v.value === kind));
  // 이름을 모르는 항목(G): 같은 칸의 값을 한 줄로 묶는다(종류: 와인 · 레드).
  const rows = [...new Set(values.map((v) => v.key))].map((key) => ({
    key,
    value: values.filter((v) => v.key === key).map((v) => v.value).join(' · '),
  }));

  const actions: { label: string; onPress: () => void; pencil?: boolean; edit?: boolean }[] = [];
  if (onEdit) actions.push({ label: '항목 정보 수정', onPress: onEdit, pencil: true, edit: true });
  if (onLink && !work && link?.state === 'linked' && !link.needsConfirmation) actions.push({ label: '다른 대상에 연결', onPress: onLink });
  if (onLink && !work && link?.state === 'no_match') actions.push({ label: '대상에 연결', onPress: onLink });
  if (onEnrich) actions.push({ label: '단서 더하기', onPress: onEnrich, edit: true });
  // 단순한 화면(features.simpleUi): ‘자세한 정보’가 있는 대상은 수정·연결 버튼을 편 뒤에만 보인다(단서 더하기는 늘 보인다).
  const foldable = features.simpleUi && summary && (sum.more.length > 0 || !!item.reason);
  const shownActions = foldable && !open2 ? actions.filter((a) => a.label === '단서 더하기') : actions;

  return (
    <View style={styles.item}>
      {!facts && (
      <View style={styles.itemRow}>
        <View style={styles.itemMain}>
          <Text style={[summary ? type.heading : type.bodyStrong, styles.primary]}>{title}</Text>
          {summary && !!sum.sub && <Text style={[type.caption, styles.muted]}>{sum.sub}</Text>}
          {/* 누르는 곳은 연결 설명 줄뿐이다(이름 줄은 누르지 않는다). 연결 확인·보류는 아래 배지가 연결 비교로 간다. */}
          {linked ? (
            <Pressable
              onPress={() => router.push({ pathname: '/target/[id]', params: { id: linked } })}
              accessibilityRole="link"
              accessibilityLabel={linkName(link)}
            >
              <Text style={[type.caption, styles.muted]}>{linkText(link, item.name?.value ?? '')}</Text>
            </Pressable>
          ) : (
            !readOnly && <Text style={[type.caption, styles.muted]}>{linkText(link, item.name?.value ?? '')}</Text>
          )}
        </View>
        {openMap && <Chip variant="map" icon="map-pin" label="지도" accessibilityLabel="지도" hitSlop={8} onPress={openMap} />}
        {/* 지도 칩이 있는 줄은 화살표 없이 칩만 둔다(D10 131:1482). */}
        {open && !openMap && <Icon name="chev" color={colors.textMuted} size={size.iconSmall} />}
      </View>
      )}
      {work && <StatusBadge tone={work === 'applying' ? 'info' : 'danger'} label={work === 'applying' ? '반영 중' : '반영 실패'} />}
      {badge &&
        (onLink ? (
          <Pressable onPress={onLink} accessibilityRole="button" style={styles.self}>
            <StatusBadge tone="warn" label={badge} />
          </Pressable>
        ) : (
          <StatusBadge tone="warn" label={badge} />
        ))}
      {summary && sum.facts.map((f) => (
        <View key={f.label} style={styles.factRow}>
          <Text style={[type.caption, styles.muted, { width: size.labelColumnWide }]}>{f.label}</Text>
          <Text style={[type.body, styles.grow, styles.primary]}>{f.value}</Text>
        </View>
      ))}
      {summary && (sum.more.length > 0 || !!item.reason) && (
        <Pressable onPress={() => setOpen2(!open2)} accessibilityRole="button" hitSlop={8} style={styles.action}>
          <Text style={[type.label, styles.muted]}>
            {open2 ? '자세한 정보 접기' : `자세한 정보${sum.more.length ? ` ${sum.more.length}개` : ''}${foldable && actions.length > shownActions.length ? ' · 수정' : ''}`}
          </Text>
          <Icon name="down" color={colors.textMuted} size={size.icon14} />
        </Pressable>
      )}
      {summary && open2 && sum.more.map((f) => (
        <View key={`${f.label}:${f.value}`} style={styles.factRow}>
          <Text style={[type.caption, styles.muted, { width: size.labelColumnWide }]}>{f.label}</Text>
          <Text style={[type.caption, styles.grow, { color: colors.textSecondary }]}>{f.value}</Text>
        </View>
      ))}
      {summary ? null : facts
        ? rows.map((r) => (
            <View key={r.key} style={styles.factRow}>
              <Text style={[type.caption, styles.muted, styles.factLabel]}>{AXIS[r.key] ?? r.key}</Text>
              <Text style={[type.body, styles.grow, styles.primary]}>{r.value}</Text>
            </View>
          ))
        : chips.length > 0 &&
          (readOnly ? (
            // 오프라인 사본은 값을 한 줄로 보인다(B2 120:1097).
            <Text style={[type.caption, { color: colors.textSecondary }]}>{chips.map((v) => (v.key in AXIS ? v.value : `${v.key} ${v.value}`)).join(' · ')}</Text>
          ) : (
            <View style={styles.chips}>
              {chips.map((v) => (
                <Chip
                  key={`${v.key}:${v.value}`}
                  compact
                  variant={v.basis === 'user' ? 'info' : 'neutral'}
                  label={v.value}
                  accessibilityRole="text"
                  accessibilityLabel={`${AXIS[v.key] ?? v.key} ${v.value}`}
                  disabled
                />
              ))}
              {chips.some((v) => v.basis === 'user') && <StatusBadge tone="info" label={BASIS.user} />}
            </View>
          ))}
      {item.searchOutcome && <Text style={[type.caption, styles.muted]}>{SEARCH[item.searchOutcome]}</Text>}
      <EvidenceLinks value={item.name} />
      {values.map((v) => (
        <EvidenceLinks key={`${v.key}:${v.value}`} value={v} />
      ))}
      {item.reason && (!summary || open2) ? (
        <Text style={[type.caption, { color: facts ? colors.statusWarnText : colors.textMuted }]}>{item.reason}</Text>
      ) : null}
      {item.clues.some((c) => c.basis === 'user') && (
        <Text style={[type.caption, styles.muted]}>
          내가 더한 단서 · {item.clues.filter((c) => c.basis === 'user').map((c) => c.text).join(', ')}
        </Text>
      )}
      {shownActions.length > 0 && (
        <View style={styles.actionRow}>
          {shownActions.map((a, i) => (
            <View key={a.label} style={styles.actionRow}>
              {i > 0 && <Text style={[type.label, styles.muted]}>·</Text>}
              <ActionText {...a} />
            </View>
          ))}
        </View>
      )}
    </View>
  );
}

/** 이름 칸 44 + 값(정리된 정보 33:114) */
export function InfoRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.infoRow}>
      <Text style={[type.caption, styles.muted, styles.infoLabel]}>{label}</Text>
      <View style={styles.grow}>{children}</View>
    </View>
  );
}

/**
 * 자료 상세의 정리 내용: 이 자료에서 찾은 대상(D 33:104) → 묶음 안내 등(afterItems) → 정리된 정보(33:112) → 변경 제안.
 * 설명형 제목은 확인된 이름처럼 보이지 않게 설명 문장으로 보여 준다.
 * onEdit·onDecide·onLink가 없으면(최근 본 사본) 읽기 전용이다.
 */
export function OrganizationView({
  organization,
  onEdit,
  onDecide,
  onLink,
  onEnrich,
  linkWork,
  pending,
  memo,
  afterItems,
  problem,
}: {
  organization: Organization;
  onEdit?: (itemId: string | null) => void;
  onLink?: (itemId: string) => void;
  /** 아직 알아보지 못한 항목의 ‘단서 더하기’ */
  onEnrich?: (item: Item) => void;
  /** 항목별 반영 중·반영 실패인 연결 결정. 기존 연결 옆에 그 상태를 붙인다. */
  linkWork?: (itemId: string) => LinkWork | undefined;
  onDecide?: Decide;
  pending?: { itemId: string | null; failed: boolean } | null;
  /** 정리된 정보 카드의 메모 줄 */
  memo?: ReactNode;
  /** 대상 카드 바로 아래(N3 묶음 안내) */
  afterItems?: ReactNode;
  /** 처리 문제(F): ‘지금까지 정리된 정보’, 값은 text/secondary */
  problem?: boolean;
}) {
  const { descriptiveTitle, summary, keywords, classifications, items } = organization;
  const readOnly = !onEdit;
  const valueColor = { color: problem ? colors.textSecondary : colors.textPrimary };
  const allValues = [
    descriptiveTitle,
    summary,
    ...keywords,
    ...classifications,
    ...items.flatMap((i) => [i.name, i.identityUnit, ...i.classifications, ...i.attributes]),
  ].filter((v): v is Value => !!v);
  const bases = [...new Set(allValues.map((v) => BASIS[v.basis]))];
  const facts = items.length > 0 && items.every((i) => !i.name && i.status === 'undeterminable');
  const hasInfo = !!(descriptiveTitle || summary || keywords.length || classifications.length || memo || problem);
  return (
    <>
      {items.length > 0 && (
        <View style={styles.card}>
          <Text style={[type.label, styles.muted]}>
            {facts ? '알아낸 내용' : `이 자료에서 찾은 대상${items.length > 1 ? ` ${items.length}` : ''}`}
          </Text>
          {items.map((item, i) => (
            <View key={item.id} style={styles.itemWrap}>
              {i > 0 && <View style={styles.divider} />}
              <ItemRow
                item={item}
                readOnly={readOnly}
                onEdit={onEdit && (() => onEdit(item.id))}
                onLink={onLink && (() => onLink(item.id))}
                onEnrich={onEnrich && enrichable(item) ? () => onEnrich(item) : undefined}
                work={linkWork?.(item.id)?.state}
              />
            </View>
          ))}
        </View>
      )}
      {!features.simpleUi && items.some((i) => i.link?.state === 'linked' && i.link.targetId && i.link.mapKind) && (
        <Text style={[type.caption, styles.muted]}>
          ‘지도’는 지도 정보가 있는 장소 항목에만 보여요. 누르면 대상 상세의 위치 카드로 가요.
        </Text>
      )}
      {afterItems}
      {/* 단순한 화면: 제목·요약·메모만 보이고 나머지는 ‘자세히 · 수정’으로 편다(처리 문제 상태는 원래 카드). */}
      {hasInfo && features.simpleUi && !problem && (
        <SimpleInfoCard
          title={descriptiveTitle}
          summary={summary}
          classifications={classifications}
          keywords={keywords}
          memo={memo}
          bases={bases}
          onEdit={onEdit && (() => onEdit(null))}
        />
      )}
      {hasInfo && !(features.simpleUi && !problem) && (
        <View style={styles.card}>
          <View style={styles.between}>
            <Text style={[type.label, styles.muted, styles.grow]}>{problem ? '지금까지 정리된 정보' : '정리된 정보'}</Text>
            {onEdit && <ActionText label="수정" pencil edit onPress={() => onEdit(null)} />}
          </View>
          {descriptiveTitle && (
            <InfoRow label="제목">
              <View style={styles.between}>
                <Text style={[type.body, styles.grow, valueColor]} accessibilityLabel={`설명: ${descriptiveTitle.value}`}>
                  {descriptiveTitle.value}
                </Text>
                {descriptiveTitle.basis === 'user' && <StatusBadge tone="neutral" label={BASIS.user} />}
              </View>
            </InfoRow>
          )}
          {summary && (
            <InfoRow label="요약">
              <Text style={[type.body, valueColor]}>{summary.value}</Text>
            </InfoRow>
          )}
          {(classifications.length > 0 || problem) && (
            <InfoRow label="분류">
              <Text style={[type.body, valueColor]}>
                {classifications.length ? classifications.map((c) => c.value).join(' · ') : '아직 없음'}
              </Text>
            </InfoRow>
          )}
          {keywords.length > 0 && (
            <InfoRow label="키워드">
              <Text style={[type.body, valueColor]}>{keywords.map((k) => k.value).join(' · ')}</Text>
            </InfoRow>
          )}
          {memo}
          {bases.length > 0 && !problem && (
            <View style={styles.basisRow}>
              <Icon name="spark-16" color={colors.textMuted} />
              <Text style={[type.caption, styles.muted, styles.grow]}>정리 근거 · {bases.join(', ')}</Text>
            </View>
          )}
        </View>
      )}
      <ProposalCard
        proposals={organization.proposals}
        scope={{ values: [...keywords, ...classifications], single: { descriptive_title: descriptiveTitle, summary } }}
        onDecide={onDecide}
        pending={pending}
      />
      {items.map((item) => (
        <ProposalCard
          key={item.id}
          item={item}
          proposals={item.proposals}
          scope={{
            values: [...item.classifications, ...item.attributes],
            single: { target_name: item.name, identity_unit: item.identityUnit },
          }}
          onDecide={onDecide}
          pending={pending}
        />
      ))}
    </>
  );
}

/** 연결 반영 실패(J): 선택은 남아 있고 기존 정보는 그대로다. 다시 시도하거나 선택을 버린다. */
export function LinkFailedBanner({ name, onRetry, onCancel }: { name: string; onRetry: () => void; onCancel: () => void }) {
  // J 34:222
  return (
    <Band tone="danger" icon="alert-18" loose toneBody title={`${name} 연결을 반영하지 못했어요`} body="선택은 남아 있고, 기존 정보는 바뀌지 않았어요.">
      <View style={styles.failedActions}>
        <Button label="다시 시도" onPress={onRetry} style={styles.failedButton} />
        <Button kind="secondary" label="선택 취소" onPress={onCancel} style={styles.failedButton} />
      </View>
    </Band>
  );
}

const styles = StyleSheet.create({
  /** 흰 카드(D10 131:1490·B2 120:1098·B7 121:1106은 테두리 없음; 같은 상태를 두 번 그린 시안은 새 프레임을 따른다) */
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  primary: { color: colors.textPrimary },
  muted: { color: colors.textMuted },
  grow: { flex: 1 },
  self: { alignSelf: 'flex-start' },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  itemWrap: { gap: space.s8 },
  item: { gap: space.s6 },
  itemRow: { flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingVertical: space.s4 },
  itemMain: { flex: 1, gap: space.s2 },
  factRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  factLabel: { width: size.labelColumnXL },
  chips: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s6 },
  links: { gap: space.s2 },
  action: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s6 },
  infoRow: { flexDirection: 'row', alignItems: 'center', gap: space.s12 },
  infoLabel: { width: size.labelColumnWide },
  basisRow: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
  proposalSlot: { gap: space.s8 },
  proposalBox: { backgroundColor: colors.bgCard, borderRadius: radius.input, padding: space.s12, gap: space.s8 },
  actions: { flexDirection: 'row', gap: space.s8 },
  failedActions: { flexDirection: 'row', gap: space.s8 },
  failedButton: { flex: 1 },
});
