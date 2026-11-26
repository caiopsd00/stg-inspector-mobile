import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/shared/theme/theme';
import { Icon } from '@/brlift/home/controls';

import { InspectionSection } from '../domain/types';
import { getSectionProgress } from '../services/progressService';

type SectionCardProps = {
  expanded?: boolean;
  section: InspectionSection;
  onPress: () => void;
};

export function SectionCard({ expanded, onPress, section }: SectionCardProps) {
  const theme = useAppTheme();
  const progress = getSectionProgress(section);
  const isComplete = progress.percent === 100;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ expanded: !!expanded }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: isComplete ? theme.success : theme.border,
          opacity: pressed ? 0.84 : 1,
        },
      ]}>
      <View style={{ width: 34, height: 38, borderRadius: 10, backgroundColor: theme.brandTint, alignItems: 'center', justifyContent: 'center' }}><Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={17} color={theme.brandText} /></View>
      <View style={styles.content}>
        <Text style={[styles.name, { color: theme.text }]}>{section.name}</Text>
        <Text style={[styles.meta, { color: theme.textMuted }]}>
          {progress.completed}/{progress.total} preenchidos
        </Text>
      </View>
      <Text style={[styles.percent, { color: isComplete ? theme.success : theme.textMuted }]}>
        {progress.percent}%
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 76,
    padding: 14,
  },
  chevron: {
    fontSize: 18,
    fontWeight: '900',
    width: 20,
  },
  content: {
    flex: 1,
    gap: 4,
  },
  name: {
    fontSize: 16,
    fontWeight: '800',
  },
  meta: {
    fontSize: 13,
  },
  percent: {
    fontSize: 16,
    fontWeight: '900',
  },
});
