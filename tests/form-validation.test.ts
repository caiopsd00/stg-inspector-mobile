import { describe, expect, it } from "vitest";
import { newReport, type Entry } from "../src/contracts/domain";
import { createInspection } from "../src/features/inspections/domain/inspectionFactory";
import { reportIssues } from "../src/brlift/reportValidation";
import { inspectionIssues } from "../src/brlift/inspectionValidation";
import { canSeeInspection, canSeeReport } from "../src/brlift/mobileVisibility";
import { buildTextValues } from "../src/features/inspections/services/docx/textValues";

describe("finalização dos formulários mobile", () => {
  it("aponta campos e seções do atendimento sem impedir salvamento parcial", () => {
    const entry: Entry = {
      id: "local", kind: "reports", number: "", clientId: null,
      technicianId: null, equipmentId: null, date: "2026-10-27",
      status: "draft", payload: newReport(), version: 0,
      createdAt: "2026-10-27T00:00:00Z", updatedAt: "2026-10-27T00:00:00Z",
    };
    const issues = reportIssues(entry);
    expect(issues).toContainEqual(expect.objectContaining({ key: "number", section: "number" }));
    expect(issues).toContainEqual(expect.objectContaining({ key: "team.0", section: "A" }));
    expect(issues).toContainEqual(expect.objectContaining({ key: "equipmentId", section: "B" }));
    expect(issues).toContainEqual(expect.objectContaining({ key: "reasons", section: "C" }));
    expect(issues).toContainEqual(expect.objectContaining({ key: "technicianSignature", section: "F" }));
    expect(issues).toContainEqual(expect.objectContaining({ key: "clientSignature", section: "F" }));
    expect(reportIssues({ ...entry, number: "AT-01" }).some((issue) => issue.key === "number")).toBe(false);
  });

  it("exige resultado restrito, vínculo e duas assinaturas na inspeção", () => {
    const inspection = createInspection();
    const initial = inspectionIssues(inspection, {});
    expect(initial.some((issue) => issue.key === "011")).toBe(true);
    expect(initial.some((issue) => issue.key === "technicianSignature")).toBe(true);
    expect(initial.some((issue) => issue.key === "clientSignature")).toBe(true);
    inspection.documentFields["011"] = "Aprovada";
    inspection.technicianSignature = { uri: "file:///tecnico.png" };
    inspection.clientSignature = { uri: "file:///cliente.png" };
    const updated = inspectionIssues(inspection, { clientId: "cliente", technicianId: "tecnico", equipmentId: "equipamento" });
    expect(updated.some((issue) => ["011", "technicianSignature", "clientSignature", "clientId", "technicianId", "equipmentId"].includes(issue.key))).toBe(false);
  });

  it("não mostra registro de outro técnico no cache offline", () => {
    const report: Entry & { ownerUserId?: string } = {
      id: "r", kind: "reports", number: "AT", clientId: "c", technicianId: "tec-B",
      equipmentId: "eq", date: "2026-10-27", status: "draft", payload: newReport(),
      version: 1, createdAt: "2026-10-27T00:00:00Z", updatedAt: "2026-10-27T00:00:00Z",
      ownerUserId: "user-A",
    };
    const user = { id: "user-A", role: "technician" as const };
    expect(canSeeReport(report, user, "tec-A")).toBe(false);
    expect(canSeeReport({ ...report, technicianId: "tec-A" }, user, "tec-A")).toBe(true);
    expect(canSeeReport({ ...report, technicianId: null }, user, "tec-A")).toBe(false);
    const inspection = createInspection();
    expect(canSeeInspection(inspection, { technicianId: "tec-B", ownerUserId: "user-A", version: 1 }, user, "tec-A")).toBe(false);
    expect(canSeeInspection(inspection, { technicianId: "tec-A" }, user, "tec-A")).toBe(true);
  });

  it("documento offline usa realizador como examinador e respeita a vistoria rejeitada", () => {
    const inspection = createInspection();
    inspection.documentFields["009"] = "Nome antigo";
    inspection.documentFields["164"] = "Técnico correto";
    inspection.documentFields["011"] = "Rejeitada";
    inspection.finalizedAt = "2026-10-27T00:00:00Z";
    inspection.sections.forEach((section) => section.items.forEach((item) => { item.situation = "A"; }));
    const values = buildTextValues(inspection);
    expect(values["009"]).toBe("Técnico correto");
    expect(values["164"]).toBe("Técnico correto");
    expect(values["011"]).toBe("Rejeitada");
    expect(values["161"]).toBe("não está apto");
  });
});
