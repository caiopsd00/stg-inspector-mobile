import { View, Text } from 'react-native';
import { dayPeriods, orderedPeriods, periodLabels, periodSummary, formatDuration, periodContinuityIssues, type Day, type DayPeriod } from '@/contracts/domain';
import { AppButton } from '@/shared/components/AppButton';
import { useAppTheme } from '@/shared/theme/theme';
import { createId } from '@/shared/utils/id';
import { ApplicableField, Field } from './Fields';
import { TimeField } from './TimeField';
import { useFormValidation } from './FormValidation';
import { ReportFold } from './ReportFold';
import { useMobileAccordion, useMobileAccordionPath } from './MobileAccordion';

export function SchedulePeriods({ day, showTravel, onChange, sharedTravel = false, sharedHours = false, errorPrefix }: { day: Day; showTravel: boolean; onChange: (periods: DayPeriod[]) => void; sharedTravel?: boolean; sharedHours?: boolean; errorPrefix?: string }) {
  const theme = useAppTheme();
  const periods = dayPeriods(day);
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const { issues } = useFormValidation();
  const names = { outbound: 'Ida', work: 'Trabalho', inbound: 'Volta' };
  const continuity = periodContinuityIssues(periods);
  const summary = (period: DayPeriod) => { try { return periodSummary(period); } catch (error) { return (error as Error).message; } };
  return <View style={{ gap: 12 }}>
    <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>Cada período deve terminar no mesmo dia, até 23:59. Para continuar após meia-noite, adicione outro dia ao cronograma e informe o horário a partir de 00:00.</Text>
    {(['outbound', 'work', 'inbound'] as const).filter((kind) => showTravel || kind === 'work').map((kind) => {
      const items = periods.filter((period) => period.kind === kind);
      const group = 'periods-' + kind;
      const sharedTiming = sharedHours || sharedTravel && kind !== 'work';
      const groupErrors = issues.filter((issue) => items.some((period) => issue.key.startsWith(`${errorPrefix}.${period.id}.`)));
      return <ReportFold key={kind} id={group} nested title={periodLabels[kind]} errors={groupErrors.length} status={!items.length ? 'empty' : items.every((item) => item.start && item.end) ? 'complete' : 'pending'}>
        {items.map((period, index) => {
          const key = `${errorPrefix}.${period.id}`;
          const update = (patch: Partial<DayPeriod>) => onChange(periods.map((value) => value.id === period.id && value.kind === kind ? { ...value, ...patch } : value));
          return <ReportFold key={period.id} id={period.id} nested title={names[kind] + ' ' + (index + 1)} errors={groupErrors.filter((issue) => issue.key.startsWith(key + '.')).length} hint={`${period.start || '—'} às ${period.end || '—'} · pausa: ${formatDuration(Number(period.pauseMinutes || 0))} · ${summary(period)}`}>
            {!sharedTiming && <>
              <TimeField label="Início" errorKey={key + '.start'} value={period.start} onChange={(start) => update({ start })} />
              <TimeField label="Fim" errorKey={key + '.end'} value={period.end} onChange={(end) => update({ end })} />
              <Field label="Pausa em minutos (opcional)" numeric errorKey={key + '.pause'} value={period.pauseMinutes} onChange={(pauseMinutes) => update({ pauseMinutes })} />
            </>}
            {sharedTravel ? <Text style={{ color: theme.textMuted }}>KM compartilhado: {period.odometerStart || '—'} / {period.odometerEnd || '—'}</Text> : <>
              <ApplicableField label="KM inicial" numeric errorKey={key + '.odometerStart'} value={period.odometerStart || ''} onChange={(odometerStart) => update({ odometerStart })} />
              <ApplicableField label="KM final" numeric errorKey={key + '.odometerEnd'} value={period.odometerEnd || ''} onChange={(odometerEnd) => update({ odometerEnd })} />
            </>}
            {continuity.filter((issue) => issue.id === period.id).map((issue) => <Text key={issue.field} accessibilityRole="alert" style={{ color: theme.danger }}>{issue.message}</Text>)}
            <Text style={{ color: theme.textMuted, fontSize: 12 }}>Total do item: {summary(period)}</Text>
            {!sharedTiming && <AppButton variant="ghost" onPress={() => onChange(periods.filter((value) => value.id !== period.id || value.kind !== kind))}>Remover período</AppButton>}
          </ReportFold>;
        })}
        {sharedTiming && !items.length && <Text style={{ color: theme.textMuted }}>Nenhum período informado pelo profissional de referência.</Text>}
        {!sharedTiming && <AppButton variant="secondary" onPress={() => {
          const id = createId('period');
          const order = { outbound: 0, work: 1, inbound: 2 };
          const previous = orderedPeriods(periods).filter((value) => order[value.kind] <= order[kind]).at(-1);
          onChange([...periods, { id, kind, start: previous?.end || '', end: '', pauseMinutes: '', odometerStart: previous?.odometerEnd || '', odometerEnd: '' }]);
          accordion?.reveal([...path, group, id]);
        }}>+ {names[kind]}</AppButton>}
      </ReportFold>;
    })}
  </View>;
}
