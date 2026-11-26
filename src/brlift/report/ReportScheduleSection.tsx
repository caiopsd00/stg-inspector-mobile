import { Text } from "react-native";

import {
  dayParticipants,
  dayTotals,
  formatDuration,
  hasDayData,
  newDay,
  type Day,
  type Report,
  type TeamMember,
} from "@/contracts/domain";
import { AppButton } from "@/shared/components/AppButton";
import { useAppTheme } from "@/shared/theme/theme";
import { createId } from "@/shared/utils/id";
import { DateField } from "../DateField";
import { calendarDayLabel } from "../date-utils";
import { DayTeam } from "../DayTeam";
import { ErrorText, useFormValidation } from "../FormValidation";
import { ReportFold } from "../ReportFold";
import { useMobileAccordion, useMobileAccordionPath } from "../MobileAccordion";
import type { LocalCatalog, LocalEntry } from "../state";

type Props = {
  entry: LocalEntry;
  report: Report;
  team: TeamMember[];
  catalog: LocalCatalog[];
  showTravel: boolean;
  onChange: (patch: Partial<Report>) => void;
};

export function ReportScheduleSection({
  entry,
  report,
  team,
  catalog,
  showTravel,
  onChange,
}: Props) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const { issues } = useFormValidation();
  return (
    <>
      {report.days.map((day, index) => {
        const change = (patch: Partial<Day>) =>
          onChange({
            days: report.days.map((current, currentIndex) =>
              currentIndex === index ? { ...current, ...patch } : current,
            ),
          });
        let summary = "Dia sem informação operacional";
        try {
          if (hasDayData(day)) {
            const totals = dayTotals(day);
            summary =
              formatDuration(totals.work) +
              " trabalho / " +
              formatDuration(totals.travel) +
              " deslocamento / " +
              totals.km +
              " km";
          }
        } catch (error) {
          summary = (error as Error).message;
        }
        const dayErrors = issues.filter((issue) => issue.key.includes(`.${day.id}.`) || issue.key === `day.${day.id}.totals`);
        return (
          <ReportFold
            key={day.id}
            id={day.id}
            nested
            title={`Dia ${index + 1}`}
            hint={calendarDayLabel(day.date)}
            errors={dayErrors.length}
          >
            <DateField
              label="Data do dia"
              errorKey={`day.${day.id}.date`}
              value={day.date}
              onChange={(date) => change({ date })}
            />
            <ErrorText fieldKey={`day.${day.id}.team`} />
            <ErrorText fieldKey={`day.${day.id}.periods`} />
            <ErrorText fieldKey={`day.${day.id}.totals`} />
            <DayTeam
              day={day}
              entry={entry}
              technicians={catalog.filter(
                (item) => item.kind === "technicians",
              )}
              showTravel={showTravel}
              onChange={change}
            />
            <Text style={{ color: theme.text }}>{summary}</Text>
            <AppButton
              variant="ghost"
              onPress={() =>
                onChange({
                  days: report.days.filter(
                    (_, currentIndex) => currentIndex !== index,
                  ),
                })
              }
            >
              Remover dia
            </AppButton>
          </ReportFold>
        );
      })}
      <AppButton
        variant="secondary"
        onPress={() => {
          const day = newDay(createId("day"));
          accordion?.reveal([...path, day.id]);
          onChange({
            days: [
              ...report.days,
              { ...day, participants: dayParticipants(day, team) },
            ],
          });
        }}
      >
        + Dia de atendimento
      </AppButton>
      <ErrorText fieldKey="schedule.travel" />
    </>
  );
}
