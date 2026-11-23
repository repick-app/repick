import { StyleSheet, Text, View } from 'react-native';
import type { Section } from './core/groups';
import { type Card, CompactRow } from './materials';
import { colors, size, space, type } from './ui';

/** 보관함 묶어 보기에서 그룹 하나의 자료 줄들. 작은 묶음(sections)이 있으면 이름을 달아 나눠 보인다. */
export function GroupRows({ group }: { group: { cards: Card[]; sections?: Section<Card>[] } }) {
  if (!group.sections) return <Rows cards={group.cards} />;
  return (
    <View>
      {group.sections.map((section, i) => (
        <View key={section.name}>
          {i > 0 && <View style={styles.divider} />}
          <Text style={[type.label, styles.section]} accessibilityRole="header">
            {section.name} · {section.cards.length}
          </Text>
          <Rows cards={section.cards} />
        </View>
      ))}
    </View>
  );
}

function Rows({ cards }: { cards: Card[] }) {
  return (
    <View>
      {cards.map((card, i) => (
        <View key={card.id}>
          {i > 0 && <View style={styles.divider} />}
          <CompactRow card={card} />
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  divider: { height: size.border, backgroundColor: colors.borderSubtle },
  section: { color: colors.textSecondary, paddingTop: space.s10 },
});
