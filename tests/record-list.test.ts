import { describe, expect, it } from "vitest";
import { newReport, withReportTeam, type Catalog } from "../src/contracts/domain";
import type { LocalEntry } from "../src/brlift/state";
import { reportListItems, inspectionListItems, filterRecords, recordDate, activeListFilterCount, emptyListFilters } from "../src/brlift/home/record-list";
import { createInspection } from "../src/features/inspections/domain/inspectionFactory";

const report = (id: string, patch: Partial<LocalEntry> = {}): LocalEntry => ({ id, kind: "reports", number: "2026-001", clientId: "c", equipmentId: "e", technicianId: "t", date: "2026-11-25", status: "draft", version: 0, createdAt: "2026-11-25T10:00:00Z", updatedAt: "2026-11-25T10:00:00Z", payload: newReport(), ...patch });
const catalog: Catalog[] = [
  { id: "c", kind: "clients", name: "Guincho São José", identifier: null, clientId: null, data: {}, active: true, version: 1 },
  { id: "t", kind: "technicians", name: "Daniel atual", identifier: "99999999999", clientId: null, data: { userId: "u" }, active: true, version: 1 },
];
describe("apresentação da lista mobile", () => {
  it("mostra cadastro atual por ID sem reescrever snapshots ou formulário", () => {
    const entry = report("r", { clientName: "Nome antigo", technicianName: "Técnico antigo" });
    const original = JSON.stringify(entry);
    const item = reportListItems([entry], catalog)[0];
    expect(item.client).toBe("Guincho São José"); expect(item.team).toBe("Daniel atual");
    expect(JSON.stringify(entry)).toBe(original);
  });
  it("ordena os cartões por edição recente sem alterar a lista persistida", () => {
    const entries = [report("old"), report("new", { updatedAt: "2026-11-25T12:00:00Z" })];
    expect(reportListItems(entries, catalog).map((r) => r.id)).toEqual(["new", "old"]);
    expect(entries.map((r) => r.id)).toEqual(["old", "new"]);
  });
  it("busca local combina número, acentos, cliente e técnico", () => {
    const items = reportListItems([report("r")], catalog);
    expect(filterRecords(items, "sao daniel 2026001")).toHaveLength(1);
    expect(filterRecords(items, "outro")).toEqual([]);
  });
  it("finalização e publicação são estados independentes", () => {
    const items = reportListItems([
      report("draft-published", { version: 1, syncedAt: "2026-11-25T10:00:00Z" }),
      report("final-local", { status: "finalized" }),
      report("old-ack", { version: 1, syncedAt: "2026-11-24T10:00:00Z" }),
    ], catalog);
    expect(filterRecords(items, "", { ...emptyListFilters(), status: "draft" }).map((r) => r.id)).toEqual(["draft-published", "old-ack"]);
    expect(filterRecords(items, "", { ...emptyListFilters(), status: "finalized" }).map((r) => r.id)).toEqual(["final-local"]);
    expect(items.find((r) => r.id === "draft-published")?.published).toBe(true);
    expect(items.find((r) => r.id === "final-local")?.canDownload).toBe(false);
  });
  it("sem versão confirmada, não apresenta rascunho como publicado", () => {
    expect(reportListItems([report("r", { syncedAt: "2026-11-25T10:00:00Z" })], catalog)[0].published).toBe(false);
  });
  it("inspeção mostra progresso real e conserva o checklist", () => {
    const inspection = createInspection();
    inspection.sections[0].items[0].situation = "A";
    const original = JSON.stringify(inspection);
    const item = inspectionListItems([inspection], { [inspection.id]: { clientId: "c", technicianId: "t", version: 1, syncedAt: inspection.updatedAt } }, catalog)[0];
    expect(item.progress?.completed).toBe(1); expect(item.progress!.total).toBeGreaterThan(1);
    expect(item.client).toBe("Guincho São José"); expect(item.published).toBe(true);
    expect(JSON.stringify(inspection)).toBe(original);
  });
  it("refaz só o cartão que mudou, e todos quando um cadastro muda", () => {
    const [kept, edited] = [report("kept"), report("edited")];
    const before = reportListItems([kept, edited], catalog);
    const after = reportListItems([kept, { ...edited, number: "2026-002" }], catalog);
    const find = (items: typeof before, id: string) => items.find((item) => item.id === id)!;
    expect(find(after, "kept")).toBe(find(before, "kept"));
    expect(find(after, "edited").number).toBe("2026-002");
    const renamed = catalog.map((item) => item.id === "c" ? { ...item, name: "Novo nome" } : item);
    expect(reportListItems([kept], renamed)[0].client).toBe("Novo nome");

    const inspection = createInspection();
    const meta = (version: number) => ({ [inspection.id]: { version, syncedAt: inspection.updatedAt } });
    expect(inspectionListItems([inspection], meta(0), catalog)[0].published).toBe(false);
    expect(inspectionListItems([inspection], meta(1), catalog)[0].published).toBe(true);
  });
  it("lista vazia e datas incompletas não causam erro", () => {
    expect(filterRecords([], "")).toEqual([]);
    expect(recordDate("inválida")).toBe("");
    expect(reportListItems([report("r", { clientId: null, technicianId: null })], [])[0]).toMatchObject({ client: "Cliente não informado", team: "Equipe não definida" });
  });
  it("combina busca, período inclusivo, cliente e qualquer profissional da equipe", () => {
    const sameDay = withReportTeam(report("same-day", { updatedAt: "2026-11-26T02:30:00Z", payload: { ...newReport(), observations: "Vazamento hidráulico no estabilizador" } }), [
      { technicianId: "t", role: "technician" },
      { technicianId: "aux", role: "auxiliary" },
    ]);
    const entries = [sameDay, { ...sameDay, id: "previous", updatedAt: "2026-11-24T12:00:00Z" },
      { ...sameDay, id: "no-date", updatedAt: "" }, { ...sameDay, id: "other-client", clientId: "c2" }, report("other-team")];
    const items = reportListItems(entries, catalog);
    const filters = { ...emptyListFilters(), from: "2026-11-25", to: "2026-11-25", clientId: "c", technicianId: "aux" };
    expect(filterRecords(items, "2026001", filters).map((item) => item.id)).toEqual(["same-day"]);
    expect(filterRecords(items, "hidraulico estabilizador", filters).map((item) => item.id)).toEqual(["same-day"]);
    expect(activeListFilterCount(filters)).toBe(3);
    expect(filterRecords(items, "", { ...emptyListFilters(), from: "2026-11-24", to: "" })).toHaveLength(4);
  });
  it("filtra inspeções pelo executor e pela data de atualização, não pelo aprovador", () => {
    const inspection = { ...createInspection(), approvedByTechnicianId: "reviewer", updatedAt: "2026-12-15T00:00:00Z" };
    const entries = inspectionListItems([inspection], { [inspection.id]: { technicianId: "t", date: "2026-11-25", version: 3 } }, catalog);
    expect(filterRecords(entries, "", { ...emptyListFilters(), to: "2026-11-25", technicianId: "t" })).toHaveLength(0);
    expect(filterRecords(entries, "", { ...emptyListFilters(), to: "2026-12-14", technicianId: "t" })).toHaveLength(1);
    expect(filterRecords(entries, "", { ...emptyListFilters(), technicianId: "reviewer" })).toHaveLength(0);
  });
});
