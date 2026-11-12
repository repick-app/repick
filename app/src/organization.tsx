import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LinkWork, Organization, Proposal } from './core/store';
import { enrichable } from './enrich';
import { colors } from './ui';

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

const STATUS: Record<Item['status'], string> = {
  identified: '식별',
  candidate: '후보',
  undeterminable: '판단 불가',
  not_needed: '해당 없음',
};

/** 분석 B 결과 구분. 서로 다르게 보이게 한다. */
const SEARCH: Record<NonNullable<Item['searchOutcome']>, string> = {
  search_resolved: '검색으로 확인함',
  search_ambiguous: '검색 결과가 여러 후보',
  search_no_candidates: '검색해도 찾지 못함',
  search_failed: '검색하지 못함',
};

function Basis({ value }: { value: Value }) {
  return (
    <>
      <Text style={value.basis === 'user' ? styles.mine : styles.basis}>{BASIS[value.basis]}</Text>
      {value.locationBased && <Text style={styles.location}>위치 근거</Text>}
    </>
  );
}

/** 검색 근거 값의 근거 링크 */
function EvidenceLinks({ value }: { value?: Pick<Value, 'basis' | 'evidence'> | null }) {
  if (!value || value.basis !== 'searched' || value.evidence.length === 0) return null;
  return (
    <View style={styles.links}>
      {value.evidence.map((e) => (
        <Pressable key={e.refNo} onPress={() => Linking.openURL(e.url).catch(() => {})} accessibilityRole="link">
          <Text style={styles.link} numberOfLines={1}>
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

/**
 * 한 범위(자료 전체 / 항목 하나)의 변경 제안·충돌 값. 적용하기 전까지 지금 값은 그대로다.
 * ‘지금 값 유지’를 고르면 같은 근거로 다시 묻지 않는다.
 */
function Proposals({
  itemId,
  proposals,
  scope,
  onDecide,
  pending,
}: {
  itemId: string | null;
  proposals: Proposal[];
  scope: { values: Value[]; single: Record<string, Value | null | undefined> };
  onDecide?: Decide;
  pending?: { itemId: string | null; failed: boolean } | null;
}) {
  if (proposals.length === 0) return null;
  // 한 번에 한 범위만 처리한다(다른 범위의 응답이 실패 표시를 덮지 않게).
  const busy = !!pending && !pending.failed;
  return (
    <View style={styles.proposal} accessibilityLiveRegion="polite">
      {slots(proposals).map((group) => {
        const p = group[0];
        const now = currentOf(p, scope);
        return (
          <View key={p.id} style={styles.proposalRow}>
            <View style={styles.row}>
              <Text style={styles.value}>
                {fieldLabel(p)} · 지금 {now.length ? now.map((v) => v.value).join(', ') : '없음'}
              </Text>
              {now.some((v) => v.basis === 'user') && <Text style={styles.mine}>{BASIS.user}</Text>}
            </View>
            <Text style={styles.proposed}>
              {p.state === 'conflict' ? '충돌하는 값' : '새 제안'} · {group.map((v) => v.value).join(', ')}
            </Text>
            <Text style={styles.basis}>
              다시 분석한 결과예요 · {[...new Set(group.map((v) => BASIS[v.basis]))].join(', ')}
            </Text>
            {group.map((v) => (
              <EvidenceLinks key={v.id} value={v} />
            ))}
          </View>
        );
      })}
      <Text style={styles.reason}>적용하기 전까지 지금 값은 그대로예요.</Text>
      {onDecide && (
        <View style={styles.actions}>
          <Pressable
            style={[styles.keep, busy && styles.dimmed]}
            disabled={busy}
            onPress={() => onDecide(itemId, 'keep')}
            accessibilityRole="button"
          >
            <Text style={styles.keepText}>지금 값 유지</Text>
          </Pressable>
          <Pressable
            style={[styles.apply, busy && styles.dimmed]}
            disabled={busy}
            onPress={() => onDecide(itemId, 'apply')}
            accessibilityRole="button"
          >
            <Text style={styles.applyText}>제안 적용</Text>
          </Pressable>
        </View>
      )}
      {pending?.itemId === itemId && pending.failed && (
        <Text style={styles.failed}>반영하지 못했어요. 지금 값은 그대로예요. 다시 눌러 주세요.</Text>
      )}
    </View>
  );
}

/**
 * 항목의 연결: 대상과 같은 대상의 자료 수·짧은 이유(확률 숫자 없음), 또는 확인·보류·미확인 상태.
 * onLink가 있으면 연결 비교(후보 확인·다른 대상에 연결·해제)로 간다.
 */
function LinkLine({ link, onLink, work }: { link?: Item['link']; onLink?: () => void; work?: LinkWork['state'] }) {
  // 반영 중·반영 실패면 기존 연결은 그대로 보이고 그 아래에 상태만 붙는다(그동안 다른 연결 동작은 숨긴다).
  if (work) {
    return (
      <View style={styles.linkRow}>
        <LinkLine link={link} />
        <Text style={work === 'applying' ? styles.applying : styles.applyFailed}>
          {work === 'applying' ? '반영 중' : '반영 실패'}
        </Text>
      </View>
    );
  }
  if (!link) return null;
  if (link.state === 'linked' && link.targetId) {
    const targetId = link.targetId;
    return (
      <View style={styles.linkRow}>
        <Pressable
          onPress={() => router.push({ pathname: '/target/[id]', params: { id: targetId } })}
          accessibilityRole="link"
          style={styles.linkRow}
        >
          <Text style={styles.linkText}>
            {link.targetName ? `${link.targetName} · ` : ''}같은 대상의 자료 {link.materialCount ?? 1}개 보기 ›
          </Text>
          {link.reason ? <Text style={styles.basis}>{link.reason}</Text> : null}
        </Pressable>
        {link.needsConfirmation && (
          <Pressable onPress={onLink} disabled={!onLink} accessibilityRole="button">
            <Text style={styles.confirm}>연결 확인 필요 · 지금 연결과 다른 근거가 나왔어요</Text>
          </Pressable>
        )}
        {onLink && !link.needsConfirmation && (
          <Pressable onPress={onLink} accessibilityRole="button" hitSlop={8}>
            <Text style={styles.editLink}>다른 대상에 연결</Text>
          </Pressable>
        )}
      </View>
    );
  }
  const text =
    link.state === 'candidates'
      ? `연결 확인 필요 · 후보 ${link.candidateCount}개`
      : link.state === 'held'
        ? '연결 보류 · 구분 단서가 부족해요'
        : '아직 연결하지 않았어요';
  return (
    <View style={styles.linkRow}>
      <Pressable onPress={onLink} disabled={!onLink || link.state === 'no_match'} accessibilityRole="button">
        <Text style={link.state === 'no_match' ? styles.basis : styles.confirm}>{text}</Text>
      </Pressable>
      {onLink && link.state === 'no_match' && (
        <Pressable onPress={onLink} accessibilityRole="button" hitSlop={8}>
          <Text style={styles.editLink}>대상에 연결</Text>
        </Pressable>
      )}
    </View>
  );
}

/** 지도 정보가 있는 장소 항목의 ‘지도’ 바로가기: 대상 상세의 위치 카드로 간다. */
function MapShortcut({ targetId }: { targetId: string }) {
  return (
    <Pressable
      style={styles.mapChip}
      onPress={() => router.push({ pathname: '/target/[id]', params: { id: targetId } })}
      accessibilityRole="button"
      accessibilityLabel="지도"
      hitSlop={8}
    >
      <Ionicons name="location-outline" size={14} color={colors.actionPrimary} />
      <Text style={styles.mapChipText}>지도</Text>
    </Pressable>
  );
}

function EditLink({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" hitSlop={8}>
      <Text style={styles.editLink}>✎ {label}</Text>
    </Pressable>
  );
}

/** 연결 반영 실패(J): 선택은 남아 있고 기존 정보는 그대로다. 다시 시도하거나 선택을 버린다. */
export function LinkFailedBanner({ name, onRetry, onCancel }: { name: string; onRetry: () => void; onCancel: () => void }) {
  return (
    <View style={styles.failedBox} accessibilityLiveRegion="polite">
      <Text style={styles.failedTitle}>ⓘ {name} 연결을 반영하지 못했어요</Text>
      <Text style={styles.failedBody}>선택은 남아 있고, 기존 정보는 바뀌지 않았어요.</Text>
      <View style={styles.failedActions}>
        <Pressable style={styles.failedRetry} onPress={onRetry} accessibilityRole="button">
          <Text style={styles.failedRetryText}>다시 시도</Text>
        </Pressable>
        <Pressable style={styles.failedCancel} onPress={onCancel} accessibilityRole="button">
          <Text style={styles.failedCancelText}>선택 취소</Text>
        </Pressable>
      </View>
    </View>
  );
}

/**
 * 자료 상세의 정리 내용. 설명형 제목은 확인된 이름처럼 보이지 않게 설명 문장으로 보여 준다.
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
}) {
  const { descriptiveTitle, summary, keywords, classifications, items } = organization;
  return (
    <View style={styles.box}>
      <View style={styles.row}>
        <Text style={styles.label}>정리된 정보 · 자료 전체</Text>
        {onEdit && <EditLink label="수정" onPress={() => onEdit(null)} />}
      </View>
      {descriptiveTitle && (
        <View style={styles.row}>
          <Text style={styles.description} accessibilityLabel={`설명: ${descriptiveTitle.value}`}>
            {descriptiveTitle.value}
          </Text>
          {descriptiveTitle.basis === 'user' && <Text style={styles.mine}>{BASIS.user}</Text>}
        </View>
      )}
      {summary && <Text style={styles.body}>{summary.value}</Text>}
      {(keywords.length > 0 || classifications.length > 0) && (
        <View style={styles.chips}>
          {[...classifications, ...keywords].map((k) => (
            <Text key={`${k.key}:${k.value}`} style={[styles.chip, k.basis === 'user' && styles.chipMine]}>
              {k.key ? `${AXIS[k.key] ?? k.key} ` : ''}
              {k.value}
            </Text>
          ))}
        </View>
      )}
      <Proposals
        itemId={null}
        proposals={organization.proposals}
        scope={{ values: [...keywords, ...classifications], single: { descriptive_title: descriptiveTitle, summary } }}
        onDecide={onDecide}
        pending={pending}
      />
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <View style={styles.row}>
            <Text style={styles.itemName}>
              {item.name?.value || '이름을 확인하지 못한 대상'}
              {item.identityUnit ? ` · ${item.identityUnit.value}` : ''}
            </Text>
            <Text style={styles.status}>{STATUS[item.status]}</Text>
            {item.link?.state === 'linked' && item.link.targetId && item.link.mapKind && (
              <MapShortcut targetId={item.link.targetId} />
            )}
          </View>
          <LinkLine link={item.link} onLink={onLink && (() => onLink(item.id))} work={linkWork?.(item.id)?.state} />
          {item.name && (
            <Text style={styles.basis}>
              이름 {BASIS[item.name.basis]}
              {item.identityUnit ? ` · 구분 ${BASIS[item.identityUnit.basis]}` : ''}
            </Text>
          )}
          {item.searchOutcome && <Text style={styles.search}>{SEARCH[item.searchOutcome]}</Text>}
          <EvidenceLinks value={item.name} />
          {item.reason ? <Text style={styles.reason}>{item.reason}</Text> : null}
          {item.clues.some((c) => c.basis === 'user') && (
            <Text style={styles.reason}>
              내가 더한 단서 · {item.clues.filter((c) => c.basis === 'user').map((c) => c.text).join(', ')}
            </Text>
          )}
          {[...item.classifications, ...item.attributes].map((v) => (
            <View key={`${v.key}:${v.value}`}>
              <View style={styles.row}>
                <Text style={styles.value}>
                  {AXIS[v.key] ?? v.key}: {v.value}
                </Text>
                <Basis value={v} />
              </View>
              <EvidenceLinks value={v} />
            </View>
          ))}
          <Proposals
            itemId={item.id}
            proposals={item.proposals}
            scope={{
              values: [...item.classifications, ...item.attributes],
              single: { target_name: item.name, identity_unit: item.identityUnit },
            }}
            onDecide={onDecide}
            pending={pending}
          />
          {onEnrich && enrichable(item) && (
            <EditLink label="단서 더하기" onPress={() => onEnrich(item)} />
          )}
          {onEdit && <EditLink label="항목 정보 수정" onPress={() => onEdit(item.id)} />}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 8,
    backgroundColor: colors.bgPage,
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.textMuted },
  description: { fontSize: 17, color: colors.textPrimary, fontStyle: 'italic', lineHeight: 24, flexShrink: 1 },
  body: { fontSize: 15, color: colors.textPrimary, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontSize: 13,
    color: colors.actionPrimary,
    backgroundColor: colors.statusInfoBg,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  item: { gap: 4, borderTopColor: colors.borderSubtle, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemName: { fontSize: 16, fontWeight: '600', color: colors.textPrimary, flexShrink: 1 },
  status: { fontSize: 12, fontWeight: '600', color: colors.textMuted },
  reason: { fontSize: 13, color: colors.textMuted },
  value: { fontSize: 14, color: colors.textPrimary, flexShrink: 1 },
  basis: { fontSize: 11, color: colors.textMuted },
  location: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.textPrimary,
    backgroundColor: colors.statusNeutralBg,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  search: { fontSize: 12, fontWeight: '600', color: colors.actionPrimary },
  links: { gap: 2 },
  mine: {
    fontSize: 11,
    fontWeight: '600',
    color: colors.actionPrimary,
    backgroundColor: colors.statusInfoBg,
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
    overflow: 'hidden',
  },
  chipMine: { borderColor: colors.actionPrimary, borderWidth: 1 },
  linkRow: { gap: 2 },
  failedBox: { backgroundColor: colors.statusDangerBg, borderRadius: 12, padding: 14, gap: 6 },
  failedTitle: { fontSize: 15, fontWeight: '600', color: colors.statusDangerText },
  failedBody: { fontSize: 12, color: colors.statusDangerText },
  failedActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  failedRetry: { flex: 1, height: 44, borderRadius: 10, backgroundColor: colors.actionPrimary, alignItems: 'center', justifyContent: 'center' },
  failedRetryText: { color: colors.textOnAction, fontSize: 15, fontWeight: '600' },
  failedCancel: { flex: 1, height: 44, borderRadius: 10, backgroundColor: colors.bgPage, borderColor: colors.borderSubtle, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  failedCancelText: { color: colors.textPrimary, fontSize: 15, fontWeight: '600' },
  applying: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '600', color: colors.actionPrimary, backgroundColor: colors.statusInfoBg, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  applyFailed: { alignSelf: 'flex-start', fontSize: 12, fontWeight: '600', color: colors.statusDangerText, backgroundColor: colors.statusDangerBg, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3, overflow: 'hidden' },
  linkText: { fontSize: 13, fontWeight: '600', color: colors.actionPrimary },
  confirm: {
    alignSelf: 'flex-start',
    fontSize: 12,
    fontWeight: '600',
    color: colors.textPrimary,
    backgroundColor: colors.statusWarnBg,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  editLink: { fontSize: 13, fontWeight: '600', color: colors.actionPrimary },
  proposal: { gap: 6, backgroundColor: colors.bgGround, borderRadius: 10, padding: 12, marginTop: 4 },
  proposalRow: { gap: 2 },
  proposed: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  actions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  keep: {
    flex: 1,
    alignItems: 'center',
    borderColor: colors.borderSubtle,
    borderWidth: 1,
    backgroundColor: colors.bgPage,
    borderRadius: 10,
    paddingVertical: 12,
  },
  keepText: { fontSize: 15, fontWeight: '600', color: colors.textPrimary },
  apply: { flex: 1, alignItems: 'center', backgroundColor: colors.actionPrimary, borderRadius: 10, paddingVertical: 12 },
  applyText: { fontSize: 15, fontWeight: '600', color: colors.textOnAction },
  dimmed: { opacity: 0.5 },
  failed: { fontSize: 13, color: colors.statusDangerText },
  link: { fontSize: 12, color: colors.actionPrimary, textDecorationLine: 'underline' },
  mapChip: { flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: colors.statusInfoBg, borderRadius: 16, paddingHorizontal: 10, paddingVertical: 4 },
  mapChipText: { fontSize: 13, fontWeight: '600', color: colors.actionPrimary },
});
