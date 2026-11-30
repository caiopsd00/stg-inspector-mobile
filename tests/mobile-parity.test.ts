import { describe, expect, it } from "vitest";
import {
  newReport, newDay, withReportTeam, reportTeam, singleService, periodMinutes,
  periodContinuityIssues, dayTotals, participantDay, participantTotals,
  formatDuration, periodSummary, validateSchedule, canonicalDocument,
  changeReportType, type Day, type DayPeriod, type Entry,
} from "../src/contracts/domain";
import { catalogActions } from "../src/brlift/catalog-policy";
import { currentInspectionIdentity } from "../src/brlift/current-identity";
import { inspectionDocumentLines } from "../src/features/inspections/services/documentSchedule";
import { createInspection } from "../src/features/inspections/domain/inspectionFactory";
import { getAdjacentTarget } from "../src/features/inspections/services/progressService";
import { canSeeInspection, canSeeReport } from "../src/brlift/mobileVisibility";
import { reportIssues } from "../src/brlift/reportValidation";
import { withOwnPeriodReading } from "../src/contracts/scheduleDomain";
import { calendarDayLabel } from "../src/brlift/date-utils";
import { documentFilename } from "../src/brlift/document-filename";

const period = (id: string, kind: DayPeriod["kind"], start: string, end: string, km1 = "100", km2 = "110", pauseMinutes = "0"): DayPeriod =>
  ({ id, kind, start, end, pauseMinutes, odometerStart: km1, odometerEnd: km2 });
const entry = (): Entry => ({ id: "r", kind: "reports", number: "OS-1", clientId: "c", technicianId: "a", equipmentId: "e", date: "2026-11-25", status: "draft", payload: newReport(), version: 0, createdAt: "t0", updatedAt: "t1" });

