import { alert } from '@/shared/components/app-dialog';
import { Text } from 'react-native';
import { changeEntryClient, changeReportType, hasReportTravel, isNonTravelReport, type Report, type TeamMember } from '@/contracts/domain';
import { AppButton } from '@/shared/components/AppButton';
import { useAppTheme } from '@/shared/theme/theme';
import type { LocalEntry } from '../state';
import { CatalogField } from '../CatalogField';
import { Choice, Field } from '../Fields';
import { useFormValidation } from '../FormValidation';
import { ReportFold } from '../ReportFold';
import { useMobileAccordion, useMobileAccordionPath } from '../MobileAccordion';

type Props = { entry: LocalEntry; report: Report; team: TeamMember[]; onEntryChange: (patch: Partial<LocalEntry>) => void; onReportChange: (patch: Partial<Report>) => void; onTeamChange: (members: TeamMember[]) => void };
export function ReportIdentitySection({ entry, report, team, onEntryChange, onReportChange, onTeamChange }: Props) {
  const theme = useAppTheme();
  const { issues } = useFormValidation();
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const teamErrors = issues.filter((issue) => issue.key.startsWith('team.'));
  const changeType = (type: string) => {
    if (isNonTravelReport(type) && hasReportTravel(report)) alert('Tipo de atendimento', 'O atendimento interno ou remoto usa somente períodos de trabalho. Remover os dados de deslocamento do cronograma?', [{ text: 'Cancelar', style: 'cancel' }, { text: 'Remover deslocamentos', onPress: () => onReportChange(changeReportType(report, type)) }]);
    else onReportChange(changeReportType(report, type));
  };
  return <>
    <CatalogField kind="clients" errorKey="clientId" value={entry.clientId} onChange={(clientId) => onEntryChange(changeEntryClient(entry, clientId))} />
    <CatalogField kind="vehicles" value={entry.vehicleId || null} onChange={(vehicleId) => onEntryChange({ vehicleId })} />
    <Choice label="Tipo de atendimento" value={report.type} inline options={[{ value: 'externo', label: 'Externo' }, { value: 'interno', label: 'Interno (Galpão BR LIFT)' }, { value: 'remoto', label: 'Remoto' }]} onChange={changeType} />
    <Field label="Solicitante" value={report.requester} onChange={(requester) => onReportChange({ requester })} />
    {!isNonTravelReport(report.type) && <Field label="Local" value={report.location} onChange={(location) => onReportChange({ location })} />}
    <ReportFold id="team" nested title="Equipe do atendimento" errors={teamErrors.length}>
      {team.map((member, index) => <ReportFold key={index} id={`tech-${index}`} nested title={`Profissional ${index + 1}`} errors={teamErrors.filter((issue) => issue.key.startsWith(`team.${index}`)).length}>
        <CatalogField kind="technicians" label={`Profissional ${index + 1}`} errorKey={`team.${index}`} value={member.technicianId || null} excludeIds={team.filter((_, other) => other !== index).map((other) => other.technicianId)} onChange={(id) => onTeamChange(team.map((person, i) => i === index ? { ...person, technicianId: id || '' } : person))} />
        <Choice label="Função" value={member.role} options={[{ value: 'technician', label: 'Técnico' }, { value: 'auxiliary', label: 'Auxiliar' }]} onChange={(role) => onTeamChange(team.map((person, i) => i === index ? { ...person, role: role as TeamMember['role'] } : person))} />
        <Choice label="Serviço cobrado?" errorKey={`team.${index}.charged`} value={member.charged || ''} options={[{ value: 'Sim', label: 'Sim' }, { value: 'Não', label: 'Não' }]} onChange={(charged) => onTeamChange(team.map((person, i) => i === index ? { ...person, charged: charged as TeamMember['charged'] } : person))} />
        {team.length > 1 && <AppButton variant="ghost" onPress={() => onTeamChange(team.filter((_, i) => i !== index))}>Remover da equipe</AppButton>}
      </ReportFold>)}
      <AppButton variant="secondary" onPress={() => { onTeamChange([...team, { technicianId: '', role: 'technician' }]); accordion?.reveal([...path, 'team', `tech-${team.length}`]); }}>+ Adicionar profissional</AppButton>
    </ReportFold>
    {isNonTravelReport(report.type) && <Text style={{ color: theme.textMuted, fontSize: 12, lineHeight: 19 }}>Atendimento interno ou remoto: não há períodos de ida/volta. Informe o KM do período de trabalho ou marque N/A.</Text>}
    {isNonTravelReport(report.type) && hasReportTravel(report) && <AppButton variant="secondary" onPress={() => changeType(report.type)}>Remover deslocamentos do cronograma</AppButton>}
  </>;
}
