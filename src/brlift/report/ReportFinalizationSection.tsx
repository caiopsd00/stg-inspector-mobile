import type { Report } from "@/contracts/domain";
import type { LocalEntry } from "../state";
import { useOperations } from "../state";
import { Choice, Field, Signature } from "../Fields";

type Props = {
  entry: LocalEntry;
  report: Report;
  onChange: (patch: Partial<Report>) => void;
};

export function ReportFinalizationSection({
  entry,
  report,
  onChange,
}: Props) {
  const catalog = useOperations((state) => state.catalog);
  return (
    <>
      {(["concluded", "released"] as const).map((key, index) => (
        <Choice
          key={key}
          label={
            [
              "Atendimento concluído",
              "Equipamento liberado",
              "Fotos enviadas",
            ][index]
          }
          value={report[key]}
          errorKey={key}
          inline
          options={[
            { value: "Sim", label: "Sim" },
            { value: "Não", label: "Não" },
          ]}
          onChange={(value) => onChange({ [key]: value })}
        />
      ))}
      <Field
        label="Observações finais"
        multiline
        value={report.observations}
        onChange={(observations) => onChange({ observations })}
      />
      <Signature
        recordId={entry.id}
        label={report.primaryTechnicianRole === "auxiliary" ? "Assinatura do auxiliar" : "Assinatura do técnico"}
        defaultName={catalog.find((item) => item.id === entry.technicianId)?.name || entry.technicianName}
        errorKey="technicianSignature"
        value={report.technicianSignature}
        onChange={(technicianSignature) => onChange({ technicianSignature })}
      />
      <Signature
        recordId={entry.id}
        label="Assinatura do cliente"
        defaultName={report.requester || catalog.find((item) => item.id === entry.clientId)?.name || entry.clientName}
        errorKey="clientSignature"
        value={report.clientSignature}
        onChange={(clientSignature) => onChange({ clientSignature })}
      />
    </>
  );
}
