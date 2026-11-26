import { useEffect, useId, useSyncExternalStore } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAppTheme } from '../theme/theme';
import { currentDialog, registerDialogScope, resolveDialog, subscribeDialogs } from './app-dialog';

export function AppDialogHost({ scoped = false }: { scoped?: boolean }) {
  const id = useId();
  useEffect(() => { if (scoped) return registerDialogScope(id); }, [scoped, id]);
  const dialog = useSyncExternalStore(subscribeDialogs, () => currentDialog(scoped ? id : undefined), () => null);
  const theme = useAppTheme();
  if (!dialog) return null;
  const cancel = dialog.actions.some((action) => action.style === 'cancel');
  const dismiss = () => { if (cancel || dialog.options?.cancelable) resolveDialog(dialog); };
  const choice = dialog.actions.some((action) => action.icon);
  return (
    <Modal transparent animationType={choice ? "none" : "fade"} onRequestClose={dismiss}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} accessible={false} onPress={dismiss} />
        <View accessibilityViewIsModal onAccessibilityEscape={dismiss} style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={{ backgroundColor: theme.primary, height: 3 }} />
          <ScrollView bounces={false} keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
            <Text accessibilityRole="header" style={{ color: theme.text, fontSize: 20, fontWeight: '800' }}>{dialog.title}</Text>
            {!!dialog.message && <Text style={{ color: theme.textMuted, fontSize: 14, lineHeight: 21 }}>{dialog.message}</Text>}
            <View style={styles.actions}>
              {[...dialog.actions].sort((a, b) => Number(a.style === 'cancel') - Number(b.style === 'cancel')).map((action, index) => {
                const destructive = action.style === 'destructive';
                const primary = action.primary || (!choice && !destructive && index === 0 && action.style !== 'cancel');
                const label = action.text || 'OK';
                const color = destructive ? theme.danger : primary ? theme.primaryText : theme.text;
                return (
                  <Pressable key={index} accessibilityRole="button" accessibilityLabel={label} onPress={() => {
                    // Let the dialog close before presenting a native picker or share sheet.
                    if (action.icon && Platform.OS !== "web") resolveDialog(dialog, { ...action, onPress: () => requestAnimationFrame(() => requestAnimationFrame(() => action.onPress?.())) });
                    else resolveDialog(dialog, action);
                  }}
                    style={({ pressed }) => [styles.button, { backgroundColor: primary ? theme.primary : action.style === 'cancel' ? 'transparent' : theme.surfaceAlt, opacity: pressed ? 0.72 : 1 }]}>
                    {action.icon && <Ionicons name={action.icon} size={21} color={primary ? theme.primaryText : theme.brandText} />}
                    <Text style={{ color, fontWeight: '800', fontSize: 14 }}>{label}</Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', padding: 20, backgroundColor: '#0009' },
  card: { width: '100%', maxWidth: 420, maxHeight: '90%', borderRadius: 18, borderWidth: 1, overflow: 'hidden' },
  content: { padding: 18, gap: 10 },
  actions: { gap: 12, paddingTop: 6 },
  button: { minHeight: 48, padding: 12, flexDirection: 'row', gap: 10, justifyContent: 'center', alignItems: 'center', borderRadius: 12 },
});
