import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/shared/theme/theme';

import { ItemSituation } from '../domain/types';

const situations: ItemSituation[] = ['A', 'B', 'C', 'D'];

type SituationSelectorProps = {
  value?: ItemSituation;
  onChange: (value: ItemSituation) => void;
};

export function SituationSelector({ onChange, value }: SituationSelectorProps) {
  const theme = useAppTheme();

  return (
    <View style={styles.row}>
      {situations.map((situation) => {
        const selected = value === situation;

        return (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Situação ${situation}`}
            accessibilityState={{ selected }}
            key={situation}
            onPress={() => onChange(situation)}
            style={({ pressed }) => [
              styles.option,
              {
                backgroundColor: selected ? theme.primary : theme.surface,
                borderColor: selected ? theme.primary : theme.border,
                opacity: pressed ? 0.82 : 1,
              },
            ]}>
            <Text style={[styles.optionText, { color: selected ? theme.primaryText : theme.text }]}>
              {situation}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: 10,
  },
  option: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flex: 1,
    height: 52,
    justifyContent: 'center',
  },
  optionText: {
    fontSize: 18,
    fontWeight: '900',
  },
});
