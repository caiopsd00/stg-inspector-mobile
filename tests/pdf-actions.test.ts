import { beforeEach, expect, it, vi } from "vitest";
import type { Entry } from "@/contracts/domain";

const mock = vi.hoisted(() => ({
  download: vi.fn(async (_url: string, uri: string) => ({ status: 200, uri })),
  isAvailable: vi.fn(() => true),
  saveToDownloads: vi.fn(async () => undefined),
  nativeModule: vi.fn(),
  chooseFolder: vi.fn(),
  createFile: vi.fn(async () => "content://test/report.pdf"),
  read: vi.fn(async () => "cGRm"),
  write: vi.fn(),
  remove: vi.fn(async () => undefined),
  share: vi.fn(),
}));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///brlift/",
  makeDirectoryAsync: vi.fn(),
  downloadAsync: mock.download,
  readAsStringAsync: mock.read,
  writeAsStringAsync: mock.write,
  deleteAsync: mock.remove,
  EncodingType: { Base64: "base64" },
  StorageAccessFramework: { requestDirectoryPermissionsAsync: mock.chooseFolder, createFileAsync: mock.createFile },
}));
vi.mock("expo", () => ({ requireOptionalNativeModule: mock.nativeModule }));
vi.mock("expo-secure-store", () => ({ getItemAsync: vi.fn(async () => "test-token") }));
vi.mock("expo-sharing", () => ({ isAvailableAsync: async () => true, shareAsync: mock.share }));
vi.mock("../src/brlift/state", () => ({
  useOperations: { getState: () => ({ catalog: [{ kind: "clients", id: "c", name: "Cliente teste" }] }) },
}));
vi.mock("../src/brlift/workspace", () => ({ databaseHeaders: () => ({ "X-BRLIFT-Database": "test" }) }));
vi.mock("../src/brlift/api/client", () => ({ API: "http://localhost/api", SESSION_TOKEN_KEY: "session" }));
vi.mock("../src/brlift/api/environment", () => ({ assertApiConfigured: () => undefined }));

import { preparePdf, savePreparedPdf, sharePreparedPdf } from "@/brlift/api/downloads";

const entry = { id: "r1", kind: "reports", number: "123", clientId: "c" } as Entry<unknown>;
const pdf = { uri: "file:///report.pdf", name: "Cliente-teste-123.pdf" };

beforeEach(() => {
  vi.clearAllMocks();
  mock.nativeModule.mockReturnValue({ isAvailable: mock.isAvailable, savePdfAsync: mock.saveToDownloads });
  mock.chooseFolder.mockResolvedValue({ granted: true, directoryUri: "content://test/folder" });
});

it("preparar o documento não o baixa em uma pasta pública nem abre o compartilhamento", async () => {
  mock.read.mockResolvedValueOnce("JVBERi0=");
  const prepared = await preparePdf(entry);
  expect(prepared.name).toBe(pdf.name);
  expect(mock.download).toHaveBeenCalledWith(
    "http://localhost/api/reports/r1/document/pdf",
    prepared.uri,
    { headers: { Authorization: "Bearer test-token", "X-BRLIFT-Database": "test" } },
  );
  expect(mock.share).not.toHaveBeenCalled();
  expect(mock.saveToDownloads).not.toHaveBeenCalled();
  expect(mock.chooseFolder).not.toHaveBeenCalled();
});

it("sem conexão, orienta a tentar novamente em vez de mostrar o erro nativo", async () => {
  mock.download.mockRejectedValueOnce(Error("Unable to resolve host"));
  await expect(preparePdf(entry)).rejects.toThrow("Verifique a conexão e tente novamente");
});

it("não apresenta uma resposta HTML com status 200 como arquivo PDF", async () => {
  mock.read.mockResolvedValueOnce("PGh0bWw=");
  await expect(preparePdf(entry)).rejects.toThrow("não devolveu um PDF válido");
  expect(mock.share).not.toHaveBeenCalled();
  expect(mock.saveToDownloads).not.toHaveBeenCalled();
});

it("usa o mesmo endpoint do web e mostra o motivo da validação retornada pela API", async () => {
  mock.download.mockImplementationOnce(async (_url, uri) => ({ status: 422, uri }));
  mock.read.mockResolvedValueOnce(JSON.stringify({ error: "Complete o checklist." }));
  await expect(preparePdf({ ...entry, kind: "inspections" })).rejects.toThrow("Complete o checklist.");
  expect(mock.download.mock.calls[0][0]).toBe("http://localhost/api/inspections/r1/document/pdf");
  expect(mock.share).not.toHaveBeenCalled();
});

it("baixar usa diretamente o módulo de Downloads, sem abrir o compartilhamento", async () => {
  expect(await savePreparedPdf(pdf)).toBe("downloads");
  expect(mock.nativeModule).toHaveBeenCalledWith("BrliftPdfDownloads");
  expect(mock.saveToDownloads).toHaveBeenCalledWith(pdf.uri, pdf.name);
  expect(mock.chooseFolder).not.toHaveBeenCalled();
  expect(mock.share).not.toHaveBeenCalled();
});

it("Expo Go e versões antigas do Android abrem direto o seletor de pastas", async () => {
  mock.nativeModule.mockReturnValueOnce(null);
  expect(await savePreparedPdf(pdf)).toBe("folder");
  mock.isAvailable.mockReturnValueOnce(false);
  expect(await savePreparedPdf(pdf)).toBe("folder");
  expect(mock.chooseFolder).toHaveBeenCalledTimes(2);
  expect(mock.createFile).toHaveBeenCalledWith("content://test/folder", "Cliente-teste-123", "application/pdf");
  expect(mock.write).toHaveBeenCalledWith("content://test/report.pdf", "cGRm", { encoding: "base64" });
  expect(mock.saveToDownloads).not.toHaveBeenCalled();
  expect(mock.share).not.toHaveBeenCalled();
});

it("se Downloads falhar, permite salvar em outra pasta pelo seletor", async () => {
  mock.saveToDownloads.mockRejectedValueOnce(Error("Downloads indisponível"));
  expect(await savePreparedPdf(pdf)).toBe("folder");
  expect(mock.chooseFolder).toHaveBeenCalledOnce();
});

it("cancelar o seletor não cria arquivo nem abre compartilhamento", async () => {
  mock.nativeModule.mockReturnValueOnce(null);
  mock.chooseFolder.mockResolvedValueOnce({ granted: false });
  expect(await savePreparedPdf(pdf)).toBe("cancelled");
  expect(mock.createFile).not.toHaveBeenCalled();
  expect(mock.share).not.toHaveBeenCalled();
});

it("limpa o arquivo criado se a gravação na pasta escolhida falhar", async () => {
  mock.nativeModule.mockReturnValueOnce(null);
  mock.write.mockRejectedValueOnce(Error("Sem espaço"));
  await expect(savePreparedPdf(pdf)).rejects.toThrow("Sem espaço");
  expect(mock.remove).toHaveBeenCalledWith("content://test/report.pdf", { idempotent: true });
});

it("compartilhar passa o arquivo PDF para o seletor do aparelho", async () => {
  await sharePreparedPdf(pdf);
  expect(mock.share).toHaveBeenCalledWith(pdf.uri, {
    mimeType: "application/pdf", UTI: "com.adobe.pdf", dialogTitle: "Compartilhar PDF",
  });
  expect(mock.saveToDownloads).not.toHaveBeenCalled();
  expect(mock.chooseFolder).not.toHaveBeenCalled();
});
