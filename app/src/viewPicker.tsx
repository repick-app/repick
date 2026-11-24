import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BottomSheet } from './design';
import { Icon } from './icons';
import { colors, size, space, type } from './ui';

type Option = { key: string; label: string };

// 고른 보기를 한 줄에 적을 때의 말(목록에 없는 보기는 보기 이름을 그대로 쓴다)
const LONG: Record<string, string> = {
  recent: '최근 저장순',
  purpose: '목적별',
  region: '지역별',
  kind: '종류별',
  source: '출처별',
};

/**
 * 기능 ‘단순한 화면’(features.simpleUi)의 보관함 보기 고르기: 보기 탭 다섯 개와 거르기 칩을 버튼 하나로 모은다.
 * 한 줄에 자료 수와 지금 보기(‘최근 저장순 ▾’)만 보이고, 누르면 아래 시트에서 보기와 거르기를 고른다.
 * 거르기는 날짜순(최근) 보기에만 쓰이므로, 거르기를 고르면 최근 보기로 바꾼다. 기능은 탭·칩일 때와 같다.
 */
export function ViewPicker({
  count,
  views,
  view,
  onView,
  filters,
  filter,
  onFilter,
  title,
}: {
  /** 왼쪽 제목. 없으면 ‘자료 N’ */
  title?: string;
  count: number;
  views: Option[];
  view: string;
  onView: (key: string) => void;
  /** 최근 보기에서 거르는 조건(‘전체 17’, ‘장소 14’ …). 첫 조건이 ‘전체’다. */
  filters: Option[];
  filter: string;
  onFilter: (key: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const current = views.find((v) => v.key === view);
  const filtered = view === 'recent' && filter !== filters[0]?.key ? filters.find((f) => f.key === filter) : undefined;
  const label = `${LONG[view] ?? current?.label ?? ''}${filtered ? ` · ${filtered.label}` : ''}`;
  return (
    <>
      <View style={styles.row}>
        <Text style={[type.heading, styles.title]}>{title ?? `자료 ${count}`}</Text>
        <Pressable
          style={styles.pick}
          onPress={() => setOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={`보기 바꾸기, 지금 ${label}`}
          hitSlop={8}
        >
          <Text style={[type.label, styles.text]}>{label}</Text>
          <Icon name="down" color={colors.textPrimary} size={size.icon14} />
        </Pressable>
      </View>
      <BottomSheet visible={open} onClose={() => setOpen(false)} title="보기" dense>
        {views.map((v) => (
          <Choice
            key={v.key}
            label={LONG[v.key] ?? v.label}
            selected={v.key === view}
            onPress={() => {
              onView(v.key);
              setOpen(false);
            }}
          />
        ))}
        {filters.length > 1 && (
          <>
            <Text style={[type.caption, styles.group]}>최근 저장순에서 골라 보기</Text>
            {filters.map((f) => (
              <Choice
                key={f.key}
                label={f.label}
                selected={view === 'recent' && f.key === filter}
                onPress={() => {
                  onFilter(f.key);
                  onView('recent');
                  setOpen(false);
                }}
              />
            ))}
          </>
        )}
      </BottomSheet>
    </>
  );
}

// 대상 탭 ‘정렬’ 시트의 줄과 같은 모양(targets.tsx sheetRow)
function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable style={styles.choice} onPress={onPress} accessibilityRole="button" accessibilityState={{ selected }}>
      <Text style={[selected ? type.bodyStrong : type.body, styles.text, styles.flex]}>{label}</Text>
      {selected && <Icon name="check-alt" color={colors.actionPrimary} size={size.iconSmall} />}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.s8 },
  title: { flex: 1, color: colors.textPrimary },
  pick: { flexDirection: 'row', alignItems: 'center', gap: space.s4 },
  text: { color: colors.textPrimary },
  flex: { flex: 1 },
  group: { color: colors.textMuted, paddingTop: space.s12 },
  choice: { flexDirection: 'row', alignItems: 'center', gap: space.s10, paddingVertical: space.s12 },
});
