import { StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '../theme/theme';

type ProgressBarProps = {
  completed: number;
  total: number;
  percent: number;
};

export function ProgressBar({ completed, percent, total }: ProgressBarProps) {
  const theme = useAppTheme();

  return (
    <View style={styles.wrapper}>
      <View style={styles.row}>
        <Text style={[styles.value, { color: theme.text }]}>
          {completed}/{total}
        </Text>
        <Text style={[styles.value, { color: theme.text }]}>{percent}%</Text>
      </View>
      <View style={[styles.track, { backgroundColor: theme.surfaceAlt }]}>
        <View
          style={[
            styles.fill,
            {
              backgroundColor: percent === 100 ? theme.success : theme.primary,
              width: `${Math.max(0, Math.min(100, percent))}%`,
            },
          ]}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  value: {
    fontSize: 14,
    fontWeight: '700',
  },
  track: {
    borderRadius: 6,
    height: 5,
    overflow: 'hidden',
  },
  fill: {
    borderRadius: 6,
    height: '100%',
  },
});
