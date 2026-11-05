import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useDeleteMaterials } from '../../deletion';
import { BudgetBanner, MaterialCard, OfflineBanner, QuickTerms, SearchBar, useMaterials } from '../../materials';
import { NarrowButton } from '../../narrow';
import { colors } from '../../ui';
import { useHideSave } from './_layout';

export default function Library() {
  const cards = useMaterials();
  // null = 선택 모드가 아님(Figma C5)
  const [selected, setSelected] = useState<Set<string> | null>(null);
  const deletion = useDeleteMaterials(() => setSelected(null));
  const hideSave = useHideSave();
  const selecting = selected !== null;
  useEffect(() => {
    hideSave(selecting);
    return () => hideSave(false);
  }, [hideSave, selecting]);
  // 다른 탭으로 가면 선택 모드를 끝낸다(‘+ 저장’도 돌아온다).
  useFocusEffect(useCallback(() => () => setSelected(null), []));
  const toggle = (id: string) =>
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  // 지워졌거나 목록에서 빠진 자료는 선택에서도 뺀다.
  const chosen = selected ? cards.filter((c) => selected.has(c.id)).map((c) => c.id) : [];

  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={cards}
        keyExtractor={(card) => card.id}
        renderItem={({ item }) =>
          selected ? (
            <MaterialCard card={item} selected={selected.has(item.id)} onPress={() => toggle(item.id)} />
          ) : (
            <MaterialCard card={item} />
          )
        }
        ListHeaderComponent={
          selected ? (
            <View style={styles.header}>
              <Text style={styles.selectTitle}>{chosen.length}개 선택됨</Text>
              <Pressable onPress={() => setSelected(null)} accessibilityRole="button" hitSlop={8}>
                <Text style={styles.action}>취소</Text>
              </Pressable>
            </View>
          ) : (
            <>
              <View style={styles.header}>
                <Text style={styles.title}>보관함</Text>
                {cards.length > 0 && (
                  <Pressable onPress={() => setSelected(new Set())} accessibilityRole="button" hitSlop={8}>
                    <Text style={styles.action}>선택</Text>
                  </Pressable>
                )}
              </View>
              <OfflineBanner />
              <BudgetBanner cards={cards} />
              <SearchBar />
              <NarrowButton onPress={() => router.push({ pathname: '/search', params: { narrow: '1' } })} />
              <QuickTerms />
            </>
          )
        }
        ListEmptyComponent={<Text style={styles.empty}>저장한 자료가 여기에 모여요.</Text>}
        contentContainerStyle={styles.content}
      />
      {selected && (
        <View style={styles.bar}>
          <Pressable
            style={[styles.delete, !chosen.length && styles.disabled]}
            disabled={!chosen.length}
            onPress={() => void deletion.start(chosen)}
            accessibilityRole="button"
            accessibilityState={{ disabled: !chosen.length }}
          >
            <Text style={styles.deleteText}>삭제</Text>
          </Pressable>
        </View>
      )}
      {deletion.element}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginTop: 16, marginBottom: 6 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text },
  selectTitle: { fontSize: 17, fontWeight: '700', color: colors.text },
  action: { fontSize: 15, fontWeight: '500', color: colors.primary },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 120 },
  bar: { position: 'absolute', left: 16, right: 16, bottom: 12, flexDirection: 'row', gap: 10 },
  delete: { flex: 1, height: 48, borderRadius: 12, backgroundColor: colors.danger, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.4 },
  deleteText: { color: '#fff', fontSize: 15, fontWeight: '500' },
});
