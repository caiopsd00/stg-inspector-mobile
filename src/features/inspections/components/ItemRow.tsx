import { Pressable, StyleSheet, Text, View } from 'react-native';

import { useAppTheme } from '@/shared/theme/theme';

import { InspectionItem } from '../domain/types';
import { isItemComplete } from '../services/progressService';

type ItemRowProps = {
  item: InspectionItem;
  onPress: () => void;
};

export function ItemRow({ item, onPress }: ItemRowProps) {
  const theme = useAppTheme();
  const complete = isItemComplete(item);

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: theme.surface,
          borderColor: complete ? theme.success : theme.border,
          opacity: pressed ? 0.82 : 1,
        },
      ]}>
      <View style={[styles.check, { backgroundColor: complete ? theme.success : theme.surfaceAlt }]}>
        <Text style={[styles.checkText, { color: complete ? '#ffffff' : theme.textMuted }]}>
          {complete ? 'OK' : '--'}
        </Text>
      </View>
      <View style={styles.content}>
        <Text style={[styles.code, { color: theme.brandText }]}>{item.code}</Text>
        <Text style={[styles.name, { color: theme.text }]}>{item.name}</Text>
        <Text style={[styles.meta, { color: theme.textMuted }]}>
          Situação: {item.situation || 'pendente'}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    minHeight: 84,
    padding: 14,
  },
  check: {
    alignItems: 'center',
    borderRadius: 8,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  checkText: {
    fontSize: 12,
    fontWeight: '900',
  },
  content: {
    flex: 1,
    gap: 4,
  },
  code: {
    fontSize: 13,
    fontWeight: '900',
  },
  name: {
    fontSize: 16,
    fontWeight: '800',
  },
  meta: {
    fontSize: 13,
  },
});
