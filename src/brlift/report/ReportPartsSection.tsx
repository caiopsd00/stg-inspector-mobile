import { Text } from "react-native";

import type { Part, Report } from "@/contracts/domain";
import { AppButton } from "@/shared/components/AppButton";
import { useAppTheme } from "@/shared/theme/theme";
import { createId } from "@/shared/utils/id";
import { Choice, Field } from "../Fields";
import { CatalogField } from "../CatalogField";
import { ErrorText, useFormValidation } from "../FormValidation";
import { ReportFold } from "../ReportFold";
import { useMobileAccordion, useMobileAccordionPath } from "../MobileAccordion";

type Props = {
  report: Report;
  onChange: (patch: Partial<Report>) => void;
};

export function ReportPartsSection({ report, onChange }: Props) {
  const theme = useAppTheme();
  const accordion = useMobileAccordion();
  const path = useMobileAccordionPath();
  const { issues } = useFormValidation();
  const updatePart = (index: number, patch: Partial<Part>) =>
    onChange({
      parts: report.parts.map((part, currentIndex) =>
        currentIndex === index ? { ...part, ...patch } : part,
      ),
    });

  return (
    <>
      {report.parts.map((part, index) => (
        <ReportFold
          key={part.id}
          id={part.id}
          nested
          title={`Peça ${index + 1}`}
          errors={issues.filter((issue) => issue.key.startsWith(`part.${part.id}.`)).length}
        >
          <CatalogField
            kind="parts"
            label="Peça do catálogo"
            value={part.catalogId || null}
            errorKey={`part.${part.id}.code`}
            onChange={(id, item) => updatePart(index, {
              catalogId: id || undefined,
              code: item?.identifier || "",
              description: item?.name || "",
              supplier: (item?.data.supplier as string) || "",
              codeHistory: (item?.data.codeHistory as string[]) || [],
            })}
          />
          <Field
            label="Código da peça"
            value={part.code}
            readOnly
            onChange={() => undefined}
          />
          <Field
            label="Descrição da peça"
            value={part.description}
            readOnly
            onChange={() => undefined}
          />
          <Field
            label="Fornecedor"
            value={part.supplier}
            readOnly
            onChange={() => undefined}
          />
          <Field
            label="Quantidade"
            numeric
            errorKey={`part.${part.id}.quantity`}
            value={part.quantity}
            onChange={(quantity) =>
              updatePart(index, { quantity: Number(quantity) })
            }
          />
          <Choice
            label="Tipo de aplicação"
            errorKey={`part.${part.id}.kind`}
            value={part.kind}
            options={[
              { value: "requested", label: "Solicitação" },
              { value: "replaced", label: "Substituição" },
            ]}
            onChange={(kind) =>
              updatePart(index, { kind: kind as Part["kind"] })
            }
          />
          {!!part.codeHistory.length && <Text style={{ color: theme.textMuted }}>
            Códigos anteriores: {part.codeHistory.join(", ")}
          </Text>}
          <AppButton
            variant="ghost"
            onPress={() =>
              onChange({
                parts: report.parts.filter(
                  (_, currentIndex) => currentIndex !== index,
                ),
              })
            }
          >
            Remover peça
          </AppButton>
        </ReportFold>
      ))}
      <AppButton
        variant="secondary"
        onPress={() => {
          const id = createId("part");
          accordion?.reveal([...path, id]);
          onChange({
            parts: [
              ...report.parts,
              {
                id,
                code: "",
                description: "",
                supplier: "",
                quantity: 1,
                kind: "requested",
                codeHistory: [],
              },
            ],
          });
        }}
      >
        + Adicionar peça ao atendimento
      </AppButton>
      <ErrorText fieldKey="parts" />
    </>
  );
}
