import type { ReactNode } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useAppTheme } from '../theme/theme';
import { Icon } from '@/brlift/home/controls';

export function FormHeader({ eyebrow, title, description, children }: { eyebrow: string; title: string; description?: string; children?: ReactNode }) {
  const theme = useAppTheme();
  return <View style={[styles.header, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <View style={[styles.accent, { backgroundColor: theme.primary }]} />
    <View style={styles.top}><View style={[styles.symbol, { backgroundColor: theme.brandTint }]}><Icon name="reader-outline" size={21} color={theme.brandText} /></View><Text style={[styles.eyebrow, { color: theme.brandText }]}>{eyebrow}</Text></View>
    <Text accessibilityRole="header" style={[styles.title, { color: theme.text }]}>{title}</Text>
    {!!description && <Text style={[styles.description, { color: theme.textMuted }]}>{description}</Text>}
    {children}
  </View>;
}

export function FormPanel({ title, hint, children }: { title?: string; hint?: string; children: ReactNode }) {
  const theme = useAppTheme();
  return <View style={[styles.panel, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    {!!title && <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 16, fontWeight: '800' }}>{title}</Text>}
    {!!hint && <Text style={[styles.description, { color: theme.textMuted }]}>{hint}</Text>}
    {children}
  </View>;
}

const styles = StyleSheet.create({
  header: { borderWidth: 1, borderRadius: 20, padding: 20, paddingTop: 22, gap: 12, overflow: 'hidden' },
  accent: { position: 'absolute', top: 0, left: 0, right: 0, height: 3 },
  top: { flexDirection: 'row', gap: 10, alignItems: 'center' }, symbol: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  eyebrow: { flex: 1, fontSize: 10, fontWeight: '800', letterSpacing: 1.4, textTransform: 'uppercase' },
  title: { fontSize: 25, lineHeight: 31, letterSpacing: -0.6, fontWeight: '800' }, description: { fontSize: 12, lineHeight: 19 },
  panel: { padding: 16, gap: 14, borderWidth: 1, borderRadius: 18 },
});
