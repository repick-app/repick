import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { FlatList, Pressable, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BudgetBanner, MaterialCard, OfflineBanner, QuickTerms, SearchBar, useMaterials } from '../../materials';
import { colors } from '../../ui';

export default function Library() {
  const cards = useMaterials();
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={cards}
        keyExtractor={(card) => card.id}
        renderItem={({ item }) => <MaterialCard card={item} />}
        ListHeaderComponent={
          <>
            <Text style={styles.title}>보관함</Text>
            <OfflineBanner />
            <BudgetBanner cards={cards} />
            <SearchBar />
            <Pressable
              style={styles.narrow}
              onPress={() => router.push({ pathname: '/search', params: { narrow: '1' } })}
              accessibilityRole="button"
            >
              <Ionicons name="options-outline" size={16} color={colors.primary} />
              <Text style={styles.narrowText}>좁혀 찾기</Text>
            </Pressable>
            <QuickTerms />
          </>
        }
        ListEmptyComponent={<Text style={styles.empty}>저장한 자료가 여기에 모여요.</Text>}
        contentContainerStyle={styles.content}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  narrow: { flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', paddingVertical: 4 },
  narrowText: { fontSize: 14, fontWeight: '600', color: colors.primary },
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 16, marginBottom: 6 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', marginTop: 120 },
});