describe("paridade das correções com preservação das regras mobile", () => {
  it("datas mostram dia da semana e arquivos usam cliente/OS sem caracteres de caminho", () => {
    expect(calendarDayLabel("2026-11-25")).toContain("quarta-feira");
    expect(calendarDayLabel("2026-11-25")).toContain("25/11/2026");
    expect(calendarDayLabel("")).toBe("Selecione a data");
    expect(documentFilename("Cliente / Matriz", "OS:1", "pdf")).toBe("Cliente-Matriz-OS-1.pdf");
    expect(documentFilename(null, "", "docx")).toBe("CLIENTE-OS.docx");
  });
  it("modo guiado inclui perguntas respondidas apenas quando não filtra pendentes", () => {
    const inspection = createInspection();
    const [first, second, third] = inspection.sections[0].items;
    second.situation = "A";
    expect(getAdjacentTarget(inspection, first.id, "next", false)?.itemId).toBe(second.id);
    expect(getAdjacentTarget(inspection, first.id, "next", true)?.itemId).toBe(third.id);
    expect(getAdjacentTarget(inspection, third.id, "previous", false)?.itemId).toBe(second.id);
    expect(getAdjacentTarget(inspection, third.id, "previous", true)?.itemId).toBe(first.id);
  });
  it("equipe pode conter somente auxiliares e mantém papel/cobrança ao remover o primeiro", () => {
    const initial = withReportTeam(entry(), [{ technicianId: "a", role: "auxiliary", charged: "Não" }, { technicianId: "b", role: "auxiliary", charged: "Sim" }]);
    expect(reportTeam(initial).every((m) => m.role === "auxiliary")).toBe(true);
    const next = withReportTeam(initial, reportTeam(initial).slice(1));
    expect(reportTeam(next)).toEqual([{ technicianId: "b", role: "auxiliary", charged: "Sim" }]);
    expect(initial.technicianId).toBe("a");
  });
  it("descrição do motivo continua independente e todos os textos/fotos antigos sobrevivem", () => {
    const reason = { id: "reason", description: "Motivo antigo", pending: "Pendência antiga", services: [
      { id: "s1", description: "Serviço 1", notes: "Observação 1", photos: [{ uri: "file:///foto1.png", name: "1" }], completed: "Sim" as const },
      { id: "s2", description: "Serviço 2", notes: "Observação 2", photos: [{ uri: "file:///foto2.png", name: "2" }], completed: "Não" as const },
    ] };
    const before = JSON.stringify(reason);
    const combined = singleService(reason);
    expect(combined.description).toBe("Serviço 1\n\nServiço 2");
    expect(combined.notes).toBe("Observação 1\n\nObservação 2");
    expect(combined.photos).toHaveLength(2);
    expect(combined.completed).toBe("Não");
    expect(JSON.stringify(reason)).toBe(before);
  });
  it("nenhum período atravessa meia-noite, nem aceita 24:00", () => {
    expect(() => periodMinutes({ start: "03:30", end: "01:00" })).toThrow(/mesmo dia/);
    expect(() => periodMinutes({ start: "03:30", end: "24:00" })).toThrow(/inválido/);
    expect(periodMinutes({ start: "03:30", end: "23:59" })).toBe(1229);
    expect(periodMinutes({ start: "00:00", end: "01:00" })).toBe(60);
  });
  it("KM e horários evoluem entre idas, trabalhos e voltas; N/A não reinicia leituras", () => {
    const periods = [period("i", "outbound", "07:00", "08:00", "0", "100"), period("t", "work", "08:00", "09:00", "N/A", "N/A"), period("v", "inbound", "08:30", "10:00", "5", "50")];
    const issues = periodContinuityIssues(periods);
    expect(issues).toContainEqual(expect.objectContaining({ id: "v", field: "start" }));
    expect(issues).toContainEqual(expect.objectContaining({ id: "v", field: "odometerStart" }));
    periods[2] = period("v", "inbound", "09:00", "10:00", "100", "200");
    expect(periodContinuityIssues(periods)).toEqual([]);
  });
  it("totais por item e por dia descontam somente a pausa de cada período", () => {
    const day = { ...newDay("d"), periods: [period("i", "outbound", "07:00", "08:00", "0", "100"), period("t", "work", "08:00", "11:00", "100", "110", "90"), period("v", "inbound", "11:00", "12:00", "110", "210")] };
    expect(dayTotals(day)).toEqual({ work: 90, travel: 120, km: 210 });
    expect(periodSummary(day.periods[1])).toBe("1h30min líquidos · 10 km");
    expect(() => validateSchedule([day], true, true)).not.toThrow();
  });
  it("mesmo horário acompanha a referência sem copiar o KM próprio", () => {
    const a = [period("i", "outbound", "07:00", "08:00", "0", "100"), period("t", "work", "08:00", "10:00", "100", "110")];
    const b = [period("i-b", "outbound", "00:00", "00:00", "300", "400"), period("t-b", "work", "00:00", "00:00", "400", "420")];
    const day: Day = { ...newDay("d"), participants: [
      { technicianId: "a", present: true, periods: a, odometerStart: "", odometerEnd: "", sameHoursAs: null, sameVehicleAs: null },
      { technicianId: "b", present: true, periods: b, odometerStart: "", odometerEnd: "", sameHoursAs: "a", sameVehicleAs: null },
    ] };
    const resolved = participantDay(day, "b");
    expect(resolved.periods?.[0].start).toBe("07:00");
    expect(resolved.periods?.[1].odometerEnd).toBe("420");
    expect(participantTotals(day, "b").km).toBe(120);
    day.participants![1].sameVehicleAs = "a";
    expect(participantTotals(day, "b").km).toBe(0);
    expect(dayTotals(day).work).toBe(240);
  });
  it("durações incluem segundos e totais de equipe maiores que 24h", () => {
    expect([90, 360, 780, 1500, 59.5].map(formatDuration)).toEqual(["1h30min", "6h00min", "13h00min", "25h00min", "0h59min 30s"]);
  });
  it("editar KM com mesmo horário preserva os horários independentes para desmarcar depois", () => {
    const own = [period("mine", "work", "10:00", "12:00", "100", "110")];
    const resolved = [period("shared", "work", "08:00", "09:00", "100", "110")];
    const changed = withOwnPeriodReading(own, resolved, resolved[0], "odometerEnd", "120");
    expect(changed).toEqual([{ ...own[0], odometerEnd: "120" }]);
    expect(own[0].odometerEnd).toBe("110");
  });
  it("técnico só edita a última criação local por tipo, ADM mantém ações e técnicos não têm CRUD inline", () => {
    const user = { id: "u", role: "technician" as const };
    const a = { id: "a", kind: "clients" as const, name: "A", identifier: "12345678901234", clientId: null, data: {}, active: true, version: 0, pending: true, ownerUserId: "u", creationOrder: 1 };
    const b = { ...a, id: "b", creationOrder: 2 };
    expect(catalogActions("clients", user, [a, b], a).edit).toBe(false);
    expect(catalogActions("clients", user, [a, b], b)).toEqual({ create: true, edit: true, archive: false });
    expect(catalogActions("clients", { id: "adm", role: "technician_admin" }, [a, b], a).archive).toBe(true);
    expect(catalogActions("technicians", { id: "adm", role: "admin" }, [], a)).toEqual({ create: false, edit: false, archive: false });
  });
  it("rascunho delegado só é ocultado após confirmação e aprovador tem acesso à inspeção", () => {
    const user = { id: "u", role: "technician" as const };
    const draft = { ...entry(), technicianId: "other", ownerUserId: "u" };
    expect(canSeeReport(draft, user, "a")).toBe(true);
    expect(canSeeReport({ ...draft, version: 1, accessRevoked: true }, user, "a")).toBe(false);
    expect(canSeeReport({ ...draft, version: 1, serverTechnicianIds: ["a"] }, user, "a")).toBe(true);
    expect(canSeeInspection({ ...createInspection(), approvedByTechnicianId: "a" }, { version: 1, technicianId: "other" }, user, "a")).toBe(true);
  });
  it("identidade é projetada por ID atual sem alterar texto/evidências antigos", () => {
    const inspection = createInspection();
    inspection.documentFields["164"] = "Nome antigo";
    const before = JSON.stringify(inspection);
    const projected = currentInspectionIdentity(inspection, { technicianId: "daniel" }, [{ id: "daniel", kind: "technicians", name: "Daniel atual", identifier: "99999999999", data: { userId: "u" }, clientId: null, active: true, version: 2 }]);
    expect(projected.documentFields["164"]).toBe("Daniel atual");
    expect(JSON.stringify(inspection)).toBe(before);
  });
  it("documento offline inclui todos os totais com pausa e ordem do item correta", () => {
    const inspection = createInspection();
    inspection.days = [{ ...newDay("d"), periods: [period("i", "outbound", "07:00", "09:00", "0", "100", "90")] }];
    const lines = inspectionDocumentLines(inspection);
    expect(lines.join("\n")).toContain("Pausa: 1h30min");
    expect(lines.join("\n")).toContain("Totais ida 1: 0h30min líquidos · 100 km");
    expect(lines.findIndex((l) => l.startsWith("KM inicial"))).toBeLessThan(lines.findIndex((l) => l.startsWith("Totais ida")));
    expect(lines.join("\n")).not.toMatch(/\b90 min\b/);
  });
  it("CPF, CNPJ alfanumérico e placa mantêm o contrato atual", () => {
    expect(canonicalDocument("technicians", "123.456.789-01")).toBe("12345678901");
    expect(canonicalDocument("clients", "AB.CDE.FGH/IJKL-12")).toBe("ABCDEFGHIJKL12");
    expect(canonicalDocument("vehicles", "abc-1d23")).toBe("ABC1D23");
    const report = entry(); report.payload.formRevision = 2;
    expect(reportIssues(report).some((i) => i.key === "photosSent")).toBe(false);
  });
  it("remoto não usa deslocamento e preserva leituras de equipamento e o original", () => {
    const original = newReport(); original.equipment = { odometer: "500" };
    const remote = changeReportType(original, "remoto");
    expect(remote.location).toBe("Remoto"); expect(remote.equipment.odometer).toBe("500"); expect(original.type).toBe("externo");
  });
});
