import { StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { colors } from './ui';

export function EmptyScreen({ title, body }: { title: string; body: string }) {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <Text style={styles.logo}>repick</Text>
      <Text style={styles.title}>{title}</Text>
      <View style={styles.empty}>
        <Text style={styles.body}>{body}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background, paddingHorizontal: 16 },
  logo: { fontSize: 22, fontWeight: '800', color: colors.text, marginTop: 16 },
  title: { fontSize: 22, fontWeight: '700', color: colors.text, marginTop: 24 },
  empty: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingBottom: 120 },
  body: { fontSize: 15, color: colors.muted, textAlign: 'center', lineHeight: 22 },
});
