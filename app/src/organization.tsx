import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Organization } from './core/store';
import { colors } from './ui';

type Value = NonNullable<Organization['descriptiveTitle']>;
type Item = Organization['items'][number];

const BASIS: Record<Value['basis'], string> = {
  original: '원본에서 읽음',
  inferred: 'AI 추정',
  searched: '검색 근거',
  user: '내가 고침',
};

const STATUS: Record<Item['status'], string> = {
  identified: '식별',
  candidate: '후보',
  undeterminable: '판단 불가',
  not_needed: '해당 없음',
};

const AXIS: Record<string, string> = { kind: '종류', topic: '주제', region: '지역' };

/** 분석 B 결과 구분. 서로 다르게 보이게 한다. */
const SEARCH: Record<NonNullable<Item['searchOutcome']>, string> = {
  search_resolved: '검색으로 확인함',
  search_ambiguous: '검색 결과가 여러 후보',
  search_no_candidates: '검색해도 찾지 못함',
  search_failed: '검색하지 못함',
};

function Basis({ value }: { value: Value }) {
  return <Text style={styles.basis}>{BASIS[value.basis]}</Text>;
}

/** 검색 근거 값의 근거 링크 */
function EvidenceLinks({ value }: { value?: Value | null }) {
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

/** 자료 상세의 정리 내용. 설명형 제목은 확인된 이름처럼 보이지 않게 설명 문장으로 보여 준다. */
export function OrganizationView({ organization }: { organization: Organization }) {
  const { descriptiveTitle, summary, keywords, items } = organization;
  return (
    <View style={styles.box}>
      <Text style={styles.label}>AI가 정리한 내용</Text>
      {descriptiveTitle && (
        <Text style={styles.description} accessibilityLabel={`설명: ${descriptiveTitle.value}`}>
          {descriptiveTitle.value}
        </Text>
      )}
      {summary && <Text style={styles.body}>{summary.value}</Text>}
      {keywords.length > 0 && (
        <View style={styles.chips}>
          {keywords.map((k) => (
            <Text key={k.value} style={styles.chip}>
              {k.value}
            </Text>
          ))}
        </View>
      )}
      {items.map((item) => (
        <View key={item.id} style={styles.item}>
          <View style={styles.row}>
            <Text style={styles.itemName}>
              {item.name?.value || '이름을 확인하지 못한 대상'}
              {item.identityUnit ? ` · ${item.identityUnit.value}` : ''}
            </Text>
            <Text style={styles.status}>{STATUS[item.status]}</Text>
          </View>
          {item.name && (
            <Text style={styles.basis}>
              이름 {BASIS[item.name.basis]}
              {item.identityUnit ? ` · 구분 ${BASIS[item.identityUnit.basis]}` : ''}
            </Text>
          )}
          {item.searchOutcome && <Text style={styles.search}>{SEARCH[item.searchOutcome]}</Text>}
          <EvidenceLinks value={item.name} />
          {item.reason ? <Text style={styles.reason}>{item.reason}</Text> : null}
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
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: {
    gap: 8,
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderWidth: 1,
    borderRadius: 12,
    padding: 16,
  },
  label: { fontSize: 13, fontWeight: '700', color: colors.muted },
  description: { fontSize: 17, color: colors.text, fontStyle: 'italic', lineHeight: 24 },
  body: { fontSize: 15, color: colors.text, lineHeight: 22 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    fontSize: 13,
    color: colors.primary,
    backgroundColor: colors.primarySoft,
    borderRadius: 8,
    paddingHorizontal: 8,
    paddingVertical: 3,
    overflow: 'hidden',
  },
  item: { gap: 4, borderTopColor: colors.border, borderTopWidth: 1, paddingTop: 10, marginTop: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  itemName: { fontSize: 16, fontWeight: '600', color: colors.text, flexShrink: 1 },
  status: { fontSize: 12, fontWeight: '600', color: colors.muted },
  reason: { fontSize: 13, color: colors.muted },
  value: { fontSize: 14, color: colors.text, flexShrink: 1 },
  basis: { fontSize: 11, color: colors.muted },
  search: { fontSize: 12, fontWeight: '600', color: colors.primary },
  links: { gap: 2 },
  link: { fontSize: 12, color: colors.primary, textDecorationLine: 'underline' },
});
