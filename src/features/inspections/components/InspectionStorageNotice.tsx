import { Text, View } from "react-native";

import { useAppTheme } from "@/shared/theme/theme";
import { useInspectionStore } from "../storage/useInspectionStore";

export function InspectionStorageNotice() {
  const error = useInspectionStore((state) => state.storageError);
  const theme = useAppTheme();
  if (!error) return null;

  return (
    <View
      accessibilityRole="alert"
      style={{
        backgroundColor: theme.surfaceAlt,
        borderLeftColor: theme.danger,
        borderLeftWidth: 3,
        padding: 10,
      }}
    >
      <Text style={{ color: theme.danger, fontWeight: "700" }}>
        Falha ao salvar os dados locais: {error}
      </Text>
    </View>
  );
}
