import { dayPeriods, dayTotals, hasDayData, hasPeriodData, periodLabels, periodSummary, formatDuration } from "@/contracts/domain";
import type { Inspection } from "../domain/types";

// Presentation only. It never normalizes or persists old inspection data.
export function inspectionDocumentLines(inspection: Inspection) {
  const fields = inspection.documentFields;
  const lines: string[] = [];
  if (inspection.clientSnapshot) lines.push("Cliente: " + inspection.clientSnapshot.name, "CNPJ: " + (inspection.clientSnapshot.identifier || "Não informado"));
  for (const [key, label] of [["equipmentBrand", "Marca"], ["equipmentPlate", "Placa"], ["equipmentFleet", "Frota"], ["hourmeterUpper", "Horímetro superior"]])
    if (fields[key]) lines.push(label + ": " + fields[key]);
  if (inspection.vehicleSnapshot) lines.push("Veículo: " + Object.values(inspection.vehicleSnapshot).filter(Boolean).join(" · "));
  const days = (inspection.days || []).filter(hasDayData);
  if (!days.length) return lines;
  lines.push("CRONOGRAMA DE INSPEÇÃO");
  const total = { work: 0, travel: 0, km: 0 };
  for (const [i, day] of days.entries()) {
    const totals = dayTotals(day);
    total.work += totals.work; total.travel += totals.travel; total.km += totals.km;
    lines.push(`Dia ${i + 1} — ${new Date(day.date + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" })}`);
    if (day.notes) lines.push("Observações do dia: " + day.notes);
    for (const kind of ["outbound", "work", "inbound"] as const)
      dayPeriods(day).filter((p) => p.kind === kind && hasPeriodData(p)).forEach((p, index) => lines.push(
        `${periodLabels[kind]} ${index + 1}: ${p.start || "—"} às ${p.end || "—"} · Pausa: ${formatDuration(Number(p.pauseMinutes || 0))}`,
        `KM inicial: ${p.odometerStart || "—"} · KM final: ${p.odometerEnd || "—"}`,
        `Totais ${kind === "outbound" ? "ida" : kind === "inbound" ? "volta" : "trabalho"} ${index + 1}: ${periodSummary(p)}`,
      ));
    lines.push(`Resumo do dia: ${formatDuration(totals.work)} de trabalho · ${formatDuration(totals.travel)} de deslocamento · ${totals.km} km`);
  }
  lines.push("RESUMO DO CRONOGRAMA", `${formatDuration(total.work)} de trabalho · ${formatDuration(total.travel)} de deslocamento · ${total.km} km. Pausas já descontadas.`);
  return lines;
}
