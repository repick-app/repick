import { ScrollView, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyScreen } from '../../EmptyScreen';
import { MaterialCard, useMaterials } from '../../materials';
import { colors } from '../../ui';

const JUST_SAVED = 5;

export default function Home() {
  const cards = useMaterials();
  if (!cards.length) {
    return <EmptyScreen title="무엇을 다시 찾을까요?" body={'아직 저장한 자료가 없어요.\n‘+ 저장’으로 첫 자료를 남겨 보세요.'} />;
  }
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.logo}>repick</Text>
        <Text style={styles.title}>무엇을 다시 찾을까요?</Text>
        <Text style={styles.section}>방금 저장</Text>
        {cards.slice(0, JUST_SAVED).map((card) => (
          <MaterialCard key={card.id} card={card} />
        ))}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  logo: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 16 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 14 },
  section: { fontSize: 17, fontWeight: '700', color: colors.text, marginTop: 20 },
});
