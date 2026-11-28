import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Text, View, type ScrollViewInstance } from "react-native";
import { alert } from "@/shared/components/app-dialog";

import {
  hasReportTravel,
  isNonTravelReport,
  reportTeam,
  validateReport,
  validateReportTeam,
  withReportTeam,
  type Report,
  type TeamMember,
} from "@/contracts/domain";
import { Screen } from "@/shared/components/Screen";
import { useAppTheme } from "@/shared/theme/theme";
import { FormHeader, FormPanel } from "@/shared/components/FormHeader";
import { RecordActions } from "./RecordActions";
import { MobileAccordion } from "./MobileAccordion";
import { useOperations } from "./state";
import { Field, Title } from "./Fields";
import { FormValidation } from "./FormValidation";
import { ReportFold } from "./ReportFold";
import { reportIssues } from "./reportValidation";
import { canSeeReport, ownTechnicianId } from "./mobileVisibility";
import { ReportEquipmentSection } from "./report/ReportEquipmentSection";
import { ReportFinalizationSection } from "./report/ReportFinalizationSection";
import { ReportIdentitySection } from "./report/ReportIdentitySection";
import { ReportPartsSection } from "./report/ReportPartsSection";
import { ReportReasonsSection } from "./report/ReportReasonsSection";
import { ReportScheduleSection } from "./report/ReportScheduleSection";

export function ReportScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const entry = useOperations((state) =>
    state.reports.find((report) => report.id === id),
  );
  const putReport = useOperations((state) => state.putReport);
  const catalog = useOperations((state) => state.catalog);
  const user = useOperations((state) => state.user);
  const theme = useAppTheme();
  const [attempted, setAttempted] = useState(false);
  const [activePath, setActivePath] = useState<string[]>([]);
  const scrollRef = useRef<ScrollViewInstance>(null);

  if (!entry || !canSeeReport(entry, user, ownTechnicianId(catalog, user))) {
    return (
      <Screen>
        <Title>Atendimento não encontrado</Title>
      </Screen>
    );
  }

  const currentEntry = entry;
  const report = currentEntry.payload as Report;
  const team = reportTeam(currentEntry);
  const showTravel = !isNonTravelReport(report.type) || hasReportTravel(report);
  const updateEntry = (patch: Partial<typeof entry>) =>
    putReport({
      ...currentEntry,
      ...patch,
      updatedAt: new Date().toISOString(),
    });
  const updateReport = (patch: Partial<Report>) =>
    updateEntry({ payload: { ...report, ...patch } });
  const updateTeam = (members: TeamMember[]) =>
    updateEntry(withReportTeam(entry, members));

  function validate() {
    setAttempted(true);
    const current = useOperations.getState().reports.find((candidate) => candidate.id === id);
    if (!current) return false;
    const issues = reportIssues(current);
    if (issues.length) {
      setActivePath(issues[0].path || []);
      scrollRef.current?.scrollTo({ y: 0, animated: true });
      return false;
    }
    try {
      validateReportTeam(current);
      validateReport(current.payload as Report, true);
      return true;
    } catch (error) {
      alert("Revisar atendimento", (error as Error).message);
      return false;
    }
  }

  function finalize() {
    const current = useOperations.getState().reports.find((candidate) => candidate.id === id);
    if (!current) throw Error("Atendimento não encontrado.");
    if (current.status !== "finalized") putReport({ ...current, status: "finalized", updatedAt: new Date().toISOString() });
  }

  const allIssues = reportIssues(entry);
  const visibleIssues = attempted ? allIssues : [];
  const sectionErrors = (section: string) => visibleIssues.filter((issue) => issue.section === section).length;
  const fold = (section: string, title: string, children: React.ReactNode) => (
    <ReportFold
      title={title}
      id={section}
      hint={({ A: "Informe cliente e equipe; veículo, solicitante e local são opcionais.", B: "Confira os dados do equipamento e as leituras do atendimento.", C: "Informe o motivo e o serviço realizado; observações, pendências e fotos são opcionais.", D: "Peças são opcionais; código, descrição e fornecedor vêm do cadastro. Quantidade e tipo de aplicação pertencem ao atendimento.", E: "Preencha os dias com dados operacionais; pausas são descontadas somente do período informado.", F: "Informe os status e as assinaturas para finalizar." } as Record<string, string>)[section]}
      errors={sectionErrors(section)}
      status={allIssues.some((issue) => issue.section === section) ? "pending" : "complete"}
    >{children}</ReportFold>
  );

  return (
    <Screen keyboardAware scrollViewRef={scrollRef} footer={<RecordActions kind="reports" id={entry.id} validate={validate} finalize={finalize} />}>
      <FormValidation issues={visibleIssues} onFieldFinished={() => undefined}>
      <MobileAccordion active={activePath} onChange={setActivePath}>
      <FormHeader eyebrow="Relatório técnico" title={entry.number ? `Atendimento ${entry.number}` : "Novo atendimento"} description="Preencha no seu ritmo, mesmo sem internet." />
      {!!visibleIssues.length && <View accessibilityRole="alert" style={{ backgroundColor: theme.danger + "14", borderColor: theme.danger, borderWidth: 1, borderRadius: 14, padding: 14, gap: 6 }}><Text style={{ color: theme.danger, fontWeight: "800", fontSize: 13 }}>Revise os campos destacados</Text><Text style={{ color: theme.text, fontSize: 12, lineHeight: 18 }}>{visibleIssues[0].message}</Text></View>}
      <FormPanel title="Identificação do atendimento">
      <Field
        label="O.S. OMIE"
        errorKey="number"
        value={entry.number}
        onChange={(number) => updateEntry({ number })}
      />
      </FormPanel>
      {fold("A", "A. Identificação", <ReportIdentitySection
        entry={entry}
        report={report}
        team={team}
        onEntryChange={updateEntry}
        onReportChange={updateReport}
        onTeamChange={updateTeam}
      />)}
      {fold("B", "B. Equipamento", <ReportEquipmentSection
        entry={entry}
        report={report}
        onEntryChange={updateEntry}
        onReportChange={updateReport}
      />)}
      {fold("C", "C. Descrição do serviço", <ReportReasonsSection
        recordId={entry.id}
        report={report}
        onChange={updateReport}
      />)}
      {fold("D", "D. Peças utilizadas / solicitadas", <ReportPartsSection
        report={report}
        onChange={updateReport}
      />)}
      {fold("E", "E. Cronograma de atendimento", <ReportScheduleSection
        entry={entry}
        report={report}
        team={team}
        catalog={catalog}
        showTravel={showTravel}
        onChange={updateReport}
      />)}
      {fold("F", "F. Status final", <ReportFinalizationSection
        entry={entry}
        report={report}
        onChange={updateReport}
      />)}
      </MobileAccordion>
      </FormValidation>
    </Screen>
  );
}
