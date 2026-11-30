import { useState } from "react";
import { alert } from "@/shared/components/app-dialog";
import { AppDialogHost } from "@/shared/components/AppDialogHost";
import { Modal, View, Text } from "react-native";
import { AlignedScrollView, ScrollAlignmentBoundary } from "@/shared/components/AlignedScrollView";
import { useAppTheme } from "@/shared/theme/theme";
import { AppButton } from "@/shared/components/AppButton";
import { createId } from "@/shared/utils/id";
import {
  canonicalDocument,
  type Catalog,
  type CatalogKind,
  permanentEquipment,
  validateEquipment,
  equipmentTypes,
} from "@/contracts/domain";
import { useOperations, type LocalCatalog } from "./state";
import { ApplicableField, Choice, Field, Title } from "./Fields";
import { reviewCatalogConflict } from "./conflicts";
import { equipmentFields } from "@/contracts/domain";
import { catalogActions } from "./catalog-policy";
import { permitMobileFeature } from "./mobile-update-state";
export { equipmentFields } from "@/contracts/domain";
const names = {
  clients: "Cliente",
  technicians: "Técnico",
  equipment: "Equipamento",
  parts: "Peça",
  vehicles: "Veículo",
  rentalCompanies: "Locadora",
};
export function CatalogField({
  kind,
  value,
  clientId,
  onChange,
  label,
  excludeIds = [],
  initialData,
  errorKey,
  showNominalCapacity = true,
}: {
  kind: CatalogKind;
  value: string | null;
  clientId?: string | null;
  onChange: (id: string | null, item?: Catalog) => void;
  label?: string;
  excludeIds?: string[];
  initialData?: Record<string, string>;
  errorKey?: string;
  showNominalCapacity?: boolean;
}) {
  const all = useOperations((s) => s.catalog),
    user = useOperations((s) => s.user),
    put = useOperations((s) => s.putCatalog),
    [edit, setEdit] = useState<LocalCatalog | null>(null),
    [modalReady, setModalReady] = useState(false),
    theme = useAppTheme();
  const items = all.filter(
      (i) =>
        i.kind === kind &&
        ((i.active && !i.deleted && !excludeIds.includes(i.id)) || (kind !== "technicians" && i.id === value)) &&
        (kind !== "technicians" || (!i.pending && !!i.data.userId)) &&
        (kind !== "equipment" || i.clientId === clientId),
    ),
    selected = items.find((i) => i.id === value);
  const actions = catalogActions(kind, user, all, selected);
  function save() {
    if (!edit || !permitMobileFeature("registrations")) return;
    try {
      if (edit.version || all.some((c) => c.id === edit.id)) {
        if (!catalogActions(kind, user, all, all.find((c) => c.id === edit.id)).edit) throw Error("Você só pode editar o último cadastro que criou deste tipo.");
      } else if (!actions.create) throw Error("Cadastro disponível somente na gestão de usuários.");
      if (kind === "equipment") validateEquipment(permanentEquipment(edit.data));
      else if (kind !== "vehicles" && !edit.name.trim()) throw Error("Informe o nome.");
      const identifier =
        kind === "equipment" || kind === "rentalCompanies"
          ? null
          : canonicalDocument(kind, edit.identifier || "");
      if (
        identifier &&
        all.some(
          (c) =>
            c.kind === kind && c.identifier === identifier && c.id !== edit.id,
        )
      )
        throw Error("Documento/código já cadastrado.");
      if (kind === "equipment" && !clientId)
        throw Error("Selecione o cliente.");
      if (kind === "vehicles" && !edit.data.rentalCompanyId) throw Error("Selecione a locadora.");
      const equipmentData = permanentEquipment(edit.data);
      if (!showNominalCapacity) equipmentData.nominalCapacity = String(selected?.data.nominalCapacity || edit.data.nominalCapacity || "");
      const item = {
        ...edit,
        name: kind === "equipment"
          ? [edit.data.type, edit.data.brand, edit.data.model, edit.data.serial].filter(Boolean).join(" ")
          : kind === "vehicles" ? identifier || "" : edit.name.trim(),
        identifier,
        clientId: kind === "equipment" ? clientId || null : null,
        pending: true,
        syncError: undefined,
        data: kind === "equipment" ? equipmentData : edit.data,
      };
      put(item);
      onChange(item.id, item);
      setEdit(null);
    } catch (e) {
      alert("Cadastro", (e as Error).message);
    }
  }
  return (
    <View style={{ gap: 7 }}>
      <Choice
        label={label || names[kind]}
        searchable
        errorKey={errorKey}
        value={value || ""}
        options={[
          { value: "", label: "Não selecionado" },
          ...items.map((i) => ({
            value: i.id,
            label: i.name + (i.identifier ? " — " + i.identifier : ""),
          })),
        ]}
        onChange={(id) =>
          onChange(
            id || null,
            items.find((i) => i.id === id),
          )
        }
      />
      {!!selected?.syncError && <Text accessibilityRole="alert" style={{ color: theme.textMuted }}>{selected.syncError} A alteração local continua salva.</Text>}
      {actions.create && <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
        <AppButton
          variant="secondary"
          disabled={kind === "equipment" && !clientId}
          onPress={() => {
            if (!permitMobileFeature("registrations")) return;
            setModalReady(false);
            setEdit({
              id: createId(kind),
              kind,
              name: "",
              identifier: "",
              clientId: clientId || null,
              data: kind === "equipment" ? permanentEquipment(initialData || {}) : {},
              active: true,
              version: 0,
            });
          }}
        >
          + {names[kind]}
        </AppButton>
        <AppButton
          variant="ghost"
          disabled={!actions.edit}
          onPress={() => { if (!permitMobileFeature("registrations")) return; setModalReady(false); setEdit(selected!); }}
        >
          Editar {names[kind].toLowerCase()}
        </AppButton>
        {!!selected?.version&&selected?.pending&&<AppButton variant="ghost" onPress={()=>reviewCatalogConflict(selected)}>Revisar conflito</AppButton>}
        {actions.archive && <AppButton
          variant="ghost"
          disabled={!selected}
          onPress={() =>
            permitMobileFeature("registrations") && alert("Excluir cadastro", "O histórico será preservado.", [
              { text: "Cancelar" },
              {
                text: "Excluir",
                onPress: () => {
                  if (!permitMobileFeature("registrations")) return;
                  put({
                    ...selected!,
                    active: false,
                    deleted: true,
                    pending: true,
                  });
                  onChange(null);
                },
              },
            ])
          }
        >
          Excluir
        </AppButton>}
      </View>}
      <ScrollAlignmentBoundary><Modal
        visible={Boolean(edit)}
        animationType="slide"
        onShow={() => setModalReady(true)}
        onRequestClose={() => setEdit(null)}
      >
        {edit && (
          <AlignedScrollView
            style={{ backgroundColor: theme.background }}
            contentStyle={{ padding: 22, paddingTop: 45, gap: 10 }}
            keyboardAware adjustKeyboardInsets
            alignmentReady={modalReady}
          >
            <Title>{edit.version ? "Editar" : "Cadastrar"} {names[kind].toLowerCase()}</Title>
            {kind !== "equipment" && kind !== "vehicles" && <Field
              label={kind === "parts" ? "Descrição da peça" : "Nome"}
              value={edit.name}
              onChange={(name) => setEdit({ ...edit, name })}
            />}
            {kind !== "equipment" && kind !== "rentalCompanies" && (
              <Field
                label={
                  kind === "clients"
                    ? "CNPJ"
                    : kind === "technicians"
                      ? "CPF"
                      : kind === "vehicles" ? "Placa" : "Código"
                }
                value={edit.identifier}
                numeric={kind === "technicians"}
                onChange={(identifier) => setEdit({ ...edit, identifier })}
              />
            )}
            {kind === "vehicles" && <>
              <CatalogField kind="rentalCompanies" value={String(edit.data.rentalCompanyId || "") || null} onChange={(id, item) => setEdit({ ...edit, data: { ...edit.data, rentalCompanyId: id, rentalCompanyName: item?.name || "" } })} />
              <Field label="Modelo (opcional)" value={String(edit.data.model || "")} onChange={(model) => setEdit({ ...edit, data: { ...edit.data, model } })} />
              <Field label="Cor (opcional)" value={String(edit.data.color || "")} onChange={(color) => setEdit({ ...edit, data: { ...edit.data, color } })} />
            </>}
            {kind === "parts" && <Field
              label="Fornecedor"
              value={edit.data.supplier as string || ""}
              onChange={(supplier) => setEdit({ ...edit, data: { ...edit.data, supplier } })}
            />}
            {kind === "equipment" && <Choice
              label="Tipo"
              value={edit.data.type as string || ""}
              options={equipmentTypes.map((value) => ({ value, label: value }))}
              onChange={(type) => setEdit({ ...edit, data: { ...edit.data, type } })}
            />}
            {kind === "equipment" && equipmentFields.filter(([key]) => key !== "type" && (showNominalCapacity || key !== "nominalCapacity")).map(([key, fieldLabel]) => {
              const Control = ["plate", "fleet"].includes(key) ? ApplicableField : Field;
              return <Control
                key={key}
                label={fieldLabel}
                value={edit.data[key] as string || ""}
                onChange={(value) => setEdit({ ...edit, data: { ...edit.data, [key]: value } })}
              />;
            })}
            <AppButton onPress={save}>Salvar cadastro</AppButton>
            <AppButton variant="secondary" onPress={() => setEdit(null)}>
              Cancelar
            </AppButton>
          </AlignedScrollView>
        )}
        {edit && <AppDialogHost scoped />}
      </Modal></ScrollAlignmentBoundary>
    </View>
  );
}
