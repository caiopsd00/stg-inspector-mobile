import { View, Text, Switch } from 'react-native';
import { dayParticipants, separateDayHours, separateDayVehicle, participantDay, setDayPresence, reportTeam, type Catalog, type Day, type DayParticipant, type DayPeriod, type Entry } from '@/contracts/domain';
import { useAppTheme } from '@/shared/theme/theme';
import { Field, Choice } from './Fields';
import { SchedulePeriods } from './SchedulePeriods';
import { ErrorText, useFormValidation } from './FormValidation';
import { ReportFold } from './ReportFold';
import { useMobileAccordion, useMobileAccordionPath } from './MobileAccordion';

export function mergeSharedPeriodEdits(person: DayParticipant, periods: DayPeriod[]) {
  if (person.sameHoursAs) {
    const saved = person.periods.map((period) => ({ ...period }));
    const seen = { outbound: 0, work: 0, inbound: 0 };
    for (const period of periods) {
      const index = seen[period.kind]++;
      const existing = saved.find((value) => value.kind === period.kind && value.id === period.id) || saved.filter((value) => value.kind === period.kind)[index];
      if (existing) { existing.odometerStart = period.odometerStart; existing.odometerEnd = period.odometerEnd; }
      else if (period.odometerStart || period.odometerEnd) saved.push({ ...period });
    }
    return saved;
  }
  return person.sameVehicleAs ? [
    ...periods.filter((period) => period.kind === 'work').map((period) => {
      const own = person.periods.find((value) => value.id === period.id);
      return { ...period, odometerStart: own?.odometerStart, odometerEnd: own?.odometerEnd };
    }),
    ...person.periods.filter((period) => period.kind !== 'work'),
  ] : periods;
}

export function DayTeam({ day, entry, technicians, showTravel, onChange }: { day: Day; entry: Entry; technicians: Catalog[]; showTravel: boolean; onChange: (patch: Partial<Day>) => void }) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const { issues } = useFormValidation();
  const team = reportTeam(entry).filter((person) => person.technicianId);
  const people = dayParticipants(day, team);
  const current = { ...day, participants: people };
  const present = people.filter((person) => person.present);
  const snapshots = (entry.payload as { teamSnapshot?: { technicianId: string; name: string }[] }).teamSnapshot;
  const name = (id: string) => technicians.find((item) => item.id === id)?.name || snapshots?.find((item) => item.technicianId === id)?.name || 'Profissional';
  const update = (id: string, patch: Partial<DayParticipant>) => onChange({ participants: people.map((person) => person.technicianId === id ? { ...person, ...patch } : person) });
  return <View style={{ gap: 12 }}>
    <Field label="Observações do dia (opcional)" multiline value={day.notes || ''} onChange={(notes) => onChange({ notes })} />
    <Text style={{ color: theme.text, fontWeight: '700' }}>Quem trabalhou neste dia?</Text>
    {team.map((member) => <View key={member.technicianId} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <Switch accessibilityLabel={name(member.technicianId)} value={people.some((person) => person.technicianId === member.technicianId && person.present)} onValueChange={(value) => { onChange({ participants: setDayPresence(current, member.technicianId, value) }); accordion?.reveal(value ? [...path, 'person-' + member.technicianId] : path); }} />
      <Text style={{ color: theme.text, flex: 1 }}>{name(member.technicianId)} ({member.role === 'auxiliary' ? 'Auxiliar' : 'Técnico'})</Text>
    </View>)}
    <ErrorText fieldKey={`day.${day.id}.team`} />
    {!team.length && <Text style={{ color: theme.textMuted }}>Adicione profissionais em Identificação antes de preencher o cronograma.</Text>}
    {!!team.length && !present.length && <Text style={{ color: theme.textMuted }}>Selecione pelo menos um profissional que trabalhou neste dia.</Text>}
    {present.map((person, index) => {
      const resolved = participantDay(current, person.technicianId);
      const references = present.slice(0, index);
      const reference = person.sameHoursAs || person.sameVehicleAs || references[0]?.technicianId;
      return <ReportFold key={person.technicianId} id={'person-' + person.technicianId} nested title={name(person.technicianId)} errors={issues.filter((issue) => issue.key.startsWith(`day.${day.id}.${person.technicianId}`) || issue.key.startsWith(`period.${day.id}.${person.technicianId}.`)).length}>
        <ErrorText fieldKey={`day.${day.id}.${person.technicianId}`} />
        {!!references.length && <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Switch accessibilityLabel="Mesmo horário" value={!!person.sameHoursAs} onValueChange={(value) => update(person.technicianId, value ? { sameHoursAs: reference } : separateDayHours(current, person.technicianId))} /><Text style={{ color: theme.text }}>Mesmo horário</Text></View>
          {!!person.sameHoursAs && <Choice label="Referência de horários" searchable value={person.sameHoursAs} options={references.map((item) => ({ value: item.technicianId, label: name(item.technicianId) }))} onChange={(sameHoursAs) => update(person.technicianId, { sameHoursAs })} />}
          {showTravel && <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}><Switch accessibilityLabel="Mesmo carro" value={!!person.sameVehicleAs} onValueChange={(value) => update(person.technicianId, value ? { sameVehicleAs: reference } : separateDayVehicle(current, person.technicianId))} /><Text style={{ color: theme.text }}>Mesmo carro</Text></View>}
          {showTravel && !!person.sameVehicleAs && <Choice label="Referência de veículo" searchable value={person.sameVehicleAs} options={references.map((item) => ({ value: item.technicianId, label: name(item.technicianId) }))} onChange={(sameVehicleAs) => update(person.technicianId, { sameVehicleAs })} />}
        </>}
        {!!person.sameVehicleAs && <Text style={{ color: theme.textMuted, fontSize: 12 }}>Mesmo carro de {name(person.sameVehicleAs)}: KM contabilizado uma única vez. Ida, volta e pausas acompanham a referência; o trabalho pode ter horários diferentes.</Text>}
        {!!person.sameHoursAs && <Text style={{ color: theme.textMuted, fontSize: 12 }}>Horários e pausas acompanham {name(person.sameHoursAs)}. O KM continua individual quando não é o mesmo carro.</Text>}
        {!!(resolved.odometerStart || resolved.odometerEnd) && <Text style={{ color: theme.textMuted, fontSize: 12 }}>KM histórico do dia: {resolved.odometerStart || '—'} / {resolved.odometerEnd || '—'}. Informe as novas leituras em cada período.</Text>}
        <SchedulePeriods day={resolved} errorPrefix={`period.${day.id}.${person.technicianId}`} showTravel={showTravel} sharedTravel={!!person.sameVehicleAs} sharedHours={!!person.sameHoursAs} onChange={(periods) => update(person.technicianId, { periods: mergeSharedPeriodEdits(person, periods) })} />
      </ReportFold>;
    })}
  </View>;
}
