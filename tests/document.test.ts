import { describe, expect, it, vi } from "vitest";
import fs from "node:fs/promises";
import { existsSync } from "node:fs";
import { fileURLToPath, URL } from "node:url";
import JSZip from "jszip";

const fixture = vi.hoisted(() => ({ output: "", catalog: [] as any[], inspectionMeta: {} as Record<string, any> }));
vi.mock("expo-file-system/legacy", () => ({
  EncodingType: { Base64: "base64" },
  readAsStringAsync: async (uri: string) => (await fs.readFile(new URL(uri))).toString("base64"),
}));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: vi.fn() }));
vi.mock("react-native", () => ({ Image: { getSize: (_uri: string, ok: (w: number, h: number) => void) => ok(600, 200) } }));
vi.mock("@/brlift/state", () => ({ useOperations: { getState: () => fixture } }));
vi.mock("@/features/inspections/storage/inspectionStorage", () => ({
  readFileAsBase64DataUrlAsync: async () => "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aMhsAAAAASUVORK5CYII=",
  saveDocxFileAsync: async (base64: string) => { fixture.output = base64; return "file:///inspection.docx"; },
}));
import { createInspection } from "../src/features/inspections/domain/inspectionFactory";
import { createInspectionDocxAsync } from "../src/features/inspections/services/docxTemplateService";
import { newDay } from "../src/contracts/domain";

const privateTemplate = new URL("../assets/templates/inspecao-final-assinatura.docx", import.meta.url);

describe("documento de inspeção offline real", () => {
  it("não depende de modelo Word para oferecer o documento oficial", async () => {
    await expect(createInspectionDocxAsync(createInspection())).rejects.toThrow("use Gerar PDF");
  });
  it.skipIf(!existsSync(fileURLToPath(privateTemplate)))("mantém o checklist e imagens, insere cronograma e usa identidades atuais sem alterar o rascunho", async () => {
    const inspection = createInspection("Inspeção de validação");
    Object.assign(inspection.documentFields, { "000": "OS-TESTE", "001": "Guindaste", "002": "Modelo teste", "003": "SERIE-1", "004": "2020", "005": "10", "006": "100", "007": "500", "008": "Empresa teste", "010": "25/11/2026", "011": "Aprovada", "012": "25/11/2027", "164": "Nome antigo", "equipmentBrand": "Marca teste", "equipmentPlate": "ABC1D23", "equipmentFleet": "FROTA 1", "hourmeterUpper": "200" });
    inspection.sections.forEach((s) => s.items.forEach((i) => { i.situation = "A"; }));
    inspection.sections[0].items[0].observation = "Observação preservada & caracteres <seguros>.";
    inspection.finalizedAt = "2026-11-25T12:00:00Z";
    inspection.technicianSignature = { uri: "file:///tech.png", signerName: "Técnico teste", createdAt: inspection.finalizedAt };
    inspection.clientSignature = { uri: "file:///client.png", signerName: "Cliente teste", createdAt: inspection.finalizedAt };
    inspection.days = [{ ...newDay("d"), date: "2026-11-25", notes: "Dia de teste", periods: [{ id: "i", kind: "outbound", start: "07:00", end: "09:00", pauseMinutes: "90", odometerStart: "0", odometerEnd: "100" }, { id: "t", kind: "work", start: "09:00", end: "11:00", pauseMinutes: "30", odometerStart: "100", odometerEnd: "110" }, { id: "v", kind: "inbound", start: "11:00", end: "12:00", pauseMinutes: "0", odometerStart: "110", odometerEnd: "210" }] }];
    fixture.catalog = [
      { id: "c", kind: "clients", name: "Cliente atual", identifier: "12345678000190" },
      { id: "t", kind: "technicians", name: "Técnico atual", identifier: "99999999999", data: { userId: "u" } },
    ];
    fixture.inspectionMeta[inspection.id] = { clientId: "c", technicianId: "t" };
    const original = JSON.stringify(inspection);
    await expect(createInspectionDocxAsync(inspection, privateTemplate.href)).resolves.toBe("file:///inspection.docx");
    const zip = await JSZip.loadAsync(fixture.output, { base64: true });
    const xml = await zip.file("word/document.xml")!.async("string");
    expect(xml).not.toMatch(/\{\{|\{%image%?\}/);
    expect(xml).toContain("Totais ida 1: 0h30min líquidos · 100 km");
    expect(xml).toContain("Cliente atual");
    expect(xml).toContain("Técnico atual");
    expect(xml).toContain("Observação preservada &amp; caracteres &lt;seguros&gt;.");
    expect(xml).toContain("ASSINATURAS DA INSPEÇÃO");
    expect(xml).toContain("Cliente teste");
    expect(Object.keys(zip.files).filter((n) => n.startsWith("word/media/") && !zip.files[n].dir).length).toBeGreaterThan(2);
    expect(JSON.stringify(inspection)).toBe(original);
    if (process.env.QA_DOCX_DIR) {
      await fs.mkdir(process.env.QA_DOCX_DIR, { recursive: true });
      await fs.writeFile(`${process.env.QA_DOCX_DIR}/inspection.docx`, Buffer.from(fixture.output, "base64"));
    }
  });
});
