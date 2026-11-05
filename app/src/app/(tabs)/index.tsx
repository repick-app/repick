import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BudgetBanner, MaterialCard, OfflineBanner, QuickTerms, SearchBar, useMaterials } from '../../materials';
import { colors } from '../../ui';

const JUST_SAVED = 5;

export default function Home() {
  const cards = useMaterials();
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.logo}>repick</Text>
          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityRole="button"
            accessibilityLabel="설정"
            hitSlop={8}
          >
            <Ionicons name="person-circle-outline" size={28} color={colors.text} />
          </Pressable>
        </View>
        <OfflineBanner />
        <BudgetBanner cards={cards} />
        <Text style={styles.title}>무엇을 다시 찾을까요?</Text>
        <SearchBar />
        <QuickTerms />
        {cards.length ? (
          <>
            <Text style={styles.section}>방금 저장</Text>
            {cards.slice(0, JUST_SAVED).map((card) => (
              <MaterialCard key={card.id} card={card} />
            ))}
          </>
        ) : (
          <Text style={styles.empty}>{'아직 저장한 자료가 없어요.\n‘+ 저장’으로 첫 자료를 남겨 보세요.'}</Text>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 },
  logo: { fontSize: 22, fontWeight: '800', color: colors.text },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 14 },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 20 },
  empty: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22, marginTop: 120 },
});
