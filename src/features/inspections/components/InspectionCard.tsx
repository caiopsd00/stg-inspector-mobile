import { Pressable, StyleSheet, Text, View } from "react-native";

import { AppButton } from "@/shared/components/AppButton";
import { ProgressBar } from "@/shared/components/ProgressBar";
import { useAppTheme } from "@/shared/theme/theme";

import { Inspection } from "../domain/types";
import { getInspectionProgress } from "../services/progressService";

type InspectionCardProps = {
  inspection: Inspection;
  onOpen: () => void;
  onDownloadDocx: () => void;
  downloading?: boolean;
};

export function InspectionCard({
  downloading,
  inspection,
  onDownloadDocx,
  onOpen,
}: InspectionCardProps) {
  const theme = useAppTheme();
  const progress = getInspectionProgress(inspection);
  const date = new Intl.DateTimeFormat("pt-BR").format(
    new Date(inspection.createdAt),
  );

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onOpen}
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
          opacity: pressed ? 0.84 : 1,
        },
      ]}
    >
      <View style={styles.header}>
        <View style={styles.titleBlock}>
          <Text style={[styles.title, { color: theme.text }]}>
            {inspection.name}
          </Text>
          <Text style={[styles.date, { color: theme.textMuted }]}>{date}</Text>
        </View>
        <View
          style={[
            styles.status,
            {
              backgroundColor: inspection.finalizedAt
                ? theme.success
                : theme.surfaceAlt,
            },
          ]}
        >
          <Text
            style={[
              styles.statusText,
              { color: inspection.finalizedAt ? "#ffffff" : theme.textMuted },
            ]}
          >
            {inspection.finalizedAt ? "Finalizada" : "Rascunho"}
          </Text>
        </View>
      </View>

      <ProgressBar {...progress} />

      <AppButton
        loading={downloading}
        onPress={onDownloadDocx}
        style={styles.pdfButton}
        variant="secondary"
      >
        Baixar PDF
      </AppButton>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: 8,
    borderWidth: 1,
    gap: 16,
    padding: 16,
  },
  header: {
    alignItems: "flex-start",
    flexDirection: "row",
    gap: 12,
    justifyContent: "space-between",
  },
  titleBlock: {
    flex: 1,
    gap: 4,
  },
  title: {
    fontSize: 18,
    fontWeight: "800",
  },
  date: {
    fontSize: 13,
  },
  status: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusText: {
    fontSize: 12,
    fontWeight: "800",
  },
  pdfButton: {
    alignSelf: "stretch",
  },
});
