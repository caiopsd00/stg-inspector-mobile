import { dateISO, dateParts } from "@/contracts/shared/date-parts";

export function calendarDayLabel(value: string) {
  const iso = dateISO(dateParts(value));
  return iso ? new Date(iso + "T12:00:00").toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit", year: "numeric" }) : "Selecione a data";
}
