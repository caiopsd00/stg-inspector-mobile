import { Image, StyleSheet, Text, View } from "react-native";
import { useAppColorScheme } from "../theme/theme";

/** Actual artwork, with fixed proportions and clear space around the mark. */
export function Brand({ compact = false }: { compact?: boolean }) {
  const dark = useAppColorScheme() === "dark";
  return (
    <Image
      source={
        dark
          ? require("../../../assets/brand/brlift-lime.png")
          : require("../../../assets/brand/brlift-ink.png")
      }
      accessibilityLabel="BR LIFT"
      accessible
      resizeMode="contain"
      style={compact ? styles.compact : styles.logo}
    />
  );
}

export function BrandPanel({ login = false }: { login?: boolean }) {
  return (
    <View style={[styles.panel, login && styles.loginPanel]}>
      <Image
        source={require("../../../assets/brand/brlift-lime.png")}
        accessibilityLabel="BR LIFT"
        accessible
        resizeMode="contain"
        style={login ? styles.hero : styles.logo}
      />
      <View style={styles.copy}>
        <Text style={styles.eyebrow}>SERVIÇOS TÉCNICOS</Text>
        <Text style={styles.title}>
          {login
            ? "Precisão em campo.\nControle na gestão."
            : "Operação e gestão"}
        </Text>
        <Text style={styles.description}>Guindastes &amp; movimentação</Text>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  compact: { width: 36, height: 29 },
  logo: { width: 80, height: 64 },
  hero: { width: 160, height: 127 },
  panel: {
    backgroundColor: "#2a2a2e",
    borderRadius: 16,
    borderTopWidth: 3,
    borderTopColor: "#cae211",
    padding: 24,
    gap: 24,
    flexDirection: "row",
    alignItems: "center",
  },
  loginPanel: {
    flexDirection: "column",
    alignItems: "flex-start",
    padding: 28,
    gap: 28,
  },
  copy: { gap: 8, flexShrink: 1 },
  eyebrow: {
    fontSize: 9,
    letterSpacing: 1.8,
    color: "#cae211",
    fontWeight: "700",
  },
  title: { color: "#ffffff", fontSize: 23, lineHeight: 29, fontWeight: "700" },
  description: { color: "#c4c5c7", fontSize: 12, lineHeight: 19 },
});
