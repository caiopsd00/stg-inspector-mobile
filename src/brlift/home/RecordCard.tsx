import { Pressable, StyleSheet, Text, View } from "react-native";
import { useAppTheme } from "@/shared/theme/theme";
import { Icon } from "./controls";
import { recordDate, type RecordListItem } from "./record-list";
import { exitSaveKey, useExitSaves } from "../recordExitSave";
import { useOperations } from "../state";

export function RecordCard({ item, onPress }: { item: RecordListItem; onPress: () => void }) {
  const theme = useAppTheme();
  const userId = useOperations((state) => state.user?.id);
  const databaseId = useOperations((state) => state.databaseId);
  const saving = useExitSaves((state) => !!state[exitSaveKey(userId, databaseId, item.kind, item.id)]);
  const status = item.published ? "Salvo" : saving ? "Salvando…" : "Neste aparelho";
  return <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
    <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${item.kind === "reports" ? "atendimento" : "inspeção"} ${item.number}`} accessibilityHint={`${item.client}. ${item.finalized ? "Finalizado" : "Rascunho"}. ${status}. Abre o formulário.`} onPress={onPress}
      style={({ pressed }) => [styles.summary, { opacity: pressed ? 0.72 : 1 }]}>
      <View style={styles.topLine}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.eyebrow, { color: theme.textMuted }]}>{item.kind === "reports" ? "O.S. OMIE" : "INSPEÇÃO"}</Text>
          <Text numberOfLines={2} style={[styles.number, { color: theme.text }]}>{item.number}</Text>
        </View>
        <View style={[styles.chevron, { backgroundColor: theme.brandTint }]}><Icon name="arrow-forward" size={17} color={theme.brandText} /></View>
      </View>
      <Text numberOfLines={1} style={[styles.client, { color: theme.text }]}>{item.client}</Text>
      {!!item.equipment && <Text numberOfLines={1} style={{ color: theme.textMuted, fontSize: 12, lineHeight: 17 }}>{item.equipment}</Text>}
      <View style={styles.bottomLine}>
        <View style={[styles.status, { backgroundColor: (item.finalized ? theme.success : theme.textMuted) + "16" }]}>
          <View style={[styles.dot, { backgroundColor: item.finalized ? theme.success : theme.textMuted }]} />
          <Text style={{ color: item.finalized ? theme.success : theme.textMuted, fontWeight: "700", fontSize: 11 }}>{item.finalized ? "Finalizado" : "Rascunho"}</Text>
        </View>
        <Icon name={item.published ? "checkmark-circle-outline" : "cloud-upload-outline"} size={15} color={item.published ? theme.textMuted : theme.warning} />
        <Text style={{ color: item.published ? theme.textMuted : theme.warning, fontSize: 11, fontWeight: "600" }}>{status}</Text>
        <Text style={{ color: theme.textMuted, fontSize: 11, marginLeft: "auto" }}>{recordDate(item.updatedAt)}</Text>
      </View>
      {item.progress && <View style={{ gap: 6, marginTop: 3 }}>
        <View style={[styles.progressTrack, { backgroundColor: theme.surfaceAlt }]}><View style={{ width: `${item.progress.percent}%`, height: 3, backgroundColor: theme.primary, borderRadius: 2 }} /></View>
        <Text style={{ color: theme.textMuted, fontSize: 11 }}>{item.progress.completed} de {item.progress.total} itens preenchidos</Text>
      </View>}
    </Pressable>
  </View>;
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: 20, overflow: "hidden" },
  summary: { padding: 17, gap: 7 }, topLine: { flexDirection: "row", alignItems: "center", gap: 12 },
  eyebrow: { fontSize: 9, fontWeight: "800", letterSpacing: 1.4 }, number: { fontSize: 19, fontWeight: "800", letterSpacing: -0.4 },
  chevron: { width: 29, height: 29, borderRadius: 15, alignItems: "center", justifyContent: "center" },
  client: { fontSize: 13, lineHeight: 19, fontWeight: "500" }, bottomLine: { flexDirection: "row", alignItems: "center", columnGap: 5, rowGap: 8, flexWrap: "wrap", paddingTop: 5 },
  status: { flexDirection: "row", alignItems: "center", gap: 5, paddingHorizontal: 8, paddingVertical: 5, borderRadius: 7, marginRight: 4 }, dot: { width: 5, height: 5, borderRadius: 3 },
  progressTrack: { height: 3, borderRadius: 2, overflow: "hidden" },
});
