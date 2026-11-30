import { singleService, type Reason, type Report, type Service } from "@/contracts/domain";
import { AppButton } from "@/shared/components/AppButton";
import { createId } from "@/shared/utils/id";
import { Choice, Field, Photos } from "../Fields";
import { ErrorText } from "../FormValidation";
import { ReportFold } from "../ReportFold";
import { useMobileAccordion, useMobileAccordionPath } from "../MobileAccordion";

type Props = { recordId: string; report: Report; onChange: (patch: Partial<Report>) => void };

export function ReportReasonsSection({ recordId, report, onChange }: Props) {
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const changeReason = (index: number, patch: Partial<Reason>) =>
    onChange({ reasons: report.reasons.map((r, i) => i === index ? { ...r, ...patch } : r) });
  return <>
    {report.reasons.map((reason, index) => {
      // Legacy services are combined only in the editor; all descriptions,
      // notes and photos survive, and the original local data stays untouched
      // until the operator explicitly changes this block.
      const service = singleService(reason);
      const changeService = (patch: Partial<Service>) =>
        changeReason(index, { services: [{ ...service, ...patch }] });
      return <ReportFold key={reason.id} id={reason.id} nested title={`Motivo ${index + 1}`}>
        <Field label="Descrição do motivo" multiline preserveCase errorKey={`reason.${reason.id}`} value={reason.description} onChange={(description) => changeReason(index, { description })} />
        <Field label="Serviço realizado" multiline preserveCase errorKey={`service.${service.id}`} value={service.description} onChange={(description) => changeService({ description })} />
        <Field label="Observações do serviço" multiline preserveCase value={service.notes} onChange={(notes) => changeService({ notes })} />
        <Field label="Pendências / próximos passos deste motivo" multiline preserveCase value={reason.pending} onChange={(pending) => changeReason(index, { pending })} />
        <Choice label="Serviço concluído?" errorKey={`service.${service.id}.completed`} value={service.completed || ""} inline options={[{ value: "Sim", label: "Sim" }, { value: "Não", label: "Não" }]} onChange={(completed) => changeService({ completed: completed as Service["completed"] })} />
        <Photos recordId={recordId} items={service.photos} onChange={(photos) => changeService({ photos })} />
        <ErrorText fieldKey={`services.${reason.id}`} />
        <AppButton variant="ghost" onPress={() => onChange({ reasons: report.reasons.filter((_, i) => i !== index) })}>Remover motivo</AppButton>
      </ReportFold>;
    })}
    <AppButton variant="secondary" onPress={() => {
      const id = createId("reason");
      accordion?.reveal([...path, id]);
      onChange({ reasons: [...report.reasons, { id, description: "", pending: "", services: [{ id: createId("service"), description: "", notes: "", photos: [], completed: "" }] }] });
    }}>+ Motivo</AppButton>
    <ErrorText fieldKey="reasons" />
  </>;
}
