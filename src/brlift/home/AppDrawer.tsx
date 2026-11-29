import { useEffect, useRef } from "react";
import { Animated, Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { canAdminister, type Kind } from "@/contracts/domain";
import { Brand } from "@/shared/components/Brand";
import { useAppTheme } from "@/shared/theme/theme";
import type { SessionUser } from "../state";
import { Icon, IconButton, type IconName } from "./controls";

type Props = { visible: boolean; tab: Kind; user: SessionUser; counts: Record<Kind, number>; busy: boolean; onClose: () => void; onTab: (tab: Kind) => void; onCatalog: () => void; onProfile: () => void; onLogout: () => void };
export function AppDrawer({ visible, tab, user, counts, busy, onClose, onTab, onCatalog, onProfile, onLogout }: Props) {
  const theme = useAppTheme();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const translate = useRef(new Animated.Value(-340)).current;
  useEffect(() => {
    if (visible) { translate.setValue(-340); Animated.timing(translate, { toValue: 0, duration: 210, useNativeDriver: true }).start(); }
  }, [visible, translate]);
  function menuRow(label: string, icon: IconName, onPress: () => void, selected = false, count?: number) {
    return <Pressable key={label} accessibilityRole="button" accessibilityLabel={label} accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={onPress}
      style={({ pressed }) => [styles.menuRow, { backgroundColor: selected ? theme.primary : pressed ? theme.surfaceAlt : "transparent" }]}>
      <Icon name={icon} color={selected ? theme.primaryText : theme.textMuted} />
      <Text style={{ color: selected ? theme.primaryText : theme.text, fontSize: 15, flex: 1, fontWeight: selected ? "800" : "600" }}>{label}</Text>
      {count !== undefined && <Text style={{ color: selected ? theme.primaryText : theme.textMuted, fontSize: 12, fontWeight: "700" }}>{count}</Text>}
    </Pressable>;
  }
  return <Modal visible={visible} transparent animationType="none" onRequestClose={onClose} statusBarTranslucent>
    <View style={styles.overlay}>
      <Pressable style={StyleSheet.absoluteFill} accessibilityRole="button" accessibilityLabel="Fechar menu" onPress={onClose} />
      <Animated.View accessibilityViewIsModal onAccessibilityEscape={onClose} style={[styles.panel, { width: Math.min(336, width - 32), backgroundColor: theme.surface, paddingTop: Math.max(insets.top, 20), transform: [{ translateX: translate }] }]}>
        <View style={styles.drawerHeader}>
          <View style={{ flexDirection: "row", gap: 12, alignItems: "center" }}><Brand compact /><Text style={{ color: theme.text, fontSize: 19, fontWeight: "900", letterSpacing: 1 }}>BR LIFT</Text></View>
          <IconButton icon="close" label="Fechar navegação" onPress={onClose} />
        </View>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 16, paddingBottom: Math.max(insets.bottom, 16), gap: 8 }}>
          {menuRow("Relatório técnico", "documents-outline", () => { onTab("reports"); onClose(); }, tab === "reports", counts.reports)}
          {menuRow("Inspeções", "checkbox-outline", () => { onTab("inspections"); onClose(); }, tab === "inspections", counts.inspections)}
          {canAdminister(user.role) && menuRow("Cadastros", "people-outline", () => { onClose(); onCatalog(); })}
          <View style={{ height: 1, backgroundColor: theme.border, marginVertical: 14 }} />
          {menuRow("Meu perfil", "person-circle-outline", () => { onClose(); onProfile(); })}
          <View style={{ flex: 1, minHeight: 40 }} />
          <View style={[styles.account, { borderTopColor: theme.border }]}>
            <View style={[styles.avatar, { backgroundColor: theme.surfaceAlt }]}><Text style={{ color: theme.text, fontWeight: "800", fontSize: 18 }}>{user.name?.trim().charAt(0).toUpperCase() || "B"}</Text></View>
            <View style={{ flex: 1, gap: 3 }}><Text numberOfLines={1} style={{ color: theme.text, fontWeight: "700", fontSize: 14 }}>{user.name || "Minha conta"}</Text><Text style={{ color: theme.textMuted, fontSize: 11 }}>{user.role === "technician_admin" ? "Técnico + ADM" : user.role === "admin" ? "Administrador" : "Técnico"}</Text></View>
          </View>
          {menuRow("Sair da conta", "log-out-outline", () => { onClose(); onLogout(); })}
        </ScrollView>
      </Animated.View>
    </View>
  </Modal>;
}
const styles = StyleSheet.create({
  overlay: { flex: 1, backgroundColor: "rgba(0,0,0,0.48)", flexDirection: "row" }, panel: { height: "100%", borderTopRightRadius: 26, borderBottomRightRadius: 26, overflow: "hidden" },
  drawerHeader: { paddingHorizontal: 22, paddingBottom: 16, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
  menuRow: { minHeight: 54, paddingHorizontal: 15, paddingVertical: 14, borderRadius: 14, flexDirection: "row", alignItems: "center", gap: 14 },
  account: { borderTopWidth: 1, paddingTop: 22, marginHorizontal: 10, marginBottom: 8, flexDirection: "row", alignItems: "center", gap: 12 }, avatar: { width: 42, height: 42, borderRadius: 14, alignItems: "center", justifyContent: "center" },
});
