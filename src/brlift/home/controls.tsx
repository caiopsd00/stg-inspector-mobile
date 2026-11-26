import Ionicons from "@expo/vector-icons/Ionicons";
import type { ComponentProps } from "react";
import { ActivityIndicator, Pressable, StyleSheet } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";

export type IconName = ComponentProps<typeof Ionicons>["name"];
export function Icon({ name, size = 22, color }: { name: IconName; size?: number; color?: string }) {
  const theme = useAppTheme();
  return <Ionicons name={name} size={size} color={color || theme.text} accessible={false} />;
}

export function IconButton({ icon, label, onPress, disabled, loading }: { icon: IconName; label: string; onPress: () => void; disabled?: boolean; loading?: boolean }) {
  const theme = useAppTheme();
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ disabled: !!disabled || !!loading, busy: !!loading }} disabled={disabled || loading} onPress={onPress} hitSlop={4}
    style={({ pressed }) => [styles.iconButton, { backgroundColor: pressed ? theme.surfaceAlt : "transparent", opacity: disabled ? 0.4 : 1 }]}>
    {loading ? <ActivityIndicator size="small" color={theme.text} /> : <Icon name={icon} />}
  </Pressable>;
}
const styles = StyleSheet.create({ iconButton: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center", borderRadius: 16 } });
