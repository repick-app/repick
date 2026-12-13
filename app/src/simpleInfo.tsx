import { type ReactNode, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { StatusBadge } from './design';
import { Icon } from './icons';
import { ActionText, BASIS, InfoRow } from './organizationParts';
import { colors, radius, size, space, type } from './ui';

type Value = { value: string; basis: string };

/**
 * 기능 ‘단순한 화면’(features.simpleUi)의 자료 상세 ‘정리된 정보’ 카드.
 * 처음에는 제목·요약·메모만 보이고, 분류·키워드·정리 근거와 ‘수정’은 ‘자세히 · 수정’을 눌러 편다.
 * 보이는 내용과 할 수 있는 일은 원래 카드(organization.tsx)와 같다. 한 번에 보이는 줄과 버튼만 줄인다.
 */
export function SimpleInfoCard({
  title,
  summary,
  classifications,
  keywords,
  memo,
  bases,
  onEdit,
}: {
  title?: Value | null;
  summary?: Value | null;
  classifications: Value[];
  keywords: Value[];
  /** 메모 줄(‘+ 메모 추가’ 포함) */
  memo?: ReactNode;
  /** 정리 근거(‘AI 추정’, ‘원본에서 읽음’ …) */
  bases: string[];
  onEdit?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const hasMore = classifications.length > 0 || keywords.length > 0 || bases.length > 0 || !!onEdit;
  return (
    <View style={styles.card}>
      {title && (
        <View style={styles.between}>
          <Text style={[type.bodyStrong, styles.primary, styles.grow]} accessibilityLabel={`설명: ${title.value}`}>
            {title.value}
          </Text>
          {title.basis === 'user' && <StatusBadge tone="neutral" label={BASIS.user} />}
        </View>
      )}
      {summary && <Text style={[type.body, styles.secondary]}>{summary.value}</Text>}
      {memo}
      {hasMore && (
        <Pressable
          onPress={() => setOpen(!open)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          hitSlop={8}
          style={styles.toggle}
        >
          <Text style={[type.label, styles.muted]}>{open ? '접기' : onEdit ? '자세히 · 수정' : '자세히'}</Text>
          <View style={open ? styles.up : undefined}>
            <Icon name="down" color={colors.textMuted} size={size.icon14} />
          </View>
        </Pressable>
      )}
      {open && classifications.length > 0 && (
        <InfoRow label="분류">
          <Text style={[type.body, styles.primary]}>{classifications.map((c) => c.value).join(' · ')}</Text>
        </InfoRow>
      )}
      {open && keywords.length > 0 && (
        <InfoRow label="키워드">
          <Text style={[type.body, styles.primary]}>{keywords.map((k) => k.value).join(' · ')}</Text>
        </InfoRow>
      )}
      {open && bases.length > 0 && (
        <View style={styles.basis}>
          <Icon name="spark-16" color={colors.textMuted} />
          <Text style={[type.caption, styles.muted, styles.grow]}>정리 근거 · {bases.join(', ')}</Text>
        </View>
      )}
      {open && onEdit && <ActionText label="정리된 정보 수정" pencil edit onPress={onEdit} />}
    </View>
  );
}

// 카드·줄 모양은 organization.tsx의 정리된 정보 카드와 같다.
const styles = StyleSheet.create({
  card: { backgroundColor: colors.bgPage, borderRadius: radius.card, padding: space.s14, gap: space.s8 },
  between: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  grow: { flex: 1 },
  primary: { color: colors.textPrimary },
  secondary: { color: colors.textSecondary },
  muted: { color: colors.textMuted },
  toggle: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  up: { transform: [{ rotate: '180deg' }] },
  basis: { flexDirection: 'row', alignItems: 'center', gap: space.s6 },
});
