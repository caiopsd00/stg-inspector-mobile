import { beforeEach, describe, it, expect, vi } from "vitest";
const mock = vi.hoisted(() => ({
  storage: new Map<string, string>(),
  fetch: vi.fn(),
  read: vi.fn(async () => "data:image/png;base64,dGVzdA=="),
  download: vi.fn(async () => ({ status: 200 })),
  remove: vi.fn(),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getAllKeys: vi.fn(async () => [...mock.storage.keys()]),
    getItem: vi.fn(async (k: string) => mock.storage.get(k) || null),
    setItem: vi.fn(async (k: string, v: string) => {
      mock.storage.set(k, v);
    }),
    removeItem: vi.fn(async (k: string) => {
      mock.storage.delete(k);
    }),
  },
}));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn(async () => "token"),
  setItemAsync: vi.fn(),
  deleteItemAsync: vi.fn(),
}));
vi.mock("expo-constants", () => ({ default: { executionEnvironment: "storeClient", expoConfig: { hostUri: "127.0.0.1:8081" } } }));
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///durable/",
  makeDirectoryAsync: vi.fn(),
  downloadAsync: mock.download,
  getInfoAsync: vi.fn(async () => ({ exists: false })),
  moveAsync: vi.fn(),
  deleteAsync: mock.remove,
}));
vi.mock("expo-sharing", () => ({ shareAsync: vi.fn() }));
vi.mock("@/features/inspections/storage/inspectionStorage", () => ({
  readFileAsBase64DataUrlAsync: mock.read,
}));
import { useOperations } from "../src/brlift/state";
import { files, storedOperations, writeFile } from "./support/memory-file-store";
import { flushWrites } from "../src/shared/storage/batched-writes";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { authorizedLocalRecord, saveLocalRecord } from "../src/brlift/localRecordActions";
import { acceptDatabase, workspaceKey } from "../src/brlift/workspace";
import { login } from "../src/brlift/api";
import { onApiSuccess } from "../src/brlift/api/client";
import { configureMobileUpdates, setMobileUpdatePolicy } from "../src/brlift/mobile-update-state";
import { enableRecordSync, flushSavedRecords, isServerRecordRevision, requestPendingSync, saveAndSendRecord } from "../src/brlift/recordSync";
import { exitSaveKey, saveRecordWhenLeaving, useExitSaves } from "../src/brlift/recordExitSave";
import { useInspectionStore } from "../src/features/inspections/storage/useInspectionStore";
import { canSeeReport, canSeeInspection, ownTechnicianId } from "../src/brlift/mobileVisibility";
import { catalogActions } from "../src/brlift/catalog-policy";
import {
  publish,
  refresh,
  syncCatalog,
  inspectionEntry,
  request,
} from "../src/brlift/api";
import {
  newReport,
  newDay,
  permanentEquipment,
  reportTeam,
  withReportTeam,
  type Entry,
} from "../src/contracts/domain";
const response = (body: any, status = 200) =>
  Promise.resolve({ ok: status < 400, status, json: async () => body });
