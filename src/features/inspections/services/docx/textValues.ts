import type { Inspection, InspectionItem } from "../../domain/types";

function escapeXml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function normalizeText(value?: string) {
  return escapeXml(value?.trim() || "");
}

function getField(inspection: Inspection, key: string) {
  return inspection.documentFields[key]?.trim() || "";
}

function getAllItems(inspection: Inspection) {
  return inspection.sections.flatMap((section) =>
    section.items.map((item) => ({ sectionName: section.name, item })),
  );
}

function getComputedInspectionResult(inspection: Inspection) {
  const items = getAllItems(inspection);
  if (items.some(({ item }) => item.situation === "C")) return "Não aprovado";
  if (items.some(({ item }) => item.situation === "B")) {
    return "Aprovado com recomendações";
  }
  return "Aprovado";
}

function formatNonConformities(
  items: { sectionName: string; item: InspectionItem }[],
) {
  if (!items.length) return "Nenhum item registrado.";

  return items
    .map(({ item, sectionName }) => {
      const observation = item.observation.trim()
        ? ` - ${item.observation.trim()}`
        : "";
      return `${item.code} - ${item.name} (${sectionName})${observation}`;
    })
    .join("\n");
}

export function buildTextValues(inspection: Inspection) {
  const values: Record<string, string> = {};
  const allItems = getAllItems(inspection);
  const criticalItems = allItems.filter(({ item }) => item.situation === "C");
  const maintenanceItems = allItems.filter(({ item }) => item.situation === "B");
  const result = getComputedInspectionResult(inspection);

  Object.entries(inspection.documentFields).forEach(([key, value]) => {
    values[key] = value;
  });
  values["009"] = getField(inspection, "164") || getField(inspection, "009");
  values["164"] = values["009"];
  values["011"] =
    getField(inspection, "011") && getField(inspection, "011") !== "Em andamento"
      ? getField(inspection, "011")
      : result;

  inspection.sections.forEach((section) => {
    section.items.forEach((item) => {
      values[`s_${item.code}`] = item.situation || "";
      values[`o_${item.code}`] = item.observation || "";
    });
  });

  values["156"] = formatNonConformities(criticalItems);
  values["157"] = formatNonConformities(maintenanceItems);
  values["158"] = getField(inspection, "002") || getField(inspection, "001");
  values["159"] = getField(inspection, "008");
  values["160"] = getField(inspection, "003");
  values["161"] = values["011"] === "Rejeitada" ? "não está apto" : "está apto";
  values["162"] = criticalItems.length
    ? "As falhas críticas listadas devem ser corrigidas antes da liberação operacional."
    : maintenanceItems.length
      ? "Os itens classificados como B devem entrar na programação de manutenção e reparo."
      : "Não foram identificadas não conformidades impeditivas no momento da inspeção.";
  values["163"] = "";
  if (!inspection.finalizedAt || allItems.some(({ item }) => !item.situation)) {
    values["011"] = "Em andamento - rascunho";
    values["161"] = "está com avaliação incompleta";
    values["162"] =
      "Inspeção não finalizada. Este rascunho não comprova liberação operacional.";
  }
  return values;
}

export function replaceTextPlaceholders(
  xml: string,
  values: Record<string, string>,
) {
  return xml.replace(/\{\{([^}]+)\}\}/g, (_match, key: string) =>
    normalizeText(values[key]),
  );
}
