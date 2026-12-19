import { useState } from "react";
import { Platform, Text, View } from "react-native";

import type { EquipmentReport } from "@/contracts/domain";
import { AppButton } from "@/shared/components/AppButton";
import { useAppTheme } from "@/shared/theme/theme";
import { preparePdf, savePreparedPdf, sharePreparedPdf, type PreparedPdf } from "../api";
import { refreshCatalogKind } from "../api/records";
import { permitMobileFeature } from "../mobile-update-state";
import { getSessionScope, sessionIsCurrent } from "../session-scope";

type Props = { report?: EquipmentReport; clientId: string | null };

// The data comes from the cached catalog, so it is also available offline.
// Only the PDF depends on the server.
export function LastEquipmentReport({ report, clientId }: Props) {
  const theme = useAppTheme();
  const [busy, setBusy] = useState<"" | "save" | "share">("");
  const [prepared, setPrepared] = useState<{ id: string; pdf: PreparedPdf }>();
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const muted = { color: theme.textMuted, fontSize: 13, lineHeight: 19 };
  const heading = { color: theme.textMuted, fontSize: 13, fontWeight: "700" } as const;
  if (!report) return <Text style={muted}>Esta máquina ainda não tem um atendimento anterior finalizado.</Text>;

  // A finalized visit does not change, so the file is fetched once for both buttons.
  async function run(action: "save" | "share") {
    if (!report || busy || !permitMobileFeature("pdf")) return;
    const session = getSessionScope();
    setBusy(action);
    setError("");
    setNotice("");
    try {
      const pdf = prepared?.id === report.id ? prepared.pdf
        : await preparePdf({ id: report.id, number: report.number, kind: "reports", clientId });
      if (!sessionIsCurrent(session)) return;
      setPrepared({ id: report.id, pdf });
      // On iOS the system sheet offers Save to Files and reports no save receipt.
      if (action === "share" || Platform.OS !== "android") {
        await sharePreparedPdf(pdf, action === "save" ? "Salvar PDF" : undefined);
        return;
      }
      const result = await savePreparedPdf(pdf);
      if (result === "downloads") setNotice("PDF salvo em Downloads.");
      if (result === "folder") setNotice("PDF salvo na pasta escolhida.");
    } catch (cause) {
      if (!sessionIsCurrent(session)) return;
      setError(cause instanceof Error ? cause.message : "Tente novamente.");
      // A newer visit may have replaced this one since the last refresh.
      void refreshCatalogKind("equipment").catch(() => undefined);
    } finally {
      setBusy("");
    }
  }

  return <View style={{ borderWidth: 1, borderColor: theme.border, borderLeftWidth: 3, borderLeftColor: theme.primary, borderRadius: 14, backgroundColor: theme.input }}>
    <View style={{ padding: 14, gap: 12 }}>
      <View style={{ gap: 4 }}>
        <Text accessibilityRole="header" style={heading}>Último atendimento desta máquina</Text>
        <Text style={{ color: theme.text, fontSize: 17, fontWeight: "800" }}>O.S. {report.number}</Text>
        <Text style={muted}>Finalizado em {report.date.split("-").reverse().join("/")}</Text>
      </View>
      <View style={{ flexDirection: "row", gap: 12 }}>
        <AppButton style={{ flex: 1 }} variant="secondary" loading={busy === "save"} disabled={!!busy} onPress={() => void run("save")}>Baixar PDF</AppButton>
        <AppButton style={{ flex: 1 }} variant="ghost" loading={busy === "share"} disabled={!!busy} onPress={() => void run("share")}>Compartilhar</AppButton>
      </View>
      {!!error && <Text accessibilityRole="alert" style={{ color: theme.danger, fontSize: 13, lineHeight: 19 }}>{error}</Text>}
      {!!notice && <Text accessibilityLiveRegion="polite" style={muted}>{notice}</Text>}
    </View>
    <View style={{ padding: 14, gap: 12, borderTopWidth: 1, borderTopColor: theme.border }}>
      <Text accessibilityRole="header" style={heading}>Últimas pendências{report.pendings.length ? ` (${report.pendings.length})` : ""}</Text>
      {report.pendings.map((item, index) => <View key={index} style={{ flexDirection: "row", gap: 10 }}>
        <View style={{ width: 7, height: 7, borderRadius: 4, marginTop: 8, backgroundColor: theme.primary }} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text selectable style={{ color: theme.text, fontSize: 15, lineHeight: 22 }}>{item.text}</Text>
          {!!item.reason && <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 17 }}>Motivo: {item.reason}</Text>}
        </View>
      </View>)}
      {!report.pendings.length && <Text style={muted}>Nenhuma pendência foi registrada nesse atendimento.</Text>}
    </View>
  </View>;
}
