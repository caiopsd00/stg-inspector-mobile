import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/shared/theme/theme';

type ToggleRowProps = {
  label: string;
  value: boolean;
  onChange: (value: boolean) => void;
};

export function ToggleRow({ label, onChange, value }: ToggleRowProps) {
  const theme = useAppTheme();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      onPress={() => onChange(!value)}
      style={[styles.row, { backgroundColor: theme.surface, borderColor: theme.border }]}>
      <View
        style={[
          styles.box,
          {
            backgroundColor: value ? theme.primary : 'transparent',
            borderColor: value ? theme.primary : theme.textMuted,
          },
        ]}>
        <Text style={[styles.mark, { color: value ? theme.primaryText : 'transparent' }]}>OK</Text>
      </View>
      <Text style={[styles.label, { color: theme.text }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 56,
    paddingHorizontal: 14,
  },
  box: {
    alignItems: 'center',
    borderRadius: 6,
    borderWidth: 2,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  mark: {
    fontSize: 9,
    fontWeight: '900',
  },
  label: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
  },
});
