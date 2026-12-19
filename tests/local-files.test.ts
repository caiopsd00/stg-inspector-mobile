import { beforeEach, describe, expect, it, vi } from "vitest";

const mock = vi.hoisted(() => ({
  disk: new Map<string, string>(),
  async: new Map<string, string>(),
}));
vi.unmock("@/shared/storage/file-store");
vi.mock("expo-file-system/legacy", () => ({
  documentDirectory: "file:///docs/",
  makeDirectoryAsync: vi.fn(async () => undefined),
  getInfoAsync: vi.fn(async (uri: string) => ({ exists: mock.disk.has(uri) })),
  readAsStringAsync: vi.fn(async (uri: string) => {
    if (!mock.disk.has(uri)) throw Error("Arquivo inexistente");
    return mock.disk.get(uri)!;
  }),
  writeAsStringAsync: vi.fn(async (uri: string, value: string) => {
    mock.disk.set(uri, value);
  }),
  deleteAsync: vi.fn(async (uri: string, options?: { idempotent?: boolean }) => {
    if (!mock.disk.delete(uri) && !options?.idempotent) throw Error("Arquivo inexistente");
  }),
  // The strictest behavior: never replaces an existing file.
  moveAsync: vi.fn(async ({ from, to }: { from: string; to: string }) => {
    if (mock.disk.has(to)) throw Error("Destino já existe");
    mock.disk.set(to, mock.disk.get(from)!);
    mock.disk.delete(from);
  }),
  readDirectoryAsync: vi.fn(async (dir: string) =>
    [...mock.disk.keys()].filter((uri) => uri.startsWith(dir)).map((uri) => uri.slice(dir.length))),
}));
vi.mock("@react-native-async-storage/async-storage", () => ({
  default: {
    getItem: vi.fn(async (key: string) => mock.async.get(key) ?? null),
    setItem: vi.fn(async (key: string, value: string) => { mock.async.set(key, value); }),
    removeItem: vi.fn(async (key: string) => { mock.async.delete(key); }),
  },
}));

import * as FileSystem from "expo-file-system/legacy";
import { listFiles, readFile, writeFile } from "../src/shared/storage/file-store";
import { createOperationsStorage } from "../src/brlift/operations-storage";
import { loadPersistedInspectionsAsync } from "../src/features/inspections/storage/inspectionPersistence";
import { flushWrites } from "../src/shared/storage/batched-writes";

type Report = { id: string; notes: string };
const report = (id: string, notes = "nota"): Report => ({ id, notes });
const legacy = (reports: Report[]) => ({ version: 0, state: { reports, catalog: [{ id: "c1" }], user: { id: "u1" } } });
const filesOf = (prefix: string) => [...mock.disk.keys()].filter((uri) => uri.startsWith("file:///docs/brlift-data/" + prefix));

beforeEach(() => {
  mock.disk.clear();
  mock.async.clear();
  vi.clearAllMocks();
});

describe("arquivos locais", () => {
  it("guarda e lista valores por chave, com qualquer caractere no nome", async () => {
    await writeFile("report:a/b c", "um");
    await writeFile("report:a/b c", "dois");
    await writeFile("inspection:x", "três");
    expect(await readFile("report:a/b c")).toBe("dois");
    expect(await readFile("report:nada")).toBeNull();
    expect(await listFiles("report:")).toEqual(["report:a/b c"]);
    expect([...mock.disk.keys()].every((uri) => /^[A-Za-z0-9._~-]+$/.test(uri.slice("file:///docs/brlift-data/".length)))).toBe(true);
  });

  it("uma gravação interrompida nunca deixa um valor pela metade", async () => {
    await writeFile("operations", "antigo");
    // Closed while writing the copy: the previous value is still the one read.
    vi.mocked(FileSystem.writeAsStringAsync).mockImplementationOnce(async (uri) => {
      mock.disk.set(uri, "pela met");
      throw Error("App fechado");
    });
    await expect(writeFile("operations", "novo")).rejects.toThrow("App fechado");
    expect(await readFile("operations")).toBe("antigo");
    // Closed after the copy was complete: the new value is read.
    vi.mocked(FileSystem.moveAsync).mockRejectedValueOnce(Error("App fechado"));
    await expect(writeFile("operations", "novo")).rejects.toThrow("App fechado");
    expect(await readFile("operations")).toBe("novo");
    expect(await listFiles("operations")).toEqual(["operations"]);
    await writeFile("operations", "depois");
    expect(await readFile("operations")).toBe("depois");
  });
});

