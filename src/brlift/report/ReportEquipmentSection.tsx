import { Text } from "react-native";

import {
  permanentEquipment,
  type Report,
} from "@/contracts/domain";
import { useAppTheme } from "@/shared/theme/theme";
import { CatalogField, equipmentFields } from "../CatalogField";
import { ApplicableField, Field } from "../Fields";
import type { LocalEntry } from "../state";

type Props = {
  entry: LocalEntry;
  report: Report;
  onEntryChange: (patch: Partial<LocalEntry>) => void;
  onReportChange: (patch: Partial<Report>) => void;
};

export function ReportEquipmentSection({
  entry,
  report,
  onEntryChange,
  onReportChange,
}: Props) {
  const theme = useAppTheme();

  return (
    <>
      <CatalogField
        kind="equipment"
        showNominalCapacity={false}
        value={entry.equipmentId}
        clientId={entry.clientId}
        errorKey="equipmentId"
        initialData={permanentEquipment(report.equipment)}
        onChange={(equipmentId, item) =>
          onEntryChange({
            equipmentId,
            payload: {
              ...report,
              equipment: {
                ...(equipmentId && equipmentId === entry.equipmentId
                  ? report.equipment
                  : {}),
                ...permanentEquipment(item?.data),
              },
            },
          })
        }
      />
      {!entry.clientId && <Text style={{ color: theme.textMuted }}>Selecione o cliente para consultar ou cadastrar seus equipamentos.</Text>}
      {equipmentFields.filter(([key]) => key !== "nominalCapacity").map(([key, label]) => (
        <Field key={key} label={label} errorKey={`equipment.${key}`} value={report.equipment[key]} readOnly onChange={() => undefined} />
      ))}
      <Text style={{ color: theme.textMuted }}>Dados somente para consulta. Para criar ou alterar o cadastro, use + Equipamento ou Editar equipamento.</Text>
      <Field label="Operador" value={report.operator} onChange={(operator) => onReportChange({ operator })} />
      <Text style={{ color: theme.textMuted }}>
        Horímetro e quilometragem
      </Text>
      {(["odometer", "hourmeterLower", "hourmeterUpper"] as const).map(
        (key, index) => (
          <ApplicableField
            key={key}
            label={
              [
                "KM",
                "Hor. Inferior",
                "Hor. Superior",
              ][index]
            }
            numeric
            errorKey={`equipment.${key}`}
            value={
              key === "hourmeterLower"
                ? (report.equipment.hourmeterLower ?? report.equipment.hourmeter)
                : report.equipment[key]
            }
            onChange={(value) =>
              onReportChange({
                equipment: { ...report.equipment, [key]: value },
              })
            }
          />
        ),
      )}
    </>
  );
}
