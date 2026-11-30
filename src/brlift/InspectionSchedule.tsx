import { Text, View } from "react-native";
import { dayTotals, formatDuration, hasDayData, newDay, type Day } from "@/contracts/domain";
import type { Inspection } from "@/features/inspections/domain/types";
import { useAppTheme } from "@/shared/theme/theme";
import { AppButton } from "@/shared/components/AppButton";
import { createId } from "@/shared/utils/id";
import { DateField } from "./DateField";
import { calendarDayLabel } from "./date-utils";
import { Field } from "./Fields";
import { SchedulePeriods } from "./SchedulePeriods";
import { ReportFold } from "./ReportFold";
import { useMobileAccordion, useMobileAccordionPath } from "./MobileAccordion";
import { useOperations } from "./state";

export function InspectionSchedule({ inspection, onChange }: { inspection: Inspection; onChange: (patch: Partial<Inspection>) => void }) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const technicianId = useOperations((state) => state.inspectionMeta[inspection.id]?.technicianId);
  const technician = useOperations((state) => state.catalog.find((item) => item.id === technicianId));
  const days = inspection.days || [];
  const update = (id: string, patch: Partial<Day>) => onChange({ days: days.map((day) => day.id === id ? { ...day, ...patch } : day) });
  return <View style={{ gap: 12 }}>
    <Text style={{ color: theme.textMuted, fontSize: 12 }}>{technician ? `Técnico: ${technician.name}` : "Selecione o técnico em Identificação."}</Text>
    {days.map((day, i) => {
      let summary = "Dia sem dados operacionais: não será contabilizado.";
      try { if (hasDayData(day)) { const t = dayTotals(day); summary = `${formatDuration(t.work)} de trabalho · ${formatDuration(t.travel)} de deslocamento · ${t.km} km`; } } catch (error) { summary = (error as Error).message; }
      return <ReportFold key={day.id} id={day.id} nested title={`Dia ${i + 1}`} hint={calendarDayLabel(day.date)}>
        <DateField label="Data do dia" errorKey={`day.${day.id}.date`} value={day.date} onChange={(date) => update(day.id, { date })} />
        <Field label="Observações do dia" multiline value={day.notes || ""} onChange={(notes) => update(day.id, { notes })} />
        <SchedulePeriods day={day} showTravel errorPrefix={`period.${day.id}`} onChange={(periods) => update(day.id, { periods })} />
        <Text style={{ color: theme.text }}>{summary}</Text>
        <AppButton variant="ghost" onPress={() => onChange({ days: days.filter((d) => d.id !== day.id) })}>Remover dia</AppButton>
      </ReportFold>;
    })}
    <AppButton variant="secondary" onPress={() => { const day = { ...newDay(createId("day")), periods: [] }; onChange({ days: [...days, day] }); accordion?.reveal([...path, day.id]); }}>+ Dia de inspeção</AppButton>
  </View>;
}