describe("dados de atendimentos e cadastros", () => {
  it("muda os dados antigos para arquivos uma vez e grava só o atendimento cujo conteúdo mudou", async () => {
    const value = legacy([report("r1"), report("r2"), report("r3")]);
    mock.async.set("brlift-operations-v1", JSON.stringify(value));
    const storage = createOperationsStorage<(typeof value)["state"]>();
    const loaded = (await storage.getItem("brlift-operations-v1"))!;
    expect(loaded).toEqual(value);
    expect(mock.async.has("brlift-operations-v1")).toBe(false);
    expect(filesOf("report")).toHaveLength(3);
    expect(await createOperationsStorage().getItem("brlift-operations-v1")).toEqual(value);

    vi.mocked(FileSystem.writeAsStringAsync).mockClear();
    const [first, , third] = loaded.state.reports;
    await storage.setItem("brlift-operations-v1", { version: 0, state: { ...loaded.state, reports: [{ ...first }, { ...third, notes: "editada" }] } });
    await flushWrites();
    const writtenUris = vi.mocked(FileSystem.writeAsStringAsync).mock.calls.map(([uri]) => uri);
    expect(writtenUris).toEqual(["file:///docs/brlift-data/report~003ar3.tmp", "file:///docs/brlift-data/operations.tmp"]);
    expect(filesOf("report")).toHaveLength(2);
    const reread = await createOperationsStorage<(typeof value)["state"]>().getItem("brlift-operations-v1");
    expect(reread!.state.reports).toEqual([first, { ...third, notes: "editada" }]);
  });

  it("se a mudança falhar, mantém os dados antigos e completa na próxima gravação", async () => {
    const value = legacy([report("r1")]);
    mock.async.set("brlift-operations-v1", JSON.stringify(value));
    vi.mocked(FileSystem.writeAsStringAsync).mockRejectedValueOnce(Error("Sem espaço"));
    const storage = createOperationsStorage<(typeof value)["state"]>();
    const loaded = (await storage.getItem("brlift-operations-v1"))!;
    expect(loaded).toEqual(value);
    expect(mock.async.has("brlift-operations-v1")).toBe(true);
    await storage.setItem("brlift-operations-v1", loaded);
    await flushWrites();
    expect(mock.async.has("brlift-operations-v1")).toBe(false);
    expect(await createOperationsStorage().getItem("brlift-operations-v1")).toEqual(value);
  });
});

describe("inspeções", () => {
  it("muda as inspeções guardadas pela versão anterior para arquivos", async () => {
    const inspections = [{ id: "i1", name: "Primeira" }, { id: "i2", name: "Segunda" }];
    mock.async.set("stg-inspector-inspections-index-v2", JSON.stringify({ inspectionIds: ["i1", "i2"], pendingOnlyByInspection: { i2: true } }));
    inspections.forEach((item) => mock.async.set("stg-inspector-inspection-v2:" + item.id, JSON.stringify(item)));
    const expected = { inspections, pendingOnlyByInspection: { i2: true } };
    expect(await loadPersistedInspectionsAsync()).toEqual(expected);
    expect([...mock.async.keys()]).toEqual([]);
    expect(await loadPersistedInspectionsAsync()).toEqual(expected);
  });
});
