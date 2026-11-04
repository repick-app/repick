import { FlatList, StyleSheet, Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { EmptyScreen } from '../../EmptyScreen';
import { MaterialCard, useMaterials } from '../../materials';
import { colors } from '../../ui';

export default function Library() {
  const cards = useMaterials();
  if (!cards.length) return <EmptyScreen title="보관함" body={'저장한 자료가 여기에 모여요.'} />;
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <FlatList
        data={cards}
        keyExtractor={(card) => card.id}
        renderItem={({ item }) => <MaterialCard card={item} />}
        ListHeaderComponent={<Text style={styles.title}>보관함</Text>}
        contentContainerStyle={styles.content}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  content: { paddingHorizontal: 16, paddingBottom: 160, gap: 10 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 16, marginBottom: 6 },
});