const versionConflict = () => response({ error: "Conflito: existe uma edição mais recente no servidor. Seus dados locais foram preservados." }, 409);
const record = (): Entry => ({
  id: "test-report",
  kind: "reports",
  number: "AT-1",
  clientId: null,
  technicianId: null,
  equipmentId: null,
  date: "2026-09-26",
  status: "draft",
  payload: newReport(),
  version: 0,
  createdAt: "t0",
  updatedAt: "t1",
});
beforeEach(async () => {
  await flushWrites().catch(() => undefined);
  mock.storage.clear();
  files.clear();
  vi.clearAllMocks();
  vi.stubGlobal("fetch", mock.fetch);
  useOperations.setState({
    databaseId: "test-db",
    reports: [],
    catalog: [],
    catalogSequence: 0,
    inspectionMeta: {},
    user: { id: "test" },
    hydrated: true,
  });
  useInspectionStore.setState({ inspections: [], hasHydrated: true });
});
describe("persistência e sincronização do código mobile real", () => {
  const location = (pathname: string) => ({ pathname, userId: "test", databaseId: "test-db" });
  const acceptSave = (_url: string, init: { body: string }) => {
    const body = JSON.parse(init.body);
    return response({ item: { ...body, version: body.baseVersion + 1 } });
  };

  it("ao voltar de um atendimento modificado, salva no servidor sem finalizar", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const entry = { ...record(), version: 2, syncedAt: "t0" };
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation(acceptSave);
    const saving = saveRecordWhenLeaving(location("/reports/" + entry.id), "/");
    const key = exitSaveKey("test", "test-db", "reports", entry.id);
    expect(useExitSaves.getState()[key]).toBe(entry.updatedAt);
    await expect(saving).resolves.toEqual({ sent: true });
    const write = JSON.parse(mock.fetch.mock.calls[0][1].body);
    expect(write.status).toBe("draft");
    expect(write.baseVersion).toBe(2);
    expect(useOperations.getState().reports[0]).toMatchObject({ version: 3, syncedAt: entry.updatedAt });
    expect(useExitSaves.getState()[key]).toBeUndefined();
  });

  it("navegar dentro da mesma inspeção não envia; sair dela salva o checklist", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const id = useInspectionStore.getState().createInspection();
    useOperations.getState().meta(id, { ownerUserId: "test", version: 3, syncedAt: "anterior" });
    useInspectionStore.getState().updateDocumentField(id, "000", "120");
    const inspection = useInspectionStore.getState().inspections[0];
    const section = inspection.sections[0];
    const idOfItem = section.items[0].id;
    useInspectionStore.getState().updateItem(id, section.id, idOfItem, { situation: "A", observation: "última resposta" });
    const root = "/inspections/" + id;
    await saveRecordWhenLeaving(location(root + "/sections"), root + "/signature");
    await saveRecordWhenLeaving(location(root + "/signature"), root + "/sections");
    expect(mock.fetch).not.toHaveBeenCalled();
    mock.fetch.mockImplementation(acceptSave);
    await expect(saveRecordWhenLeaving(location(root + "/sections/" + section.id + "/items/" + idOfItem), "/")).resolves.toEqual({ sent: true });
    const body = JSON.parse(mock.fetch.mock.calls[0][1].body);
    expect(body).toMatchObject({ status: "draft", baseVersion: 3, number: "120" });
    expect(body.payload.sections[0].items[0]).toMatchObject({ situation: "A", observation: "última resposta" });
    expect(useOperations.getState().inspectionMeta[id].version).toBe(4);
  });

  it("sair offline deixa a versão na fila e o próximo envio usa a mesma mutação", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("Offline"));
    await expect(saveRecordWhenLeaving(location("/reports/" + entry.id), "/")).resolves.toEqual({ sent: false });
    expect(useOperations.getState().reports[0].version).toBe(0);
    expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(true);
    mock.fetch.mockImplementation(acceptSave);
    await flushSavedRecords();
    expect(mock.fetch.mock.calls[0][1].body).toBe(mock.fetch.mock.calls[1][1].body);
    expect(useOperations.getState().reports[0].syncedAt).toBe(entry.updatedAt);
    expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(false);
  });

  it("uma troca de tela reenvia todas as versões pendentes sem fazer uma consulta antes", async () => {
    const first = record();
    const second = { ...record(), id: "other-report", number: "AT-2" };
    useOperations.setState({ reports: [first, second] });
    mock.fetch.mockRejectedValueOnce(Error("Offline")).mockRejectedValueOnce(Error("Offline"));
    await saveAndSendRecord(first);
    await saveAndSendRecord(second);
    const previous = mock.fetch.mock.calls.map(([, init]) => init.body);
    mock.fetch.mockImplementation(acceptSave);

    await requestPendingSync();

    const resumed = mock.fetch.mock.calls.slice(2);
    expect(resumed.map(([, init]) => init.method)).toEqual(["PUT", "PUT"]);
    expect(resumed.map(([, init]) => init.body)).toEqual(previous);
    expect(useOperations.getState().reports.every((item) => item.syncedAt === item.updatedAt)).toBe(true);
    expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(false);
  });

  it("HTTP 426 mantém rascunho, sessão e a mesma mutação para sincronizar após atualizar", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementationOnce(() => response({ code: "MOBILE_UPDATE_REQUIRED", error: "Atualize" }, 426));
    expect(await saveAndSendRecord(entry)).toEqual({ sent: false });
    expect(useOperations.getState().user?.id).toBe("test");
    const queue = [...mock.storage.keys()].find((key) => key.includes(":saves:"))!;
    expect(JSON.parse(mock.storage.get(queue)!).blocked).toBeUndefined();
    mock.fetch.mockImplementation(acceptSave);
    await flushSavedRecords();
    expect(mock.fetch.mock.calls[0][1].body).toEqual(mock.fetch.mock.calls[1][1].body);
    expect(mock.storage.has(queue)).toBe(false);
  });

  it("bloquear cadastros não impede outros rascunhos de sincronizar", async () => {
    const entry = record();
    const dependent = { ...entry, id: "report-2", clientId: "client-local" };
    useOperations.setState({ reports: [entry, dependent], catalog: [{
      id: "client-local", kind: "clients", name: "Local", data: {}, pending: true,
      identifier: null, clientId: null, active: true, version: 0,
    }] });
    configureMobileUpdates(2, async () => undefined);
    setMobileUpdatePolicy({ latest: 3, features: { registrations: 3 }, version: "1.2.0", downloadUrl: "https://expo.dev/artifacts/eas/example.apk" });
    try {
      mock.fetch.mockImplementation(acceptSave);
      expect(await saveAndSendRecord(dependent)).toEqual({ sent: false });
      expect(await saveAndSendRecord(entry)).toEqual({ sent: true });
      expect(mock.fetch).toHaveBeenCalledTimes(1);
      expect(useOperations.getState().catalog[0].pending).toBe(true);
    } finally {
      configureMobileUpdates(null, async () => undefined);
      setMobileUpdatePolicy(null);
    }
  });

  it("reenvia automaticamente o rascunho antigo que ficou preso pela ordem do KM", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    const key = "brlift-db:test-db:saves:test:reports:test-report";
    mock.storage.set(key, JSON.stringify({
      id: "pre-fix", entry,
      blocked: "O KM não pode retroceder em relação à leitura anterior do cronograma.",
    }));
    mock.fetch.mockImplementation(acceptSave);
    await requestPendingSync();
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mock.fetch.mock.calls[0][1].body)).toMatchObject({ status: "draft", saveIntent: "draft" });
    expect(useOperations.getState().reports[0].syncedAt).toBe(entry.updatedAt);
    expect(mock.storage.has(key)).toBe(false);
  });

  it("reenvia a finalização mesmo quando o salvamento anterior tinha o mesmo horário de edição", async () => {
    const entry = { ...record(), status: "finalized" as const };
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("Resposta perdida"));
    await saveAndSendRecord(entry);
    mock.fetch.mockImplementation(acceptSave);
    await expect(saveAndSendRecord(entry, { saveIntent: "finalize" })).resolves.toEqual({ sent: true });
    const sent = mock.fetch.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(sent.map(({ saveIntent }) => saveIntent)).toEqual(["save", "save", "finalize"]);
    expect(sent[1].mutationId).toBe(sent[0].mutationId);
    expect(sent[2].baseVersion).toBe(1);
  });

  it("trocas de tela durante um envio não repetem uma gravação confirmada", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("Offline"));
    await saveAndSendRecord(entry);
    let finish: () => void = () => undefined;
    mock.fetch.mockImplementation((url, init) => new Promise((resolve) => {
      finish = () => resolve(acceptSave(url, init));
    }));
    const attempt = requestPendingSync();
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(2));

    requestPendingSync();
    requestPendingSync();
    vi.mocked(AsyncStorage.getItem).mockClear();
    const sameSave = saveAndSendRecord(entry, { reusePending: true });
    await vi.waitFor(() => expect(AsyncStorage.getItem).toHaveBeenCalledWith("brlift-db:test-db:saves:test:reports:test-report"));
    finish();
    await attempt;
    await sameSave;

    expect(mock.fetch).toHaveBeenCalledTimes(2);
    expect(useOperations.getState().reports[0].version).toBe(1);
  });

  it("se a conexão voltar durante uma tentativa que falhou, a nova troca de tela não é perdida", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("Offline"));
    await saveAndSendRecord(entry);
    let disconnected: () => void = () => undefined;
    mock.fetch.mockImplementationOnce(() => new Promise((_resolve, reject) => {
      disconnected = () => reject(Error("Offline"));
    })).mockImplementation(acceptSave);
    const firstAttempt = requestPendingSync();
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(2));
    requestPendingSync();
    requestPendingSync();
    disconnected();
    await firstAttempt;
    await vi.waitFor(() => expect(useOperations.getState().reports[0].version).toBe(1));
    expect(mock.fetch).toHaveBeenCalledTimes(3);
    expect(new Set(mock.fetch.mock.calls.map(([, init]) => init.body)).size).toBe(1);
  });

  it("ao sair envia rascunho sem número, mas não repete versão salva nem grava pela sessão anterior", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const synced = { ...record(), version: 5, syncedAt: "t1" };
    const blank = { ...record(), id: "draft", number: "" };
    useOperations.setState({ reports: [synced, blank] });
    mock.fetch.mockImplementation(acceptSave);
    await saveRecordWhenLeaving(location("/reports/" + synced.id), "/");
    await saveRecordWhenLeaving(location("/reports/" + blank.id), "/");
    useOperations.getState().setUser({ id: "other", role: "admin" });
    await saveRecordWhenLeaving(location("/reports/" + synced.id), "/");
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(mock.fetch.mock.calls[0][1].body)).toMatchObject({ number: "", saveIntent: "draft" });
    expect([...mock.storage.keys()].filter((key) => key.includes(":saves:"))).toEqual([]);
  });

  it("reabrir e sair sem editar não repete um envio rejeitado nem troca a versão-base", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const entry = { ...record(), version: 2 };
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation(() => response({ error: "Conflito" }, 409));
    const from = location("/reports/" + entry.id);
    await expect(saveRecordWhenLeaving(from, "/")).resolves.toMatchObject({ sent: false });
    await expect(saveRecordWhenLeaving(from, "/")).resolves.toMatchObject({ sent: false });
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    expect(useOperations.getState().reports[0].version).toBe(2);
  });

  it("envia a versão salva na primeira requisição disponível, sem enviar edições ainda não salvas", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("offline"));
    expect(await saveAndSendRecord(entry)).toEqual({ sent: false });
    const local = { ...entry, updatedAt: "t2", payload: { ...entry.payload, observations: "não salvas no rodapé" } };
    useOperations.getState().putReport(local);
    mock.fetch.mockImplementation(async (_url, init) => {
      if (init.method === "GET") return response({ items: [] });
      const body = JSON.parse(init.body);
      return response({ item: { ...body, version: 1 } });
    });
    enableRecordSync();
    try {
      await request("/catalog/clients");
      await vi.waitFor(() => {
        expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(false);
        const writes = mock.fetch.mock.calls.filter(([, init]) => init.method === "PUT");
        expect(writes).toHaveLength(2);
        expect(JSON.parse(writes[1][1].body)).toEqual(JSON.parse(writes[0][1].body));
        expect(useOperations.getState().reports[0].payload.observations).toBe("não salvas no rodapé");
        expect(useOperations.getState().reports[0].syncedAt).toBe(entry.updatedAt);
      });
    } finally {
      onApiSuccess(() => undefined);
    }
  });
  it("isola a fila por banco e conta e não força gravação em conflito", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockRejectedValueOnce(Error("offline"));
    await saveAndSendRecord(entry);
    useOperations.getState().setUser({ id: "other" });
    await flushSavedRecords();
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    useOperations.getState().setUser({ id: "test" });
    mock.fetch.mockImplementation(() => response({ error: "Conflito" }, 409));
    await flushSavedRecords();
    await flushSavedRecords();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
    expect(useOperations.getState().reports[0].version).toBe(0);
    expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(true);
  });

  it("envia a nova edição com sobrescrita, mesmo após um conflito legado", async () => {
    useOperations.getState().setUser({ id: "test", role: "admin" });
    const entry = { ...record(), version: 2 };
    mock.fetch.mockImplementation(versionConflict);
    await saveAndSendRecord(entry);
    const key = "brlift-db:test-db:saves:test:reports:test-report";
    expect(mock.storage.get(key)).toContain("Há uma versão mais recente");
    const edited = { ...entry, updatedAt: "t2", payload: { ...entry.payload, observations: "nova nota local" } };
    useOperations.getState().putReport(edited);
    await saveLocalRecord("reports", entry.id);
    mock.fetch.mockImplementationOnce((_url, options) => {
      const input = JSON.parse(options.body);
      expect(input.overwrite).toBe(true);
      expect(input.baseVersion).toBe(2);
      expect(input.payload.observations).toBe("nova nota local");
      return response({ item: { ...edited, version: 4 } });
    });
    await saveAndSendRecord(edited);
    expect(mock.storage.get(key)).toBeUndefined();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
    expect(useOperations.getState().reports[0].payload.observations).toBe("nova nota local");
  });

  it.each([
    { error: "Outro texto", code: "ALREADY_REGISTERED" },
    { error: "Número, documento ou código já cadastrado. Use outro valor ou edite o cadastro existente." },
  ])("corrigir uma O.S. duplicada envia a nova versão em vez de repetir a rejeição ($error)", async (rejection) => {
    const entry = { ...record(), version: 2 };
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementationOnce(() => response(rejection, 409));
    await expect(saveAndSendRecord(entry)).resolves.toMatchObject({ sent: false });
    const corrected = { ...entry, number: "AT-2", updatedAt: "t2" };
    useOperations.getState().putReport(corrected);
    mock.fetch.mockImplementation(acceptSave);
    await expect(saveAndSendRecord(corrected)).resolves.toEqual({ sent: true });
    const writes = mock.fetch.mock.calls.map(([, init]) => JSON.parse(init.body));
    expect(writes.map(({ number }) => number)).toEqual(["AT-1", "AT-2"]);
    expect(writes[0].mutationId).not.toBe(writes[1].mutationId);
    expect(useOperations.getState().reports[0]).toMatchObject({ number: "AT-2", version: 3, syncedAt: "t2" });
  });

  it("a confirmação da API devolve o rascunho sem equipe ao autor, mas não a outro técnico", async () => {
    const user = { id: "test", role: "technician" as const };
    useOperations.setState({ user, catalog: [
      { id: "own", kind: "technicians", name: "Técnico QA", identifier: null, clientId: null, active: true, version: 1, data: { userId: user.id } },
    ] });
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      return response({ item: { ...body, version: 1, serverTechnicianIds: [], draftAuthorId: user.id } });
    });
    await publish(entry);
    const local = useOperations.getState().reports[0];
    expect(canSeeReport(local, user, "own")).toBe(true);
    expect(canSeeReport(local, { id: "other", role: "technician" }, "other-tech")).toBe(false);
    expect(canSeeReport({ ...local, status: "finalized" }, user, "own")).toBe(false);
  });

  it("não reaproveita resposta autenticada depois de trocar de usuário", async () => {
    let answer!: () => void;
    mock.fetch.mockImplementationOnce(() => new Promise((resolve) => {
      answer = () => resolve(response({ item: { role: "admin" } }));
    }));
    const old = request("/profile");
    await vi.waitFor(() => expect(mock.fetch).toHaveBeenCalledTimes(1));
    useOperations.getState().setUser({ id: "outra-conta", role: "technician" });
    answer();
    await expect(old).rejects.toThrow("A sessão mudou");
    expect(useOperations.getState().user?.id).toBe("outra-conta");
  });
  it("salvar no rodapé confirma persistência sem publicar nem alterar status, IDs, evidências ou datas", async () => {
    useOperations.setState({ user: { id: "test", role: "admin" } });
    const entry = { ...record(), status: "finalized" as const, version: 3, syncedAt: "t0", payload: { ...newReport(), observations: "Observação antiga", technicianSignature: { uri: "file:///assinatura.png", name: "assinatura" } } };
    useOperations.getState().putReport(entry);
    const before = JSON.stringify(useOperations.getState().reports);
    await saveLocalRecord("reports", entry.id);
    const stored = storedOperations();
    expect(JSON.stringify(stored.state.reports)).toBe(before);
    expect(JSON.stringify(useOperations.getState().reports)).toBe(before);
    expect(stored.version).toBe(0);
    expect(mock.fetch).not.toHaveBeenCalled();
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("salvar uma inspeção persiste o checklist e os vínculos nos formatos existentes", async () => {
    useOperations.setState({ user: { id: "test", role: "admin" } });
    const id = useInspectionStore.getState().createInspection("Inspeção preservada");
    useInspectionStore.getState().updateItem(id, useInspectionStore.getState().inspections[0].sections[0].id, useInspectionStore.getState().inspections[0].sections[0].items[0].id, { observation: "Texto antes de tocar em Salvar", situation: "A" });
    useOperations.getState().meta(id, { ownerUserId: "test", version: 2, syncedAt: "antigo" });
    const before = JSON.stringify(useInspectionStore.getState().inspections[0]);
    await saveLocalRecord("inspections", id);
    expect(files.get("inspection:" + id)).toBe(before);
    expect(storedOperations().state.inspectionMeta[id]).toMatchObject({ ownerUserId: "test", version: 2, syncedAt: "antigo" });
    expect(JSON.stringify(useInspectionStore.getState().inspections[0])).toBe(before);
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("salvar não confirma sucesso se o armazenamento do aparelho falhar", async () => {
    useOperations.setState({ user: { id: "test", role: "admin" } });
    useOperations.getState().putReport(record());
    writeFile.mockRejectedValueOnce(Error("Sem espaço"));
    await expect(saveLocalRecord("reports", "test-report")).rejects.toThrow("Sem espaço");
    expect(useOperations.getState().reports[0]).toEqual(record());
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("ações do rodapé revalidam a conta e não permitem acessar o registro de outra equipe", async () => {
    useOperations.setState({ user: { id: "test", role: "technician" }, reports: [{ ...record(), version: 1, technicianId: "outro" }] });
    expect(() => authorizedLocalRecord("reports", "test-report")).toThrow(/indisponível/);
    await expect(saveLocalRecord("reports", "test-report")).rejects.toThrow(/indisponível/);
    const id = useInspectionStore.getState().createInspection();
    useOperations.getState().meta(id, { technicianId: "outro", version: 1 });
    await expect(saveLocalRecord("inspections", id)).rejects.toThrow(/indisponível/);
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("o dono pode salvar um rascunho delegado antes do ACK sem tornar a equipe obrigatoriamente sua", async () => {
    useOperations.setState({ user: { id: "test", role: "technician" } });
    const entry = { ...record(), ownerUserId: "test", technicianId: "outro" };
    useOperations.getState().putReport(entry);
    await saveLocalRecord("reports", entry.id);
    expect(authorizedLocalRecord("reports", entry.id)).toEqual(entry);
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("atualização oculta registros cujo acesso foi revogado sem apagar edições offline", async () => {
    const user = { id: "test", role: "technician" as const };
    const technician = { id: "own-tech", kind: "technicians" as const, name: "Próprio", identifier: "12345678901", clientId: null, active: true, version: 1, data: { userId: user.id } };
    const entry = { ...record(), technicianId: technician.id, version: 1, syncedAt: "t0" };
    useOperations.setState({ user, catalog: [technician] });
    useOperations.getState().putReport(entry);
    const localId = useOperations.getState().createReport();
    const inspectionId = useInspectionStore.getState().createInspection();
    useOperations.getState().meta(inspectionId, { technicianId: technician.id, version: 1, syncedAt: "t0" });
    mock.fetch.mockImplementation((url: string) => response({ items: url.endsWith("/catalog/technicians") ? [technician] : [] }));
    await refresh();
    const operations = useOperations.getState();
    const cached = operations.reports.find((item) => item.id === entry.id)!;
    const inspection = useInspectionStore.getState().inspections.find((item) => item.id === inspectionId)!;
    expect(cached.payload).toEqual(entry.payload);
    expect(cached.updatedAt).toBe(entry.updatedAt);
    expect(canSeeReport(cached, user, ownTechnicianId(operations.catalog, user))).toBe(false);
    expect(canSeeInspection(inspection, operations.inspectionMeta[inspectionId], user, technician.id)).toBe(false);
    expect(canSeeReport(operations.reports.find((item) => item.id === localId)!, user, technician.id)).toBe(true);
    mock.fetch.mockImplementation((url: string) => response({ items: url.endsWith("/catalog/technicians") ? [technician] : url.includes("/reports?") ? [entry] : [] }));
    await refresh();
    expect(canSeeReport(useOperations.getState().reports.find((item) => item.id === entry.id)!, user, technician.id)).toBe(true);
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("junta todas as páginas da lista antes de ocultar registros sem acesso", async () => {
    const entry = (id: string) => ({ ...record(), id, version: 1, syncedAt: "t1" });
    useOperations.setState({ reports: [entry("primeira"), entry("segunda"), entry("removido")] });
    mock.fetch.mockImplementation((url: string) => response(
      !url.includes("/reports?") ? { items: [] }
        : url.includes("cursor=pos%2B1") ? { items: [entry("segunda")], nextCursor: null }
          : { items: [entry("primeira")], nextCursor: "pos+1" }));
    await refresh();
    const revoked = useOperations.getState().reports.filter((item) => item.accessRevoked).map((item) => item.id);
    expect(revoked).toEqual(["removido"]);
  });
  it("atualizar sem novidades no servidor não redesenha a lista nem grava de novo", async () => {
    const client = { id: "c", kind: "clients", name: "Cliente", identifier: "1", clientId: null, data: {}, active: true, version: 1 };
    const inspectionId = useInspectionStore.getState().createInspection();
    const inspection = { ...inspectionEntry(inspectionId), version: 1 };
    useInspectionStore.setState({ inspections: [] });
    useOperations.setState({ inspectionMeta: {} });
    const remote: Record<string, unknown[]> = { clients: [client], reports: [{ ...record(), version: 1 }], inspections: [inspection] };
    mock.fetch.mockImplementation((url: string) => response({ items: remote[url.match(/(\w+)(?:\?.*)?$/)![1]] || [] }));
    await refresh();
    const operations = useOperations.getState();
    const { inspections } = useInspectionStore.getState();
    expect([operations.catalog.length, operations.reports.length, inspections.length]).toEqual([1, 1, 1]);

    await refresh();
    expect(useOperations.getState().catalog).toBe(operations.catalog);
    expect(useOperations.getState().reports).toBe(operations.reports);
    expect(useOperations.getState().inspectionMeta).toBe(operations.inspectionMeta);
    expect(useInspectionStore.getState().inspections).toBe(inspections);

    remote.clients = [{ ...client, name: "Cliente novo" }];
    await refresh();
    expect(useOperations.getState().catalog[0].name).toBe("Cliente novo");
  });
  it("cadastro enviado enquanto a lista antiga ainda chega continua ativo e na versão nova", async () => {
    const item = (id: string, version: number, name = "Novo") => ({ id, kind: "equipment" as const, name, identifier: null, clientId: "c", data: {}, active: true, version });
    useOperations.setState({ catalog: [{ ...item("criado", 0), pending: true }, { ...item("editado", 1), pending: true }] });
    mock.fetch.mockImplementation((url: string) => {
      if (url.endsWith("/catalog/equipment"))
        useOperations.setState({ catalog: [item("criado", 1), item("editado", 2)] });
      return response({ items: url.endsWith("/catalog/equipment") ? [item("editado", 1, "Antigo")] : [] });
    });
    await refresh();
    const catalog = useOperations.getState().catalog;
    expect(catalog.find((entry) => entry.id === "criado")).toMatchObject({ active: true, version: 1 });
    expect(catalog.find((entry) => entry.id === "editado")).toMatchObject({ name: "Novo", version: 2 });
  });
  it("digitação é gravada em lote, sem esperar além de um segundo", async () => {
    const writes = (key: string) => writeFile.mock.calls.filter(([name]) => name === key).length;
    const id = useInspectionStore.getState().createInspection();
    await flushWrites();
    writeFile.mockClear();
    vi.useFakeTimers();
    try {
      for (const text of ["A", "AB", "ABC"]) {
        useOperations.getState().putReport({ ...record(), number: text });
        useInspectionStore.getState().updateDocumentField(id, "000", text);
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(writeFile).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(300);
      expect([writes("operations"), writes("inspection:" + id)]).toEqual([1, 1]);
      expect(storedOperations().state.reports[0].number).toBe("ABC");
      expect(JSON.parse(files.get("inspection:" + id)!).documentFields["000"]).toBe("ABC");
      for (let letter = 0; letter < 11; letter++) {
        useOperations.getState().putReport({ ...record(), number: "n".repeat(letter) });
        await vi.advanceTimersByTimeAsync(100);
      }
      expect(writes("operations")).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it("se a confirmação não couber no aparelho, o envio continua na fila e a próxima gravação a recupera", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    await flushWrites();
    mock.fetch.mockImplementation((url: string, init: { body: string }) => {
      writeFile.mockRejectedValueOnce(Error("Sem espaço"));
      return acceptSave(url, init);
    });
    expect(await saveAndSendRecord(entry)).toEqual({ sent: false });
    expect([...mock.storage.keys()].some((key) => key.includes(":saves:"))).toBe(true);
    await flushWrites();
    expect(storedOperations().state.reports[0]).toMatchObject({ version: 1, syncedAt: entry.updatedAt });
  });
  it("vínculos preenchem inspeção; editar cliente preserva equipamento e trocar limpa leituras", () => {
    const id = useInspectionStore.getState().createInspection("Vínculos");
    useOperations.setState({
      catalog: [
        {
          id: "eq",
          kind: "equipment",
          name: "Guindaste",
          identifier: null,
          clientId: "c1",
          active: true,
          version: 1,
          data: {
            type: "Guindaste",
            model: "LTM",
            serial: "123",
            year: "2020",
            plate: "ABC",
          },
        },
      ],
    });
    useOperations.getState().meta(id, { clientId: "c1" });
    useOperations.getState().meta(id, { equipmentId: "eq" });
    useInspectionStore.getState().updateDocumentField(id, "006", "55");
    useOperations.getState().meta(id, { clientId: "c1" });
    expect(useOperations.getState().inspectionMeta[id].equipmentId).toBe("eq");
    expect(
      useInspectionStore.getState().inspections[0].documentFields["006"],
    ).toBe("55");
    expect(
      useInspectionStore.getState().inspections[0].documentFields["002"],
    ).toBe("LTM");
    useOperations.getState().meta(id, { clientId: "c2" });
    expect(useOperations.getState().inspectionMeta[id].equipmentId).toBe(null);
    expect(
      useInspectionStore.getState().inspections[0].documentFields["002"],
    ).toBe("");
    expect(
      useInspectionStore.getState().inspections[0].documentFields["006"],
    ).toBe("");
  });
  it("banco novo exige confirmação, arquiva ambos os formulários e não reaproveita filas antigas", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    const inspectionId = useInspectionStore
      .getState()
      .createInspection("Antiga");
    mock.storage.set(
      workspaceKey("pending:reports:" + entry.id),
      "envio antigo",
    );
    await expect(acceptDatabase("new-db", 4)).rejects.toMatchObject({
      code: "DATABASE_CHANGED",
    });
    expect(useOperations.getState().reports).toHaveLength(1);
    await acceptDatabase("new-db", 4, true);
    const archive = [...files.entries()].find(([k]) =>
      k.startsWith("workspace-archive:"),
    );
    expect(archive).toBeDefined();
    expect(JSON.parse(archive![1]).operations.reports[0].id).toBe(entry.id);
    expect(JSON.parse(archive![1]).inspections.inspections[0].id).toBe(
      inspectionId,
    );
    expect(useOperations.getState().databaseId).toBe("new-db");
    expect(useOperations.getState().reports).toEqual([]);
    expect(useInspectionStore.getState().inspections).toEqual([]);
    expect(mock.storage.has(workspaceKey("pending:reports:" + entry.id))).toBe(
      false,
    );
    expect(
      mock.storage.get("brlift-db:test-db:pending:reports:" + entry.id),
    ).toBe("envio antigo");
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("login recusa servidor antigo e legado local não migra silenciosamente", async () => {
    mock.fetch.mockImplementation(() =>
      response({ token: "novo", user: { id: "u" } }),
    );
    await expect(login("test@example.test", "senha-test")).rejects.toThrow(
      "Atualize",
    );
    useOperations.setState({ databaseId: null });
    useOperations.getState().putReport(record());
    mock.fetch.mockImplementation(() =>
      response({
        token: "novo",
        user: { id: "u" },
        databaseId: "new-db",
        contractVersion: 4,
      }),
    );
    await expect(
      login("test@example.test", "senha-test"),
    ).rejects.toMatchObject({ code: "DATABASE_CHANGED" });
    expect(useOperations.getState().reports).toHaveLength(1);
  });
  it("falha ao arquivar preserva todos os dados ativos", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    writeFile.mockRejectedValueOnce(Error("Sem espaço"));
    await expect(acceptDatabase("new-db", 4, true)).rejects.toThrow(
      "Sem espaço",
    );
    expect(useOperations.getState().reports[0]).toEqual(entry);
    expect(useOperations.getState().databaseId).toBe("test-db");
  });
  it("rejeição de geração preserva rascunho e volta ao login", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation((_url, init) => {
      expect(init.headers["X-BRLIFT-Database"]).toBe("test-db");
      expect(init.headers["X-BRLIFT-Contract"]).toBe("4");
      return response(
        { error: "Banco reinicializado", code: "DATABASE_CHANGED" },
        428,
      );
    });
    await expect(publish(entry)).rejects.toThrow("Banco reinicializado");
    expect(useOperations.getState().reports[0]).toEqual(entry);
    expect(useOperations.getState().user).toBeNull();
  });
  it("publica cadastro sem leituras e preserva KM/horímetros do atendimento offline", async () => {
    const entry = record();
    const equipment = {
      type: "Guindaste",
      brand: "Liebherr",
      model: "LTM",
      serial: "S1",
      odometer: "500",
      hourmeterLower: "25",
      hourmeterUpper: "N/A",
    };
    entry.equipmentId = "equipment-1";
    entry.payload.equipment = equipment;
    entry.payload.days = [
      {
        ...newDay("day-1"),
        hourmeterLower: "26",
        hourmeterUpper: "N/A",
        periods: [
          {
            id: "p1",
            kind: "work",
            start: "08:00",
            end: "12:00",
            pauseMinutes: "15",
          },
          {
            id: "p2",
            kind: "work",
            start: "13:00",
            end: "17:00",
            pauseMinutes: "30",
          },
        ],
      },
    ];
    useOperations.getState().putCatalog({
      id: "equipment-1",
      kind: "equipment",
      name: "LTM S1",
      identifier: null,
      clientId: "client-1",
      data: permanentEquipment(equipment),
      active: true,
      pending: true,
      version: 0,
    });
    useOperations.getState().putReport(entry);
    await Promise.resolve();
    entry.payload.days[0].notes = "Atraso no deslocamento";
    entry.payload.days[0].participants = [
      {
        technicianId: "t1",
        present: true,
        odometerStart: "10",
        odometerEnd: "20",
        sameHoursAs: null,
        sameVehicleAs: null,
        periods: entry.payload.days[0].periods || [],
      },
      {
        technicianId: "t2",
        present: true,
        odometerStart: "",
        odometerEnd: "",
        sameHoursAs: "t1",
        sameVehicleAs: "t1",
        periods: [],
      },
    ];
    useOperations.getState().putReport(entry);
    await flushWrites();
    expect(
      storedOperations().state.reports[0]
        .payload.equipment.hourmeterUpper,
    ).toBe("N/A");
    mock.fetch.mockImplementation(async (url: string, init: any) => {
      const body = JSON.parse(init.body);
      if (url.includes("/catalog/")) {
        expect(body.data.hourmeterLower).toBeUndefined();
        expect(body.data.odometer).toBeUndefined();
        return response({
          item: { ...body, id: "equipment-1", kind: "equipment", version: 1 },
        });
      }
      expect(body.payload.equipment.hourmeterLower).toBe("25");
      expect(body.payload.days[0].hourmeterLower).toBe("26");
      expect(body.payload.days[0].hourmeterUpper).toBe("N/A");
      expect(body.payload.days[0].notes).toBe("Atraso no deslocamento");
      expect(body.payload.days[0].participants).toEqual(
        entry.payload.days[0].participants,
      );
      expect(body.payload.days[0].periods).toEqual(
        entry.payload.days[0].periods || [],
      );
      return response({ item: { ...body, version: 1 } });
    });
    await publish(entry);
    expect(useOperations.getState().reports[0].payload.equipment).toEqual(
      equipment,
    );
  });
  it("persiste equipe mista offline e publica os papéis sem perder a ordem", async () => {
    const team = [
      { technicianId: "t1", role: "technician" as const },
      { technicianId: "t2", role: "technician" as const },
      { technicianId: "a1", role: "auxiliary" as const },
    ];
    const entry = withReportTeam(record(), team);
    useOperations.getState().putReport(entry);
    await flushWrites();
    const stored = storedOperations().state
      .reports[0];
    expect(reportTeam(stored)).toEqual(team);
    mock.fetch.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      expect(body.technicianId).toBe("t1");
      expect(body.payload.additionalTechnicians).toEqual(team.slice(1));
      expect(body.payload.auxiliaries).toEqual(["a1"]);
      return response({ item: { ...body, version: 1 } });
    });
    await publish(entry);
    expect(reportTeam(useOperations.getState().reports[0])).toEqual(team);
  });
  it("cria e edita atendimento local sem acesso à rede", async () => {
    const id = useOperations.getState().createReport(),
      entry = useOperations.getState().reports.find((r) => r.id === id)!;
    useOperations.getState().putReport({ ...entry, number: "OFFLINE" });
    await Promise.resolve();
    expect(mock.fetch).not.toHaveBeenCalled();
    await flushWrites();
    expect(
      storedOperations().state.reports[0]
        .number,
    ).toBe("OFFLINE");
  });
  it("repete o mesmo envio após confirmação perdida e preserva edições/fotos posteriores", async () => {
    const entry = record();
    entry.payload.technicianSignature = {
      uri: "file:///signature.png",
      name: "signature.png",
    };
    useOperations.getState().putReport(entry);
    const requests: any[] = [];
    let first = true;
    mock.fetch.mockImplementation(async (url: string, init: any) => {
      if (url.endsWith("/media"))
        return response(
          {
            media: {
              uri: "/api/media/media-id",
              id: "media-id",
              name: "signature.png",
            },
          },
          201,
        );
      const body = JSON.parse(init.body);
      requests.push(body);
      if (first) {
        first = false;
        throw Error("Conexão caiu após commit");
      }
      return response({ item: { ...body, version: body.baseVersion + 1 } });
    });
    await expect(publish(entry)).rejects.toThrow("Conexão caiu");
    const edited = {
      ...entry,
      updatedAt: "t2",
      payload: { ...entry.payload, location: "Editado durante a falha" },
    };
    useOperations.getState().putReport(edited);
    await publish(edited);
    expect(requests[0]).toEqual(requests[1]);
    let saved = useOperations.getState().reports[0];
    expect(saved.payload.location).toBe("Editado durante a falha");
    expect(saved.payload.technicianSignature?.uri).toBe("file:///signature.png");
    expect(saved.version).toBe(1);
    expect(saved.syncedAt).toBe("t1");
    await publish(saved);
    saved = useOperations.getState().reports[0];
    expect(requests[2].baseVersion).toBe(1);
    expect(requests[2].mutationId).not.toBe(requests[0].mutationId);
    expect(saved.syncedAt).toBe("t2");
    expect(mock.remove).not.toHaveBeenCalled();
    expect(
      mock.fetch.mock.calls.filter(([u]) => u.endsWith("/media")),
    ).toHaveLength(1);
  });
  it("cadastro reenviado usa o mesmo identificador imutável", async () => {
    useOperations.getState().putCatalog({
      id: "client",
      kind: "clients",
      name: "Cliente",
      identifier: "12345678901234",
      clientId: null,
      data: {},
      active: true,
      version: 0,
      pending: true,
    });
    const requests: any[] = [];
    mock.fetch.mockImplementation(async (_url: string, init: any) => {
      const body = JSON.parse(init.body);
      requests.push(body);
      if (requests.length === 1) throw Error("Sem resposta");
      return response({ item: { ...body, version: 1 } });
    });
    await expect(syncCatalog()).rejects.toThrow("Sem resposta");
    await syncCatalog();
    expect(requests[0]).toEqual(requests[1]);
    expect(useOperations.getState().catalog[0].pending).toBe(false);
  });
  it("conflito mantém cópia local e envio pendente sem apagar arquivos", async () => {
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation(() => response({ error: "Conflito" }, 409));
    await expect(publish(entry)).rejects.toThrow("Conflito");
    expect(useOperations.getState().reports[0]).toEqual(entry);
    expect(
      mock.storage.has("brlift-db:test-db:pending:reports:test-report:actor:test"),
    ).toBe(true);
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("atualização não sobrescreve trabalho local e desativa cadastro removido no servidor", async () => {
    const entry = record();
    useOperations
      .getState()
      .putReport({ ...entry, version: 1, syncedAt: "t0" });
    useOperations.getState().putCatalog({
      id: "old",
      kind: "clients",
      name: "Desativado",
      identifier: "12345678901234",
      clientId: null,
      data: {},
      active: true,
      version: 1,
    });
    mock.fetch.mockImplementation((url: string) =>
      response({
        items: url.includes("/reports?")
          ? [{ ...entry, version: 2, updatedAt: "server" }]
          : [],
      }),
    );
    expect(await refresh()).toBe(1);
    expect(useOperations.getState().reports[0].updatedAt).toBe("t1");
    expect(useOperations.getState().catalog[0].active).toBe(false);
  });
  it("último atendimento da máquina fica no aparelho para consulta offline, sem desfazer uma edição pendente", async () => {
    const equipment = (id: string, name: string) => ({ id, kind: "equipment" as const, name, identifier: null, clientId: "c", data: {}, active: true, version: 1 });
    const lastReports = [{ id: "r1", number: "OS-1", date: "2026-12-10", pendings: [{ reason: "Vazamento", text: "Trocar mangueira" }] }];
    useOperations.getState().putCatalog({ ...equipment("edited", "Edição local"), pending: true });
    mock.fetch.mockImplementation((url: string) =>
      response({ items: url.endsWith("/equipment") ? [equipment("edited", "Servidor"), equipment("other", "Servidor")].map((item) => ({ ...item, lastReports })) : [] }),
    );
    await refresh();
    await flushWrites();
    const saved = storedOperations().state.catalog;
    expect(saved.find((item: { id: string }) => item.id === "other").lastReports).toEqual(lastReports);
    expect(saved.find((item: { id: string }) => item.id === "edited")).toMatchObject({ name: "Edição local", pending: true, lastReports });
  });

  it("alterar vínculo da inspeção marca publicação pendente", () => {
    const id = useInspectionStore.getState().createInspection();
    const initial = useInspectionStore.getState().inspections[0];
    useInspectionStore
      .getState()
      .replaceInspection({ ...initial, updatedAt: "old" });
    useOperations.getState().meta(id, { version: 1, syncedAt: "old" });
    useOperations.getState().meta(id, { clientId: "new-client" });
    expect(inspectionEntry(id).clientId).toBe("new-client");
    expect(inspectionEntry(id).updatedAt).not.toBe("old");
  });
  it("assinaturas independentes preservam a assinatura do cliente ao limpar a do técnico", () => {
    const id = useInspectionStore.getState().createInspection();
    useInspectionStore.getState().saveSignature(id, "file:///tecnico.png", "technician");
    useInspectionStore.getState().saveSignature(id, "file:///cliente.png", "client");
    expect(useInspectionStore.getState().inspections[0].technicianSignature?.uri).toBe("file:///tecnico.png");
    expect(useInspectionStore.getState().inspections[0].clientSignature?.uri).toBe("file:///cliente.png");
    useInspectionStore.getState().clearSignature(id, "technician");
    expect(useInspectionStore.getState().inspections[0].technicianSignature).toBe(null);
    expect(useInspectionStore.getState().inspections[0].clientSignature?.uri).toBe("file:///cliente.png");
  });
  it("editar cadastro do mesmo equipamento não apaga leituras da inspeção", () => {
    const id = useInspectionStore.getState().createInspection();
    useOperations.setState({ catalog: [{ id: "eq", kind: "equipment", name: "Guindaste", identifier: null, clientId: "c1", active: true, version: 1, data: { type: "Guindaste", brand: "LTM", model: "A", serial: "123" } }] });
    useOperations.getState().meta(id, { clientId: "c1" });
    useOperations.getState().meta(id, { equipmentId: "eq" });
    useInspectionStore.getState().updateDocumentField(id, "006", "55");
    useOperations.getState().meta(id, { equipmentId: "eq" });
    expect(useInspectionStore.getState().inspections[0].documentFields["006"]).toBe("55");
  });
  it("confirmação de publicação delegada oculta somente depois do ACK e não apaga fotos", async () => {
    const user = { id: "test", role: "technician" as const };
    useOperations.setState({ user, catalog: [{ id: "own", kind: "technicians", name: "Próprio", identifier: "12345678901", clientId: null, active: true, version: 1, data: { userId: user.id } }] });
    const delegated = { ...record(), ownerUserId: user.id, technicianId: "other" };
    useOperations.getState().putReport(delegated);
    expect(canSeeReport(delegated, user, "own")).toBe(true);
    mock.fetch.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body);
      return response({ item: { ...body, version: 1 } });
    });
    await publish(delegated);
    const saved = useOperations.getState().reports[0];
    expect(saved.version).toBe(1);
    expect(canSeeReport(saved, user, "own")).toBe(false);
    expect(saved.payload).toEqual(delegated.payload);
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("atualizar é somente leitura e não publica cadastros ou fotos pendentes", async () => {
    useOperations.getState().putCatalog({ id: "pending-client", kind: "clients", name: "Pendente", identifier: "12345678901234", clientId: null, active: true, version: 0, data: {}, pending: true });
    mock.fetch.mockImplementation(() => response({ items: [] }));
    await refresh();
    expect(mock.fetch.mock.calls.every(([, init]) => init.method === "GET")).toBe(true);
    expect(useOperations.getState().catalog[0].pending).toBe(true);
    expect(mock.read).not.toHaveBeenCalled();
  });
  it("criações offline são publicadas em ordem e só a última continua editável", async () => {
    const user = { id: "test", role: "technician" as const };
    useOperations.setState({ user });
    for (const id of ["first", "last"])
      useOperations.getState().putCatalog({ id, kind: "clients", name: id, identifier: id === "first" ? "12345678901234" : "22345678901234", data: {}, clientId: null, active: true, version: 0, pending: true });
    const submitted: string[] = [];
    mock.fetch.mockImplementation(async (_url, init) => {
      const body = JSON.parse(init.body); submitted.push(body.id);
      return response({ item: { ...body, version: 1, permissions: { edit: true, archive: false } } });
    });
    await syncCatalog();
    expect(submitted).toEqual(["first", "last"]);
    const catalog = useOperations.getState().catalog;
    expect(catalogActions("clients", user, catalog, catalog.find((c) => c.id === "first")).edit).toBe(false);
    expect(catalogActions("clients", user, catalog, catalog.find((c) => c.id === "last")).edit).toBe(true);
  });
  it("um cadastro rejeitado não impede outro cadastro ou rascunho de chegar ao servidor", async () => {
    for (const id of ["duplicado", "novo"]) {
      useOperations.getState().putCatalog({ id, kind: "clients", name: id, identifier: "12345678901234", data: {}, clientId: null, active: true, version: 0, pending: true });
    }
    const entry = record();
    useOperations.getState().putReport(entry);
    mock.fetch.mockImplementation(async (url, init) =>
      url.endsWith("/duplicado")
        ? response({ error: "Documento já cadastrado." }, 409)
        : acceptSave(url, init));
    expect(await saveAndSendRecord(entry)).toEqual({ sent: true });
    const catalog = useOperations.getState().catalog;
    expect(catalog.find((item) => item.id === "duplicado")).toMatchObject({ pending: true, syncError: "Documento já cadastrado." });
    expect(catalog.find((item) => item.id === "novo")).toMatchObject({ pending: false, version: 1 });
  });

  it("um técnico não herda permissões de cadastro em cache de outra conta", () => {
    const technician = { id: "test", role: "technician" as const };
    const selected = { id: "client", kind: "clients" as const, name: "Cliente", identifier: "12345678901234", data: {}, clientId: null, active: true, version: 1, permissions: { edit: true, archive: true }, permissionUserId: "outro" };
    expect(catalogActions("clients", technician, [selected], selected).edit).toBe(false);
    expect(catalogActions("clients", technician, [selected], { ...selected, permissionUserId: technician.id }).edit).toBe(true);
  });
  it("assinaturas novas enviam nome e vínculo sem perder o arquivo nativo", async () => {
    const entry = record(); entry.payload.formRevision = 2;
    entry.payload.technicianSignature = { uri: "file:///native-signature.png", name: "assinatura.png", signerName: "Daniel", createdAt: "2026-11-25T10:00:00Z" };
    useOperations.getState().putReport(entry);
    const bodies: any[] = [];
    mock.fetch.mockImplementation(async (url, init) => {
      const body = JSON.parse(init.body); bodies.push(body);
      return url.endsWith("/media") ? response({ media: { id: "file", uri: "/api/media/file", captureId: "capture", signerName: "Daniel", createdAt: "2026-11-25T10:05:00Z" } }, 201)
        : response({ item: { ...body, version: 1 } });
    });
    await publish(entry);
    expect(bodies[0].signature).toEqual({ kind: "reports", recordId: entry.id, signerRole: "technician", signerName: "Daniel" });
    expect(bodies[1].payload.technicianSignature.captureId).toBe("capture");
    expect(useOperations.getState().reports[0].payload.technicianSignature?.uri).toBe("file:///native-signature.png");
    expect(useOperations.getState().reports[0].payload.technicianSignature?.createdAt).toBe("2026-11-25T10:05:00Z");
    expect(useOperations.getState().reports[0].payload.technicianSignature?.captureId).toBe("capture");
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("ao reconectar envia fotos locais da inspeção antes da versão e reaproveita fotos baixadas", async () => {
    const id = useInspectionStore.getState().createInspection();
    const store = useInspectionStore.getState();
    const file = "file:///durable/inspections/foto-equipamento.jpg";
    store.addDocumentImage(id, "013", { uri: file, name: "equipamento.jpg" });
    const section = useInspectionStore.getState().inspections[0].sections[0];
    store.addImageToItem(id, section.id, section.items[0].id, { uri: "file:///durable/inspections/checklist.jpg", name: "checklist.jpg" });
    const draft = inspectionEntry(id);
    const reference = "93d0e41a-321f-4ef9-be6f-fa31d7237ea9";
    draft.payload.documentImages["014"] = [{
      id: reference, uri: `file:///durable/brlift-downloads/test-db/${id}/${reference}.png`,
      name: "ficha.png", createdAt: "t1",
    }];
    mock.fetch.mockRejectedValueOnce(Error("Offline"));
    expect(await saveAndSendRecord(draft)).toEqual({ sent: false });
    const remote = "e65a2366-61e9-4fd3-a329-c1bc1771363c";
    mock.fetch.mockImplementation((url, init) => url.endsWith("/media")
      ? response({ media: { id: remote, uri: "/api/media/" + remote } }, 201)
      : acceptSave(url, init));
    await flushSavedRecords();
    expect(mock.fetch.mock.calls.map(([url]) => url.split("/").at(-1))).toEqual(["media", "media", "media", id]);
    const submitted = JSON.parse(mock.fetch.mock.calls.at(-1)![1].body).payload;
    expect(submitted.documentImages["013"][0].id).toBe(remote);
    expect(submitted.documentImages["014"][0].uri).toBe("/api/media/" + reference);
    expect(submitted.sections[0].items[0].images[0].uri).toBe("/api/media/" + remote);
    expect(useInspectionStore.getState().inspections[0].documentImages["013"][0].uri).toBe(file);
    expect(mock.remove).not.toHaveBeenCalled();
  });

  it("recupera a foto e o envio já rejeitado por ID local, sem ter que editar a inspeção", async () => {
    const id = useInspectionStore.getState().createInspection();
    const file = "file:///durable/inspections/antes-da-atualizacao.jpg";
    useInspectionStore.getState().addDocumentImage(id, "013", { uri: file, name: "offline.jpg" });
    const draft = inspectionEntry(id);
    const local = draft.payload.documentImages["013"][0];
    const oldQueue = `brlift-db:test-db:saves:test:inspections:${id}`;
    const oldAttempt = `brlift-db:test-db:pending:inspections:${id}:actor:test`;
    mock.storage.set(oldQueue, JSON.stringify({
      id: "save-antigo", entry: draft, saveIntent: "draft",
      blocked: "Imagem não disponível para este usuário.",
    }));
    mock.storage.set(oldAttempt, JSON.stringify({
      actorId: "test", mutationId: "antiga", saveIntent: "draft",
      entry: { ...draft, payload: { ...draft.payload, documentImages: {
        "013": [{ ...local, uri: "/api/media/" + local.id }],
      } } },
    }));
    const remote = "021ceb46-d5f2-4ed1-8457-e318f863f883";
    mock.fetch.mockImplementation((url, init) => url.endsWith("/media")
      ? response({ media: { id: remote, uri: "/api/media/" + remote } }, 201)
      : acceptSave(url, init));
    await flushSavedRecords();
    expect(mock.fetch).toHaveBeenCalledTimes(2);
    const sent = JSON.parse(mock.fetch.mock.calls[1][1].body);
    expect(sent.mutationId).not.toBe("antiga");
    expect(sent.payload.documentImages["013"][0].uri).toBe("/api/media/" + remote);
    expect(mock.storage.has(oldQueue)).toBe(false);
    expect(mock.storage.has(oldAttempt)).toBe(false);
    expect(useInspectionStore.getState().inspections[0].documentImages["013"][0].uri).toBe(file);
  });
  it("distingue a inspeção pronta para consultar o PDF de uma edição ainda não enviada", () => {
    const id = useInspectionStore.getState().createInspection();
    const inspection = useInspectionStore.getState().inspections[0];
    useOperations.getState().meta(id, { version: 12, syncedAt: inspection.updatedAt });
    const saved = inspectionEntry(id);
    expect(isServerRecordRevision(saved)).toBe(true);
    expect(isServerRecordRevision({ ...saved, updatedAt: "depois-da-sincronização" })).toBe(false);
    expect(isServerRecordRevision({ ...saved, version: 0 })).toBe(false);
  });
  it("mantém assinaturas históricas da inspeção sem cadastrar outra captura ou reenviar a cópia legada", async () => {
    const id = useInspectionStore.getState().createInspection();
    const local = useInspectionStore.getState().inspections[0];
    const directory = "file:///durable/brlift-downloads/test-db/" + id + "/";
    useInspectionStore.getState().replaceInspection({ ...local, formRevision: 2,
      technicianSignature: { id: "signed-old-tech", uri: directory + "signed-old-tech.png" },
      clientSignature: { id: "signed-old-client", uri: directory + "signed-old-client.jpg" },
      signature: { uri: "file:///obsolete-alias.png" },
    });
    const saved = inspectionEntry(id);
    mock.fetch.mockImplementation(acceptSave);
    await publish(saved);
    expect(mock.fetch).toHaveBeenCalledTimes(1);
    const body = JSON.parse(mock.fetch.mock.calls[0][1].body);
    expect(body.payload.technicianSignature).toEqual({ id: "signed-old-tech", uri: "/api/media/signed-old-tech" });
    expect(body.payload.clientSignature).toEqual({ id: "signed-old-client", uri: "/api/media/signed-old-client" });
    expect(body.payload.signature).toBeUndefined();
    expect(mock.read).not.toHaveBeenCalled();
    expect(mock.remove).not.toHaveBeenCalled();
  });
  it("ainda exige um nome para uma captura nova e não inventa o signatário", async () => {
    const entry = record();
    entry.payload.formRevision = 2;
    entry.payload.technicianSignature = { uri: "file:///unsigned-name.png", name: "assinatura.png" };
    await expect(publish(entry)).rejects.toThrow("Informe o nome de quem assinou");
    expect(mock.fetch).not.toHaveBeenCalled();
  });
  it("alterar o veículo da inspeção marca edição local para não ser sobrescrita pelo refresh", () => {
    const id = useInspectionStore.getState().createInspection();
    const old = useInspectionStore.getState().inspections[0];
    useInspectionStore.getState().replaceInspection({ ...old, updatedAt: "2000-01-01T00:00:00Z" });
    useOperations.getState().meta(id, { version: 1, syncedAt: "2000-01-01T00:00:00Z" });
    useOperations.getState().meta(id, { vehicleId: "vehicle" });
    expect(useInspectionStore.getState().inspections[0].updatedAt).not.toBe("2000-01-01T00:00:00Z");
    expect(inspectionEntry(id).vehicleId).toBe("vehicle");
  });
  it("atualiza identidade corrigida no servidor mesmo sem mudança de versão", async () => {
    const old = { ...record(), version: 1, syncedAt: "t1", technicianId: "lost" };
    useOperations.getState().putReport(old);
    const current = { ...old, technicianId: "linked", technicianName: "Daniel atual" };
    mock.fetch.mockImplementation((url) => response({ items: url.includes("/reports?") ? [current] : [] }));
    await refresh();
    expect(useOperations.getState().reports[0].technicianId).toBe("linked");
    expect(useOperations.getState().reports[0].technicianName).toBe("Daniel atual");
  });
  it("técnico não reenvia um cadastro antigo de outro usuário do aparelho", async () => {
    useOperations.setState({ user: { id: "B", role: "technician" }, catalog: [{ id: "A-client", kind: "clients", name: "De A", identifier: "12345678901234", clientId: null, data: {}, active: true, version: 0, pending: true, ownerUserId: "A" }] });
    await syncCatalog();
    expect(mock.fetch).not.toHaveBeenCalled();
    expect(useOperations.getState().catalog[0].pending).toBe(true);
  });
  it.each([
    { error: "Outro texto", code: "WRONG_PASSWORD" },
    { error: "Senha atual incorreta." },
  ])("senha atual incorreta no perfil não encerra a sessão ($error)", async (rejection) => {
    const currentUser = { id: "test", role: "technician" as const };
    useOperations.getState().setUser(currentUser);
    mock.fetch.mockReturnValue(response(rejection, 401));
    await expect(request("/profile", { currentPassword: "errada" }, "PUT")).rejects.toThrow(rejection.error);
    expect(useOperations.getState().user).toEqual(currentUser);
  });
});
